import fs from 'node:fs';
import path from 'node:path';

let cachedVersion: string | null = null;

export function getStudioVersion(rootDir?: string): string {
  if (cachedVersion) return cachedVersion;
  const candidates = [
    rootDir ? path.join(rootDir, 'package.json') : '',
    path.join(process.cwd(), 'package.json'),
    path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([a-zA-Z]:)/, '$1')), '..', '..', '..', 'package.json'),
  ].filter(Boolean);

  for (const pkgPath of candidates) {
    try {
      if (fs.existsSync(pkgPath)) {
        const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { version?: string };
        if (pkg.version && typeof pkg.version === 'string') {
          cachedVersion = pkg.version;
          return cachedVersion;
        }
      }
    } catch {
      // try next candidate
    }
  }
  return '2.3.0';
}
