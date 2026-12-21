export type {
  IPlatformAdapter,
  AdapterValidationIssue,
  AdapterValidationResult,
} from '../../shared/types/contracts.js';

export interface DesktopExportTargetContract {
  readonly target: 'windows_exe' | 'android_apk';
  readonly displayName: string;
  readonly targetMilestone: 'V0.9';
  readonly isExportImplemented: false;
  readonly packagingStrategy: string;
}

export const FUTURE_PACKAGING_TARGETS: DesktopExportTargetContract[] = [
  {
    target: 'windows_exe',
    displayName: 'Windows EXE (Standalone Desktop)',
    targetMilestone: 'V0.9',
    isExportImplemented: false,
    packagingStrategy: 'Bundle Standalone Web Build inside Tauri v2 / WebView2 shell',
  },
  {
    target: 'android_apk',
    displayName: 'Android APK (Mobile Touch Ready)',
    targetMilestone: 'V0.9',
    isExportImplemented: false,
    packagingStrategy: 'Bundle Standalone Web Build + Virtual Touch Controls via Capacitor',
  },
];
