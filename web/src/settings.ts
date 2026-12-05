import type { AppSettings } from './types';

const DEFAULT_SETTINGS: AppSettings = {
  autoPrint: false,
  includeFunny: false,
  printArt: true,
  hidePreview: false,
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function settingOrDefault(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

export function loadSettings(): AppSettings {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem('momirSettings') || '{}');
    if (!isRecord(saved)) return { ...DEFAULT_SETTINGS };
    return {
      autoPrint: settingOrDefault(saved.autoPrint, DEFAULT_SETTINGS.autoPrint),
      includeFunny: settingOrDefault(saved.includeFunny, DEFAULT_SETTINGS.includeFunny),
      printArt: settingOrDefault(saved.printArt, DEFAULT_SETTINGS.printArt),
      hidePreview: settingOrDefault(saved.hidePreview, DEFAULT_SETTINGS.hidePreview),
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: AppSettings): void {
  localStorage.setItem('momirSettings', JSON.stringify(settings));
}
