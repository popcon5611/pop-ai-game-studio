import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export interface PlatformToolchainStatus {
  platform: 'web' | 'windows_exe' | 'android_apk' | 'ios_ipados' | 'roblox_unity';
  titleTh: string;
  status: 'ready' | 'blocked' | 'pwa_only' | 'optional_contract';
  detectedTools: string[];
  missingTools: string[];
  noteTh: string;
}

function hasBinary(cmd: string): boolean {
  try {
    const tool = process.platform === 'win32' ? 'where' : 'which';
    execFileSync(tool, [cmd], { stdio: 'ignore', timeout: 2500 });
    return true;
  } catch {
    return false;
  }
}

export function probeExportToolchains(rootDir = process.cwd()): PlatformToolchainStatus[] {
  const hasNode = hasBinary('node');
  const hasRustc = hasBinary('rustc');
  const hasCargo = hasBinary('cargo');
  const hasJava = hasBinary('java');
  const hasGradle = hasBinary('gradle');
  const hasAndroidHome = Boolean(process.env.ANDROID_HOME && process.env.ANDROID_HOME.trim().length > 0);
  const hasPhaserRuntime = fs.existsSync(path.join(rootDir, 'node_modules', 'phaser', 'dist', 'phaser.min.js'));
  const has3dRuntime = fs.existsSync(path.join(rootDir, 'dist', 'standalone-3d', 'runtime3d.js'));
  const webReady = hasPhaserRuntime && has3dRuntime;

  const exeReady = hasRustc && hasCargo;
  const apkReady = hasJava && hasGradle && hasAndroidHome;

  return [
    {
      platform: 'web',
      titleTh: 'Web Game (HTML5 / Phaser 2D & Three.js + Rapier 3D)',
      status: webReady ? 'ready' : 'blocked',
      detectedTools: [
        ...(hasNode ? ['Node.js'] : []),
        ...(hasPhaserRuntime ? ['Phaser 3 Runtime'] : []),
        ...(has3dRuntime ? ['Three.js + Rapier 3D Runtime'] : []),
      ],
      missingTools: [
        ...(hasPhaserRuntime ? [] : ['phaser.min.js']),
        ...(has3dRuntime ? [] : ['dist/standalone-3d/runtime3d.js (run npm run build:standalone3d)']),
      ],
      noteTh: webReady
        ? 'พร้อมส่งออก Standalone Web Build 100% (มี build-manifest.json + SHA-256 และ NOTICE_LICENSES.txt)'
        : 'BLOCKER: ยังไม่พบไฟล์ Runtime สำหรับ Standalone Export กรุณารัน npm run build',
    },
    {
      platform: 'windows_exe',
      titleTh: 'Windows EXE (Tauri / WebView2)',
      status: exeReady ? 'ready' : 'blocked',
      detectedTools: [...(hasRustc ? ['rustc'] : []), ...(hasCargo ? ['cargo'] : [])],
      missingTools: [...(hasRustc ? [] : ['rustc']), ...(hasCargo ? [] : ['cargo (Rust Toolchain)'])],
      noteTh: exeReady
        ? 'ตรวจพบ Rust/Cargo พร้อมสำหรับห่อแพ็กเกจ EXE'
        : 'BLOCKER: ยังไม่พบ Rust/Cargo บนเครื่อง — ไม่สร้าง .exe ปลอม สามารถใช้ Portable Web Build แทนได้ทันที',
    },
    {
      platform: 'android_apk',
      titleTh: 'Android Debug APK (Capacitor / WebView)',
      status: apkReady ? 'ready' : 'blocked',
      detectedTools: [
        ...(hasJava ? ['java'] : []),
        ...(hasGradle ? ['gradle'] : []),
        ...(hasAndroidHome ? ['ANDROID_HOME'] : []),
      ],
      missingTools: [
        ...(hasJava ? [] : ['Java JDK']),
        ...(hasGradle ? [] : ['Gradle']),
        ...(hasAndroidHome ? [] : ['ANDROID_HOME / Android SDK']),
      ],
      noteTh: apkReady
        ? 'ตรวจพบ Java + Gradle + Android SDK พร้อมสำหรับ Debug APK'
        : 'BLOCKER: ยังไม่พบ Java/Gradle/Android SDK — ไม่สร้าง .apk ปลอม สามารถใช้โหมด PWA บนมือถือได้',
    },
    {
      platform: 'ios_ipados',
      titleTh: 'iOS / iPadOS',
      status: 'pwa_only',
      detectedTools: ['manifest.webmanifest (PWA)'],
      missingTools: ['macOS + Xcode (เฉพาะ Native iOS)'],
      noteTh: 'รองรับ PWA บน Safari/iPadOS; การสร้างไฟล์ Native IPA ต้องทำบน macOS/Xcode',
    },
    {
      platform: 'roblox_unity',
      titleTh: 'Roblox Studio / Unity 6 (Optional Adapters)',
      status: 'optional_contract',
      detectedTools: ['Project Schema v7 Contract'],
      missingTools: [],
      noteTh: 'Optional Platform Adapters — แยกจาก Standalone Workflow และไม่แก้ไขโปรเจกต์เกมภายนอก',
    },
  ];
}
