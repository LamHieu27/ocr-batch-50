import React from 'react';
import { Cloud, Cpu, KeyRound, PenTool, SlidersHorizontal, Sparkles, Wand2, X } from 'lucide-react';
import {
  LANGUAGE_OPTIONS,
  PSM_OPTIONS,
  type GeminiDocType,
  type OcrLanguage,
  type OcrSettings,
  type PageSegMode,
  type PreprocessMode,
  type QuotaInfo,
} from '../types/ocr';

interface SettingsModalProps {
  open: boolean;
  settings: OcrSettings;
  isSignedIn?: boolean;
  quota?: QuotaInfo | null;
  onOpenAuth?: () => void;
  onChange: (next: OcrSettings) => void;
  onClose: () => void;
}

const PREPROCESS_OPTIONS: { value: PreprocessMode; label: string; desc: string }[] = [
  {
    value: 'auto',
    label: 'Tự động (Khuyên dùng)',
    desc: 'Tự căn chỉnh độ phân giải, viền trắng, cân bằng sáng và làm nét nhẹ cho cả ảnh chụp & ảnh màn hình.',
  },
  {
    value: 'document',
    label: 'Tài liệu in (Tăng nét mạnh)',
    desc: 'Kéo giãn tương phản theo histogram & tăng độ nét mạnh cho văn bản in mờ, thiếu sáng.',
  },
  {
    value: 'handwriting',
    label: 'Chữ viết tay (Tách nền)',
    desc: 'Phóng to nét, khử bóng nền & lọc nhiễu giấy kẻ ô bằng Adaptive Thresholding.',
  },
  {
    value: 'off',
    label: 'Tắt (Ảnh gốc)',
    desc: 'Giữ nguyên ảnh gốc không qua bộ lọc.',
  },
];

const GEMINI_DOC_TYPES: { value: GeminiDocType; label: string }[] = [
  { value: 'general', label: 'Tài liệu / Văn bản tổng quát' },
  { value: 'handwriting', label: 'Chữ viết tay (suy luận ngữ cảnh)' },
  { value: 'table', label: 'Bảng biểu / Hóa đơn (giữ cột)' },
  { value: 'code', label: 'Code / Terminal / Ảnh kỹ thuật' },
  { value: 'audio', label: 'Ghi âm / Giọng nói (Speech-to-Text)' },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  settings,
  isSignedIn = false,
  quota = null,
  onOpenAuth,
  onChange,
  onClose,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-5 w-5 text-indigo-600" />
            <h3 className="text-base font-semibold text-slate-900">Cài đặt nhận diện OCR</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-5 overflow-y-auto p-4 sm:p-5">
          {/* Handwriting Mode toggle */}
          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-indigo-200 bg-indigo-50/50 p-3.5 transition hover:bg-indigo-50">
            <input
              type="checkbox"
              checked={settings.handwritingMode}
              onChange={(e) => {
                const checked = e.target.checked;
                onChange({
                  ...settings,
                  handwritingMode: checked,
                  preprocessMode: checked ? 'handwriting' : 'auto',
                  geminiDocType: checked ? 'handwriting' : 'general',
                });
              }}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <div className="flex-1">
              <div className="flex items-center gap-1.5 text-sm font-semibold text-indigo-950">
                <PenTool className="h-4 w-4 text-indigo-600" />
                Chế độ nhận dạng Chữ viết tay
              </div>
              <p className="mt-0.5 text-xs text-slate-600">
                Tự động bật bộ lọc tách nét bút khỏi nền giấy (Tesseract) và dùng prompt chuyên
                đọc chữ viết tay theo ngữ cảnh (Gemini AI).
              </p>
            </div>
          </label>

          {/* Engine selection */}
          <div>
            <label className="mb-2 block text-sm font-medium text-slate-800">
              Công cụ nhận diện (OCR Engine)
            </label>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 sm:gap-2.5">
              <button
                type="button"
                onClick={() => onChange({ ...settings, engine: 'tesseract' })}
                className={`flex flex-col items-start rounded-xl border p-3 text-left transition ${
                  settings.engine === 'tesseract'
                    ? 'border-indigo-600 bg-indigo-50/70 ring-1 ring-indigo-600'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                  <Cpu className="h-4 w-4 text-indigo-600" />
                  <span className="text-xs sm:text-sm">Tesseract</span>
                </div>
                <p className="mt-1 text-[11px] leading-snug text-slate-500">
                  Miễn phí 100%, chạy offline không giới hạn trên trình duyệt.
                </p>
              </button>

              <button
                type="button"
                onClick={() => onChange({ ...settings, engine: 'cloud_ai' })}
                className={`flex flex-col items-start rounded-xl border p-3 text-left transition ${
                  settings.engine === 'cloud_ai'
                    ? 'border-indigo-600 bg-indigo-50/70 ring-1 ring-indigo-600'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                  <Cloud className="h-4 w-4 text-sky-600" />
                  <span className="text-xs sm:text-sm">AI Cloud</span>
                </div>
                <p className="mt-1 text-[11px] leading-snug text-slate-500">
                  Không cần API Key. 10 lượt/ngày miễn phí khi đăng nhập.
                </p>
              </button>

              <button
                type="button"
                onClick={() => onChange({ ...settings, engine: 'gemini' })}
                className={`flex flex-col items-start rounded-xl border p-3 text-left transition ${
                  settings.engine === 'gemini'
                    ? 'border-indigo-600 bg-indigo-50/70 ring-1 ring-indigo-600'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                  <Sparkles className="h-4 w-4 text-amber-500" />
                  <span className="text-xs sm:text-sm">Key riêng</span>
                </div>
                <p className="mt-1 text-[11px] leading-snug text-slate-500">
                  Tự nhập Gemini API Key cá nhân, gọi trực tiếp Google.
                </p>
              </button>
            </div>
          </div>

          {/* Language, PSM & Preprocess (for Tesseract) */}
          {settings.engine === 'tesseract' ? (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-800">
                    Ngôn ngữ văn bản
                  </label>
                  <select
                    value={settings.language}
                    onChange={(e) =>
                      onChange({ ...settings, language: e.target.value as OcrLanguage })
                    }
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 focus:outline-none"
                  >
                    {LANGUAGE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-800">
                    Bố cục trang (PSM)
                  </label>
                  <select
                    value={settings.psmMode}
                    onChange={(e) =>
                      onChange({ ...settings, psmMode: e.target.value as PageSegMode })
                    }
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 focus:outline-none"
                  >
                    {PSM_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-800">
                  Bộ lọc tiền xử lý ảnh
                </label>
                <div className="space-y-2">
                  {PREPROCESS_OPTIONS.map((opt) => (
                    <label
                      key={opt.value}
                      className={`flex cursor-pointer items-start gap-3 rounded-xl border p-2.5 transition ${
                        settings.preprocessMode === opt.value
                          ? 'border-indigo-500 bg-indigo-50/40'
                          : 'border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="radio"
                        name="preprocessMode"
                        checked={settings.preprocessMode === opt.value}
                        onChange={() => onChange({ ...settings, preprocessMode: opt.value })}
                        className="mt-0.5 h-4 w-4 border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      <div>
                        <p className="text-sm font-medium text-slate-800">{opt.label}</p>
                        <p className="text-xs text-slate-500">{opt.desc}</p>
                      </div>
                    </label>
                  ))}
                </div>
              </div>
            </>
          ) : settings.engine === 'cloud_ai' ? (
            <div className="space-y-3 rounded-xl border border-sky-200 bg-sky-50/60 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    AI Cloud (Cloudflare + Gemini Vision)
                  </p>
                  <p className="text-xs text-slate-600">
                    {isSignedIn && quota
                      ? `Hôm nay đã dùng ${quota.dailyUsed}/${quota.dailyLimit} lượt (${quota.plan.toUpperCase()})${quota.credits > 0 ? ` • +${quota.credits} credit` : ''}`
                      : 'Đăng nhập để dùng miễn phí 10 lượt AI mỗi ngày mà không cần API Key.'}
                  </p>
                </div>
                {!isSignedIn && onOpenAuth && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenAuth();
                    }}
                    className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                  >
                    Đăng nhập ngay
                  </button>
                )}
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Loại tài liệu (tối ưu prompt AI)
                </label>
                <select
                  value={settings.geminiDocType}
                  onChange={(e) =>
                    onChange({ ...settings, geminiDocType: e.target.value as GeminiDocType })
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                >
                  {GEMINI_DOC_TYPES.map((dt) => (
                    <option key={dt.value} value={dt.value}>
                      {dt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ) : (
            <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50/50 p-3.5">
              <div>
                <label className="mb-1 flex items-center gap-1.5 text-sm font-medium text-slate-800">
                  <KeyRound className="h-4 w-4 text-amber-600" />
                  Gemini API Key
                </label>
                <input
                  type="password"
                  value={settings.geminiApiKey}
                  onChange={(e) => onChange({ ...settings, geminiApiKey: e.target.value })}
                  placeholder="AIzaSy..."
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
                <p className="mt-1 text-xs text-slate-500">
                  Key lưu trong trình duyệt của bạn, gọi trực tiếp tới Google API.
                </p>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Model</label>
                  <select
                    value={settings.geminiModel}
                    onChange={(e) => onChange({ ...settings, geminiModel: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="gemini-flash-latest">gemini-flash-latest (Mới nhất &amp; Khuyên dùng)</option>
                    <option value="gemini-3.8-flash">gemini-3.8-flash (Ổn định, siêu chuẩn)</option>
                    <option value="gemini-3.6-flash">gemini-3.6-flash</option>
                    <option value="gemini-3.1-flash-lite">gemini-3.1-flash-lite (Siêu nhanh)</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Loại nội dung
                  </label>
                  <select
                    value={settings.geminiDocType}
                    onChange={(e) =>
                      onChange({ ...settings, geminiDocType: e.target.value as GeminiDocType })
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                  >
                    {GEMINI_DOC_TYPES.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          )}

          {/* Post-processing cleanup */}
          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-3 transition hover:bg-slate-50">
            <input
              type="checkbox"
              checked={settings.cleanText}
              onChange={(e) => onChange({ ...settings, cleanText: e.target.checked })}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <div className="flex-1">
              <div className="flex items-center gap-1.5 text-sm font-medium text-slate-800">
                <Wand2 className="h-4 w-4 text-indigo-600" />
                Tự động làm sạch văn bản
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                Chuẩn hóa xuống dòng thừa, xóa khoảng trắng lỗi trước dấu câu sau khi nhận diện.
              </p>
            </div>
          </label>

          {/* Concurrency */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-sm font-medium text-slate-800">
                Số luồng xử lý song song
              </label>
              <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-700">
                {settings.concurrency} luồng
              </span>
            </div>
            <input
              type="range"
              min={1}
              max={4}
              value={settings.concurrency}
              onChange={(e) => onChange({ ...settings, concurrency: Number(e.target.value) })}
              className="w-full accent-indigo-600"
            />
            <div className="mt-1 flex justify-between text-xs text-slate-400">
              <span>1 (Nhẹ máy / Mobile)</span>
              <span>3 (PC khuyên dùng)</span>
              <span>4 (Nhanh nhất)</span>
            </div>
          </div>
        </div>

        <div className="flex justify-end border-t border-slate-200 bg-slate-50 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="w-full rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-indigo-700 sm:w-auto sm:py-2"
          >
            Xong
          </button>
        </div>
      </div>
    </div>
  );
};
