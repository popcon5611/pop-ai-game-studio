import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { HttpError, writeFileAtomicSync } from '../security/pathGuard.js';

interface VaultFile {
  version: 1;
  secrets: Record<string, string>; // key -> DPAPI base64 ciphertext
  updatedAt: string;
}

const SAFE_KEY_REGEX = /^[a-zA-Z0-9_.:-]{2,80}$/;

function runDpapiProtect(plainText: string): string {
  const psScript = [
    '$ErrorActionPreference = "Stop";',
    'Add-Type -AssemblyName System.Security;',
    '$raw = [Console]::In.ReadToEnd();',
    '$bytes = [System.Text.Encoding]::UTF8.GetBytes($raw);',
    '$enc = [System.Security.Cryptography.ProtectedData]::Protect($bytes, $null, [System.Security.Cryptography.DataProtectionScope]::CurrentUser);',
    '[Convert]::ToBase64String($enc);',
  ].join(' ');

  const stdout = execFileSync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', psScript],
    {
      input: plainText,
      encoding: 'utf8',
      windowsHide: true,
      timeout: 15000,
    }
  );
  return stdout.trim();
}

function runDpapiUnprotect(cipherBase64: string): string {
  const psScript = [
    '$ErrorActionPreference = "Stop";',
    'Add-Type -AssemblyName System.Security;',
    '$b64 = [Console]::In.ReadToEnd().Trim();',
    '$enc = [Convert]::FromBase64String($b64);',
    '$dec = [System.Security.Cryptography.ProtectedData]::Unprotect($enc, $null, [System.Security.Cryptography.DataProtectionScope]::CurrentUser);',
    '[System.Text.Encoding]::UTF8.GetString($dec);',
  ].join(' ');

  const stdout = execFileSync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', psScript],
    {
      input: cipherBase64,
      encoding: 'utf8',
      windowsHide: true,
      timeout: 15000,
    }
  );
  return stdout;
}

export class SecretStoreService {
  private readonly vaultPath: string;
  private readonly cache = new Map<string, string>();

  constructor(dataDir: string) {
    const secretsDir = path.join(dataDir, 'secrets');
    fs.mkdirSync(secretsDir, { recursive: true });
    this.vaultPath = path.join(secretsDir, 'vault.dpapi.json');
  }

  private readVault(): VaultFile {
    if (!fs.existsSync(this.vaultPath)) {
      return { version: 1, secrets: {}, updatedAt: new Date().toISOString() };
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(this.vaultPath, 'utf8')) as Partial<VaultFile>;
      return {
        version: 1,
        secrets: parsed.secrets && typeof parsed.secrets === 'object' ? parsed.secrets : {},
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
      };
    } catch {
      return { version: 1, secrets: {}, updatedAt: new Date().toISOString() };
    }
  }

  private writeVault(vault: VaultFile): void {
    vault.updatedAt = new Date().toISOString();
    writeFileAtomicSync(this.vaultPath, JSON.stringify(vault, null, 2));
  }

  setSecret(key: string, value: string): void {
    if (!SAFE_KEY_REGEX.test(key)) {
      throw new HttpError(400, 'ชื่อ Secret key ไม่ถูกต้อง');
    }
    const trimmed = value.trim();
    if (!trimmed) {
      throw new HttpError(400, 'ค่า Secret ต้องไม่ว่างเปล่า');
    }
    const cipher = runDpapiProtect(trimmed);
    const vault = this.readVault();
    vault.secrets[key] = cipher;
    this.writeVault(vault);
    this.cache.set(key, trimmed);
  }

  getSecret(key: string): string | null {
    if (!SAFE_KEY_REGEX.test(key)) return null;
    if (this.cache.has(key)) {
      return this.cache.get(key) ?? null;
    }
    const vault = this.readVault();
    const cipher = vault.secrets[key];
    if (!cipher) return null;
    try {
      const plain = runDpapiUnprotect(cipher);
      this.cache.set(key, plain);
      return plain;
    } catch {
      return null;
    }
  }

  hasSecret(key: string): boolean {
    if (!SAFE_KEY_REGEX.test(key)) return false;
    const vault = this.readVault();
    return Boolean(vault.secrets[key]);
  }

  deleteSecret(key: string): boolean {
    if (!SAFE_KEY_REGEX.test(key)) return false;
    this.cache.delete(key);
    const vault = this.readVault();
    if (!(key in vault.secrets)) return false;
    delete vault.secrets[key];
    this.writeVault(vault);
    return true;
  }

  listSecretKeys(): string[] {
    const vault = this.readVault();
    return Object.keys(vault.secrets);
  }

  redactSecrets(input: string): string {
    let out = String(input ?? '');
    // Redact known secret formats
    out = out.replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]');
    out = out.replace(/\bpop_ag_[a-f0-9]{16,64}\b/gi, '[REDACTED_AGENT_TOKEN]');
    out = out.replace(/\bsk-ant-[A-Za-z0-9_-]{10,}\b/g, '[REDACTED_API_KEY]');
    out = out.replace(/\bsk-[A-Za-z0-9_-]{16,}\b/g, '[REDACTED_API_KEY]');
    out = out.replace(/\bAIza[0-9A-Za-z_-]{20,}\b/g, '[REDACTED_API_KEY]');
    // Also redact any decrypted secret values currently cached in memory
    for (const val of this.cache.values()) {
      if (val && val.length >= 6 && out.includes(val)) {
        out = out.split(val).join('[REDACTED_SECRET]');
      }
    }
    return out;
  }
}
