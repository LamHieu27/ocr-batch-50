import { useEffect, useState } from 'react';
import type { OcrSettings } from '../types/ocr';

const SETTINGS_STORAGE_KEY = 'ocr_batch_settings_v1';

function getDefaultConcurrency(): number {
  if (typeof window !== 'undefined' && window.innerWidth < 640) {
    return 2;
  }
  return 3;
}

const DEFAULT_SETTINGS: OcrSettings = {
  language: 'vie+eng',
  engine: 'tesseract',
  preprocessMode: 'auto',
  psmMode: 'auto',
  handwritingMode: false,
  cleanText: true,
  concurrency: getDefaultConcurrency(),
  geminiApiKey: '',
  geminiModel: 'gemini-2.5-flash',
  geminiDocType: 'general',
};

function loadInitialSettings(): OcrSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<OcrSettings>;
    const concurrency =
      typeof parsed.concurrency === 'number' && Number.isFinite(parsed.concurrency)
        ? Math.min(4, Math.max(1, Math.round(parsed.concurrency)))
        : DEFAULT_SETTINGS.concurrency;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      concurrency,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function useOcrSettings() {
  const [settings, setSettings] = useState<OcrSettings>(loadInitialSettings);

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage quota errors
    }
  }, [settings]);

  return [settings, setSettings] as const;
}
