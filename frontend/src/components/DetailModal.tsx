import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FileAudio,
  FileText,
  Loader2,
  RotateCcw,
  RotateCw,
  Sparkles,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { ImageItem, PreprocessMode } from '../types/ocr';
import { copyToClipboard, exportSingleAsTxt } from '../utils/exportUtils';
import { formatFileSize, preprocessImageForOcr } from '../utils/imagePreprocess';

interface DetailModalProps {
  item: ImageItem | null;
  currentIndex: number;
  totalCount: number;
  isBatchRunning: boolean;
  preprocessMode: PreprocessMode;
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
  onUpdateText: (id: string, text: string) => void;
  onRotate: (id: string) => void;
  onRerunSingle: (id: string) => void;
}

export const DetailModal: React.FC<DetailModalProps> = ({
  item,
  currentIndex,
  totalCount,
  isBatchRunning,
  preprocessMode,
  onClose,
  onPrev,
  onNext,
  onUpdateText,
  onRotate,
  onRerunSingle,
}) => {
  const [copied, setCopied] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const [mobileTab, setMobileTab] = useState<'split' | 'image' | 'text'>('split');
  const [showProcessed, setShowProcessed] = useState(false);
  const [processedUrl, setProcessedUrl] = useState<string | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);

  useEffect(() => {
    if (!item) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft' && (e.target as HTMLElement)?.tagName !== 'TEXTAREA') {
        onPrev();
      }
      if (e.key === 'ArrowRight' && (e.target as HTMLElement)?.tagName !== 'TEXTAREA') {
        onNext();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [item, onClose, onPrev, onNext]);

  useEffect(() => {
    if (!item || !showProcessed || item.sourceKind === 'audio') return;
    let active = true;
    let objectUrl: string | null = null;

    preprocessImageForOcr(item.file, preprocessMode, item.rotation ?? 0)
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setProcessedUrl(objectUrl);
      })
      .catch(() => {
        if (active) setShowProcessed(false);
      })
      .finally(() => {
        if (active) setLoadingPreview(false);
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [item, showProcessed, preprocessMode]);

  if (!item) return null;

  const handleToggleProcessed = () => {
    if (!showProcessed) {
      setLoadingPreview(true);
      setShowProcessed(true);
    } else {
      setShowProcessed(false);
      setProcessedUrl(null);
    }
  };

  const handleCopy = async () => {
    const ok = await copyToClipboard(item.text);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }
  };

  const wordCount = item.text.trim() ? item.text.trim().split(/\s+/).length : 0;
  const isAudioItem = item.sourceKind === 'audio';
  const hasVisualPreview = Boolean(item.previewUrl);
  const activeImgSrc = showProcessed && processedUrl ? processedUrl : item.previewUrl;
  const imgRotation = showProcessed ? 0 : item.rotation ?? 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-0 backdrop-blur-xs sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex h-[100dvh] w-full max-w-6xl flex-col overflow-hidden rounded-none bg-white shadow-2xl sm:h-[88vh] sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-3.5 py-3 sm:px-5 sm:py-3.5">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <span className="shrink-0 rounded-lg bg-indigo-50 px-2 py-1 text-xs font-semibold text-indigo-700 sm:px-2.5">
              #{currentIndex + 1}/{totalCount}
            </span>
            <h3 className="truncate text-sm font-semibold text-slate-900 sm:text-base">
              {item.name}
            </h3>
            <span className="hidden text-xs text-slate-400 md:inline">
              {formatFileSize(item.size)}
              {item.confidence !== undefined && ` • Độ tin cậy: ${item.confidence}%`}
              {item.durationMs !== undefined && ` • ${(item.durationMs / 1000).toFixed(1)}s`}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
            <button
              type="button"
              onClick={onPrev}
              disabled={currentIndex <= 0}
              className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 disabled:opacity-40 sm:p-1.5"
              title="Ảnh trước (←)"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onNext}
              disabled={currentIndex >= totalCount - 1}
              className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 disabled:opacity-40 sm:p-1.5"
              title="Ảnh tiếp theo (→)"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="ml-1 rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800 sm:ml-2 sm:p-1.5"
              title="Đóng (Esc)"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Mobile view mode switcher (only for visual items) */}
        {hasVisualPreview && (
          <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-3.5 py-2 lg:hidden">
            <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-0.5 text-xs font-medium">
              {(
                [
                  { key: 'split', label: 'Chia đôi' },
                  { key: 'image', label: isAudioItem ? 'Nghe lại' : 'Xem ảnh' },
                  { key: 'text', label: 'Văn bản' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setMobileTab(tab.key)}
                  className={`rounded-md px-2.5 py-1 transition ${
                    mobileTab === tab.key
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <span className="text-xs text-slate-500">
              {item.confidence !== undefined ? `Tin cậy: ${item.confidence}%` : formatFileSize(item.size)}
            </span>
          </div>
        )}

        {/* Body split */}
        <div
          className={`grid flex-1 grid-cols-1 overflow-hidden ${
            hasVisualPreview ? 'lg:grid-cols-2' : ''
          }`}
        >
          {/* Left: Image preview or Audio player */}
          {hasVisualPreview && (
            <div
              className={`relative items-center justify-center overflow-auto border-b border-slate-200 bg-slate-950/5 p-3 sm:p-4 lg:flex lg:border-r lg:border-b-0 ${
                mobileTab === 'text' ? 'hidden' : 'flex'
              } ${mobileTab === 'split' ? 'max-h-[38dvh] lg:max-h-none' : 'flex-1'}`}
            >
              {isAudioItem ? (
                <div className="flex w-full max-w-md flex-col items-center gap-4 rounded-2xl border border-violet-200 bg-white p-6 text-center shadow-xs">
                  <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-violet-100 text-violet-600">
                    <FileAudio className="h-8 w-8" />
                  </div>
                  <div className="min-w-0 w-full">
                    <p className="truncate text-sm font-semibold text-slate-900" title={item.name}>
                      {item.name}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {formatFileSize(item.size)} • Chuyển giọng nói thành văn bản bằng AI
                    </p>
                  </div>
                  <audio
                    controls
                    src={item.previewUrl}
                    className="w-full"
                  />
                  <p className="text-[11px] text-slate-400">
                    Bạn có thể vừa nghe lại đoạn ghi âm vừa chỉnh sửa trực tiếp phần văn bản bên phải.
                  </p>
                </div>
              ) : (
                <>
                  <img
                    src={activeImgSrc}
                    alt={item.name}
                    onClick={() => setZoomed((z) => !z)}
                    style={imgRotation ? { transform: `rotate(${imgRotation}deg)` } : undefined}
                    className={`cursor-zoom-in rounded-lg shadow-sm transition-transform duration-200 ${
                      zoomed ? 'max-w-none scale-150 cursor-zoom-out' : 'max-h-full max-w-full object-contain'
                    }`}
                  />

                  <div className="absolute right-3 bottom-3 flex flex-wrap items-center gap-1.5 sm:right-4 sm:bottom-4">
                    <button
                      type="button"
                      disabled={isBatchRunning || item.status === 'processing'}
                      onClick={() => onRotate(item.id)}
                      title="Xoay ảnh 90° theo chiều kim đồng hồ"
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-900/75 px-2.5 py-1.5 text-xs font-medium text-white backdrop-blur-xs hover:bg-slate-900 disabled:opacity-40"
                    >
                      <RotateCw className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Xoay 90°</span>
                    </button>

                    {preprocessMode !== 'off' && (
                      <button
                        type="button"
                        onClick={handleToggleProcessed}
                        title="Xem thử ảnh sau khi lọc tiền xử lý"
                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium backdrop-blur-xs transition ${
                          showProcessed
                            ? 'bg-indigo-600 text-white'
                            : 'bg-slate-900/75 text-white hover:bg-slate-900'
                        }`}
                      >
                        {loadingPreview ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="h-3.5 w-3.5" />
                        )}
                        <span className="hidden sm:inline">
                          {showProcessed ? 'Ảnh gốc' : 'Ảnh đã lọc'}
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setZoomed((z) => !z)}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-900/75 px-2.5 py-1.5 text-xs font-medium text-white backdrop-blur-xs hover:bg-slate-900"
                    >
                      {zoomed ? <ZoomOut className="h-3.5 w-3.5" /> : <ZoomIn className="h-3.5 w-3.5" />}
                      <span className="hidden sm:inline">{zoomed ? 'Thu nhỏ' : 'Phóng to'}</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

          {/* Right: Extracted text editor */}
          <div
            className={`flex-col overflow-hidden bg-white p-3.5 sm:p-5 lg:flex ${
              hasVisualPreview && mobileTab === 'image' ? 'hidden' : 'flex flex-1'
            }`}
          >
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 sm:mb-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                <FileText className="h-4 w-4 text-indigo-600" />
                <span>Văn bản</span>
                <span className="text-xs font-normal text-slate-400">
                  ({wordCount} từ • {item.text.length} ký tự)
                </span>
              </div>
              <div className="flex items-center gap-1.5 sm:gap-2">
                {hasVisualPreview && (
                  <button
                    type="button"
                    onClick={() => onRerunSingle(item.id)}
                    disabled={isBatchRunning || item.status === 'processing'}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-40 sm:px-3"
                  >
                    {item.status === 'processing' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-600" />
                    ) : (
                      <RotateCcw className="h-3.5 w-3.5 text-slate-500" />
                    )}
                    Nhận diện lại
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => exportSingleAsTxt(item)}
                  disabled={!item.text}
                  title="Tải file .txt cho ảnh này"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-40"
                >
                  <Download className="h-3.5 w-3.5 text-slate-500" />
                  <span className="hidden sm:inline">.TXT</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopy}
                  disabled={!item.text}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-50 px-2.5 py-1.5 text-xs font-medium text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-40 sm:px-3"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      <span className="text-emerald-700">Đã chép</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Sao chép
                    </>
                  )}
                </button>
              </div>
            </div>

            {item.status === 'error' && (
              <div className="mb-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                Lỗi: {item.error}
              </div>
            )}

            {item.status === 'done' && item.confidence !== undefined && item.confidence < 65 && (
              <div className="mb-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                <span>
                  Độ tin cậy thấp ({item.confidence}%). Bạn có thể thử <strong>Xoay ảnh</strong>,
                  đổi <strong>Bộ lọc</strong> hoặc dùng <strong>Gemini AI</strong> rồi nhấn{' '}
                  <strong>Nhận diện lại</strong>.
                </span>
              </div>
            )}

            <textarea
              value={item.text}
              onChange={(e) => onUpdateText(item.id, e.target.value)}
              placeholder={
                item.status === 'pending'
                  ? 'Ảnh này chưa được chuyển đổi...'
                  : item.status === 'processing'
                  ? 'Đang nhận diện văn bản...'
                  : 'Không có văn bản hoặc bạn có thể nhập/chỉnh sửa tại đây...'
              }
              className="flex-1 resize-none rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 font-sans text-sm leading-relaxed text-slate-800 focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-100 focus:outline-none sm:p-4"
            />
          </div>
        </div>
      </div>
    </div>
  );
};
