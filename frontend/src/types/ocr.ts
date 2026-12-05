export type OcrStatus = 'pending' | 'processing' | 'done' | 'error';

export type OcrLanguage = 'vie+eng' | 'vie' | 'eng' | 'jpn' | 'chi_sim' | 'kor';

export type OcrEngine = 'tesseract' | 'cloud_ai' | 'gemini';

export interface QuotaInfo {
  plan: 'free' | 'pro';
  dailyUsed: number;
  dailyLimit: number;
  credits: number;
}

export type PreprocessMode = 'auto' | 'off' | 'document' | 'handwriting';

export type PageSegMode = 'auto' | 'single_block' | 'single_column' | 'sparse_text';

export type GeminiDocType = 'general' | 'handwriting' | 'table' | 'code' | 'audio';

export type ItemSourceKind = 'image' | 'pdf-page' | 'audio' | 'docx' | 'spreadsheet' | 'text';

export interface ImageItem {
  id: string;
  file: File;
  name: string;
  size: number;
  previewUrl: string; // Empty string for non-visual document files (docx/xlsx/txt)
  sourceKind?: ItemSourceKind;
  rotation?: number; // 0, 90, 180, 270
  status: OcrStatus;
  progress: number; // 0 to 100
  progressMessage?: string;
  text: string;
  confidence?: number;
  error?: string;
  durationMs?: number;
}

export interface OcrSettings {
  language: OcrLanguage;
  engine: OcrEngine;
  preprocessMode: PreprocessMode;
  psmMode: PageSegMode;
  handwritingMode: boolean;
  cleanText: boolean;
  concurrency: number;
  geminiApiKey: string;
  geminiModel: string;
  geminiDocType: GeminiDocType;
}

export const MAX_PER_UPLOAD = 50;

export const ACCEPTED_FILE_TYPES =
  'image/*,audio/*,.mp3,.wav,.m4a,.ogg,.webm,.aac,.flac,.pdf,.docx,.xlsx,.xls,.csv,.txt,.md,.json,.xml,.html,.htm,.log';

export const LANGUAGE_OPTIONS: { value: OcrLanguage; label: string; short: string }[] = [
  { value: 'vie+eng', label: 'Tiếng Việt + Tiếng Anh', short: 'Việt + Anh' },
  { value: 'vie', label: 'Tiếng Việt', short: 'Việt' },
  { value: 'eng', label: 'Tiếng Anh', short: 'Anh' },
  { value: 'jpn', label: 'Tiếng Nhật', short: 'Nhật' },
  { value: 'chi_sim', label: 'Tiếng Trung (Giản thể)', short: 'Trung' },
  { value: 'kor', label: 'Tiếng Hàn', short: 'Hàn' },
];

export const PSM_OPTIONS: { value: PageSegMode; label: string; desc: string }[] = [
  { value: 'auto', label: 'Tự động (Auto)', desc: 'Phù hợp đa số tài liệu nhiều đoạn, bố cục hỗn hợp.' },
  { value: 'single_block', label: 'Một khối văn bản', desc: 'Tốt cho trang sách, đoạn văn liền mạch, chữ viết tay.' },
  { value: 'single_column', label: 'Một cột dọc', desc: 'Tốt cho bài báo, hóa đơn hoặc danh sách dài.' },
  { value: 'sparse_text', label: 'Chữ rời rạc (UI / Biển hiệu)', desc: 'Tốt cho ảnh chụp màn hình app, menu, biển bảng.' },
];
