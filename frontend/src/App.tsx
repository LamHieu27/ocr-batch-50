import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Cloud,
  Copy,
  Crown,
  Download,
  FileArchive,
  FileAudio,
  FileCode2,
  FileSpreadsheet,
  FileText,
  LayoutGrid,
  ListOrdered,
  Pause,
  PenTool,
  Play,
  Replace,
  RotateCcw,
  ScanText,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  UploadCloud,
  User as UserIcon,
} from 'lucide-react';
import { AuthModal } from './components/AuthModal';
import { DetailModal } from './components/DetailModal';
import { DropZone } from './components/DropZone';
import { FindReplaceModal } from './components/FindReplaceModal';
import { ImageCard } from './components/ImageCard';
import { PricingModal } from './components/PricingModal';
import { PrivacyModal } from './components/PrivacyModal';
import { SettingsModal } from './components/SettingsModal';
import { useAuthQuota } from './hooks/useAuthQuota';
import { useOcrSession, type NoticeType } from './hooks/useOcrSession';
import { useOcrSettings } from './hooks/useOcrSettings';
import { API_BASE_URL } from './lib/supabase';
import {
  LANGUAGE_OPTIONS,
  MAX_PER_UPLOAD,
  type ImageItem,
  type OcrLanguage,
} from './types/ocr';
import {
  copyToClipboard,
  exportAsDocx,
  exportAsExcel,
  exportAsJson,
  exportAsMarkdown,
  exportAsTxt,
  exportAsZip,
  getCombinedText,
} from './utils/exportUtils';

export function App() {
  const [settings, setSettings] = useOcrSettings();
  const {
    user,
    accessToken,
    quota,
    refreshQuota,
    setQuotaFromApi,
    signInWithGoogle,
    signInWithEmail,
    signOut,
  } = useAuthQuota();

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [findReplaceOpen, setFindReplaceOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [pricingOpen, setPricingOpen] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [viewMode, setViewMode] = useState<'grid' | 'combined'>('grid');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'done' | 'error' | 'pending'>('all');
  const [notice, setNotice] = useState<{ type: NoticeType; text: string } | null>(null);
  const [copiedAll, setCopiedAll] = useState(false);

  const showNotice = useCallback((type: NoticeType, text: string) => {
    setNotice({ type, text });
  }, []);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(t);
  }, [notice]);

  const cloudAuth = useMemo(
    () => ({
      apiBaseUrl: API_BASE_URL,
      accessToken,
      onQuotaUpdate: setQuotaFromApi,
    }),
    [accessToken, setQuotaFromApi]
  );

  const {
    items,
    stats,
    isRunning,
    isImporting,
    importMessage,
    isPaused,
    canUndoReplace,
    addFiles,
    updateItem,
    handleStartOcr,
    handleTogglePause,
    handleCancel,
    handleRemove: removeSessionItem,
    handleClearAll: clearSessionAll,
    handleRotate,
    handleReorder,
    handleRerunSingle,
    handleRetryAllErrors,
    handleReplaceAll,
    handleUndoReplace,
  } = useOcrSession({ settings, showNotice, cloudAuth });

  // Support Ctrl+V paste images anywhere
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      if (isRunning || settingsOpen || findReplaceOpen) return;
      const clipboardItems = e.clipboardData?.items;
      if (!clipboardItems) return;

      const pastedFiles: File[] = [];
      for (const ci of Array.from(clipboardItems)) {
        if (ci.type.startsWith('image/')) {
          const file = ci.getAsFile();
          if (file) {
            const ext = file.type.split('/')[1] || 'png';
            const namedFile = new File([file], `clipboard-${Date.now()}.${ext}`, {
              type: file.type,
            });
            pastedFiles.push(namedFile);
          }
        }
      }
      if (pastedFiles.length > 0) {
        void addFiles(pastedFiles);
        showNotice('info', `Đã dán ${pastedFiles.length} ảnh từ clipboard.`);
      }
    };

    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [addFiles, findReplaceOpen, isRunning, settingsOpen, showNotice]);

  const handleRemove = useCallback(
    (id: string) => {
      removeSessionItem(id);
      setSelectedId((prev) => (prev === id ? null : prev));
    },
    [removeSessionItem]
  );

  const handleClearAll = () => {
    if (clearSessionAll()) {
      setSelectedId(null);
      setSearchQuery('');
      setStatusFilter('all');
    }
  };

  const handleSelectCard = useCallback((it: ImageItem) => {
    setSelectedId(it.id);
  }, []);

  const handleCopyAll = async () => {
    const combined = getCombinedText(items);
    if (!combined) return;
    const ok = await copyToClipboard(combined);
    if (ok) {
      setCopiedAll(true);
      setTimeout(() => setCopiedAll(false), 1800);
    } else {
      showNotice('error', 'Không thể sao chép tự động. Hãy chuyển sang tab "Văn bản gộp" để chép thủ công.');
    }
  };

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list: { item: ImageItem; originalIndex: number }[] = [];
    items.forEach((item, originalIndex) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return;
      if (q && !item.name.toLowerCase().includes(q) && !item.text.toLowerCase().includes(q)) return;
      list.push({ item, originalIndex });
    });
    return list;
  }, [items, searchQuery, statusFilter]);

  const canReorder =
    !isRunning && statusFilter === 'all' && searchQuery.trim() === '' && items.length > 1;

  const selectedIndex = useMemo(
    () => (selectedId ? items.findIndex((i) => i.id === selectedId) : -1),
    [items, selectedId]
  );
  const selectedItem = selectedIndex >= 0 ? items[selectedIndex] : null;

  const currentLangLabel =
    LANGUAGE_OPTIONS.find((l) => l.value === settings.language)?.short ?? settings.language;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5 sm:gap-3 sm:px-6 sm:py-3">
          <div className="flex items-center gap-2.5 sm:gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm sm:h-10 sm:w-10">
              <ScanText className="h-4.5 w-4.5 sm:h-5 sm:w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold tracking-tight text-slate-900 sm:text-lg">
                  OCR Batch 50
                </h1>
                <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 sm:px-2.5 sm:text-xs">
                  {MAX_PER_UPLOAD} mục/lần
                </span>
              </div>
              <p className="hidden text-xs text-slate-500 sm:block">
                Chuyển đổi hàng loạt hình ảnh &amp; tài liệu thành văn bản nhanh chóng
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Quick Handwriting Mode Toggle */}
            <button
              type="button"
              disabled={isRunning}
              onClick={() =>
                setSettings((s) => {
                  const next = !s.handwritingMode;
                  return {
                    ...s,
                    handwritingMode: next,
                    preprocessMode: next ? 'handwriting' : 'auto',
                    geminiDocType: next ? 'handwriting' : 'general',
                  };
                })
              }
              title="Bật/tắt chế độ tối ưu nhận dạng chữ viết tay"
              className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold transition disabled:opacity-50 sm:px-3 ${
                settings.handwritingMode
                  ? 'border-indigo-600 bg-indigo-50 text-indigo-700 shadow-2xs'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              <PenTool className="h-3.5 w-3.5" />
              <span className="hidden xs:inline sm:inline">
                Viết tay{settings.handwritingMode ? ': BẬT' : ''}
              </span>
            </button>

            {/* Quick language selector */}
            <select
              disabled={isRunning || settings.engine !== 'tesseract'}
              value={settings.language}
              onChange={(e) =>
                setSettings((s) => ({ ...s, language: e.target.value as OcrLanguage }))
              }
              title="Ngôn ngữ nhận diện"
              className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:outline-none disabled:opacity-50 sm:px-3"
            >
              {LANGUAGE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.short}
                </option>
              ))}
            </select>

            <button
              type="button"
              disabled={isRunning}
              onClick={() => setSettingsOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 shadow-2xs transition hover:bg-slate-50 disabled:opacity-50 sm:gap-2 sm:px-3"
            >
              <Settings className="h-4 w-4 text-slate-500" />
              <span className="hidden sm:inline">
                {settings.engine === 'cloud_ai'
                  ? 'AI Cloud'
                  : settings.engine === 'gemini'
                  ? 'Gemini Key'
                  : `Tesseract (${currentLangLabel})`}
              </span>
              <span className="sm:hidden">Cài đặt</span>
            </button>

            <button
              type="button"
              onClick={() => setPricingOpen(true)}
              className="hidden items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50/70 px-2.5 py-2 text-xs font-semibold text-amber-800 transition hover:bg-amber-100 md:inline-flex"
            >
              <Crown className="h-3.5 w-3.5 text-amber-600" />
              Bảng giá
            </button>

            <button
              type="button"
              onClick={() => setAuthOpen(true)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold transition sm:px-3 ${
                user
                  ? 'border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
                  : 'border-slate-900 bg-slate-900 text-white hover:bg-slate-800'
              }`}
            >
              {user ? (
                <>
                  <Cloud className="h-3.5 w-3.5" />
                  <span>
                    {quota
                      ? `AI: ${Math.max(0, quota.dailyLimit - quota.dailyUsed)}/${quota.dailyLimit}`
                      : 'Tài khoản'}
                  </span>
                </>
              ) : (
                <>
                  <UserIcon className="h-3.5 w-3.5" />
                  <span>Đăng nhập</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      <main
        className={`mx-auto max-w-7xl space-y-4 px-3.5 py-4 sm:space-y-5 sm:px-6 sm:py-6 ${
          items.length > 0 ? 'pb-24 sm:pb-6' : ''
        }`}
      >
        {/* Notice Banner */}
        {notice && (
          <div
            className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
              notice.type === 'error'
                ? 'border-rose-200 bg-rose-50 text-rose-800'
                : notice.type === 'warn'
                ? 'border-amber-200 bg-amber-50 text-amber-800'
                : 'border-indigo-200 bg-indigo-50 text-indigo-800'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{notice.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="text-xs font-semibold underline"
            >
              Đóng
            </button>
          </div>
        )}

        {/* Dropzone */}
        <DropZone
          currentCount={items.length}
          disabled={isRunning}
          isImporting={isImporting}
          importMessage={importMessage}
          onFilesSelected={addFiles}
        />

        {/* Use-case Quick Presets & Onboarding when empty */}
        {items.length === 0 && (
          <>
            <section className="rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-2xs sm:p-4">
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                  Chọn nhanh chế độ theo tài liệu của bạn
                </span>
                <span className="text-[11px] text-slate-400">
                  Áp dụng cấu hình tối ưu chỉ với 1 chạm
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                <button
                  type="button"
                  onClick={() => {
                    setSettings((s) => ({
                      ...s,
                      handwritingMode: true,
                      preprocessMode: 'handwriting',
                      geminiDocType: 'handwriting',
                      engine: user ? 'cloud_ai' : s.engine,
                    }));
                    showNotice('info', 'Đã bật chế độ tối ưu đọc Chữ viết tay → Word.');
                  }}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition ${
                    settings.handwritingMode
                      ? 'border-indigo-500 bg-indigo-50 text-indigo-700'
                      : 'border-slate-200 bg-slate-50/60 text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/40'
                  }`}
                >
                  <PenTool className="h-4 w-4 shrink-0 text-indigo-600" />
                  <span>Viết tay → Word</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSettings((s) => ({
                      ...s,
                      handwritingMode: false,
                      preprocessMode: 'document',
                      geminiDocType: 'table',
                      engine: user ? 'cloud_ai' : s.engine,
                    }));
                    showNotice('info', 'Đã bật chế độ trích xuất Hóa đơn / Bảng biểu → Excel.');
                  }}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition ${
                    settings.geminiDocType === 'table' && !settings.handwritingMode
                      ? 'border-emerald-500 bg-emerald-50 text-emerald-700'
                      : 'border-slate-200 bg-slate-50/60 text-slate-700 hover:border-emerald-300 hover:bg-emerald-50/40'
                  }`}
                >
                  <FileSpreadsheet className="h-4 w-4 shrink-0 text-emerald-600" />
                  <span>Bảng → Excel</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSettings((s) => ({
                      ...s,
                      handwritingMode: false,
                      geminiDocType: 'audio',
                      engine: user ? 'cloud_ai' : s.engine,
                    }));
                    showNotice(
                      'info',
                      'Đã bật chế độ Ghi âm → Văn bản. Hãy tải lên file MP3, WAV hoặc M4A!'
                    );
                  }}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition ${
                    settings.geminiDocType === 'audio'
                      ? 'border-violet-500 bg-violet-50 text-violet-700'
                      : 'border-slate-200 bg-slate-50/60 text-slate-700 hover:border-violet-300 hover:bg-violet-50/40'
                  }`}
                >
                  <FileAudio className="h-4 w-4 shrink-0 text-violet-600" />
                  <span>Ghi âm → Chữ</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSettings((s) => ({
                      ...s,
                      handwritingMode: false,
                      preprocessMode: 'auto',
                      geminiDocType: 'code',
                      engine: user ? 'cloud_ai' : s.engine,
                    }));
                    showNotice('info', 'Đã bật chế độ đọc Code / Terminal.');
                  }}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition ${
                    settings.geminiDocType === 'code'
                      ? 'border-amber-500 bg-amber-50 text-amber-800'
                      : 'border-slate-200 bg-slate-50/60 text-slate-700 hover:border-amber-300 hover:bg-amber-50/40'
                  }`}
                >
                  <FileCode2 className="h-4 w-4 shrink-0 text-amber-600" />
                  <span>Code / Terminal</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSettings((s) => ({
                      ...s,
                      engine: 'tesseract',
                      handwritingMode: false,
                      preprocessMode: 'document',
                      geminiDocType: 'general',
                    }));
                    showNotice('info', 'Đã bật chế độ Tài liệu in / PDF (Offline miễn phí 100%).');
                  }}
                  className={`col-span-2 flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition sm:col-span-1 ${
                    settings.engine === 'tesseract' &&
                    settings.preprocessMode === 'document' &&
                    !settings.handwritingMode
                      ? 'border-slate-800 bg-slate-900 text-white'
                      : 'border-slate-200 bg-slate-50/60 text-slate-700 hover:border-slate-400 hover:bg-slate-100'
                  }`}
                >
                  <FileText className="h-4 w-4 shrink-0" />
                  <span>PDF / In (Offline)</span>
                </button>
              </div>
            </section>

            <section className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
            <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
              <div className="mb-2.5 flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                <UploadCloud className="h-4.5 w-4.5" />
              </div>
              <h3 className="text-sm font-semibold text-slate-900">1. Tải ảnh hoặc file tài liệu</h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                Tải lên không giới hạn tổng số lượng (tối đa {MAX_PER_UPLOAD} mục mỗi lần tải): ảnh,{' '}
                <span className="font-medium text-slate-700">PDF, Word (.docx), Excel (.xlsx), TXT/CSV</span>, dán{' '}
                <span className="font-medium text-slate-700">Ctrl + V</span> hoặc chụp bằng camera.
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
              <div className="mb-2.5 flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                <Sparkles className="h-4.5 w-4.5" />
              </div>
              <h3 className="text-sm font-semibold text-slate-900">2. Nhận diện &amp; lưu tự động</h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                Tự động lưu phiên làm việc trên trình duyệt, không sợ mất dữ liệu khi tải lại trang.
                Bật chế độ <span className="font-medium text-slate-700">Viết tay</span> hoặc{' '}
                <span className="font-medium text-slate-700">Gemini AI</span> cho chữ khó &amp; bảng
                biểu.
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
              <div className="mb-2.5 flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                <ShieldCheck className="h-4.5 w-4.5" />
              </div>
              <h3 className="text-sm font-semibold text-slate-900">3. Sửa hàng loạt &amp; xuất Word/Excel</h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                Kéo-thả sắp xếp trang, tìm &amp; thay thế hàng loạt, sau đó xuất nhanh ra{' '}
                <span className="font-medium text-slate-700">.DOCX, .XLSX, .TXT, .MD, .ZIP, .JSON</span>.
              </p>
            </div>
          </section>
          </>
        )}

        {/* Batch Controls & Progress */}
        {items.length > 0 && (
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              {/* Primary action buttons */}
              <div className="flex flex-wrap items-center gap-2.5">
                {!isRunning ? (
                  <button
                    type="button"
                    onClick={handleStartOcr}
                    disabled={stats.pending + stats.error === 0}
                    className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-300"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    Bắt đầu chuyển đổi ({stats.pending + stats.error} mục)
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={handleTogglePause}
                      className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-amber-600"
                    >
                      {isPaused ? (
                        <>
                          <Play className="h-4 w-4 fill-current" />
                          Tiếp tục
                        </>
                      ) : (
                        <>
                          <Pause className="h-4 w-4" />
                          Tạm dừng
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={handleCancel}
                      className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-rose-700"
                    >
                      <Square className="h-4 w-4 fill-current" />
                      Dừng
                    </button>
                  </>
                )}

                {stats.error > 0 && !isRunning && (
                  <button
                    type="button"
                    onClick={handleRetryAllErrors}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm font-medium text-amber-800 hover:bg-amber-100"
                  >
                    <RotateCcw className="h-4 w-4" />
                    Thử lại {stats.error} ảnh lỗi
                  </button>
                )}

                {stats.done > 0 && !isRunning && (
                  <button
                    type="button"
                    onClick={() => setFindReplaceOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                    title="Tìm và thay thế văn bản trên toàn bộ các mục đã trích xuất"
                  >
                    <Replace className="h-4 w-4 text-indigo-600" />
                    Tìm &amp; thay thế
                  </button>
                )}

                {!isRunning && (
                  <button
                    type="button"
                    onClick={handleClearAll}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-600 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash2 className="h-4 w-4" />
                    Xóa tất cả
                  </button>
                )}
              </div>

              {/* Export buttons */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={stats.done === 0}
                  onClick={handleCopyAll}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-40"
                >
                  {copiedAll ? (
                    <>
                      <Check className="h-4 w-4 text-emerald-600" />
                      <span className="text-emerald-700">Đã sao chép</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4" />
                      Chép tất cả
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={stats.done === 0}
                  onClick={() => void exportAsDocx(items)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-40"
                  title="Xuất toàn bộ văn bản ra file Word (.docx)"
                >
                  <FileText className="h-3.5 w-3.5" />
                  .DOCX
                </button>

                <button
                  type="button"
                  disabled={stats.done === 0}
                  onClick={() => exportAsExcel(items)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-40"
                  title="Xuất tổng hợp và tự động tách bảng biểu ra file Excel (.xlsx)"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  .XLSX
                </button>

                <button
                  type="button"
                  disabled={stats.done === 0}
                  onClick={() => exportAsTxt(items)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                >
                  <Download className="h-3.5 w-3.5 text-indigo-600" />
                  .TXT
                </button>

                <button
                  type="button"
                  disabled={stats.done === 0}
                  onClick={() => exportAsMarkdown(items)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                >
                  <FileText className="h-3.5 w-3.5 text-indigo-600" />
                  .MD
                </button>

                <button
                  type="button"
                  disabled={stats.done === 0}
                  onClick={() => void exportAsZip(items)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-40"
                  title="Tải về file ZIP chứa từng file .txt riêng cho mỗi ảnh"
                >
                  <FileArchive className="h-3.5 w-3.5" />
                  .ZIP ({stats.done})
                </button>

                <button
                  type="button"
                  disabled={stats.done === 0}
                  onClick={() => exportAsJson(items)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                >
                  <FileCode2 className="h-3.5 w-3.5 text-indigo-600" />
                  .JSON
                </button>
              </div>
            </div>

            {/* Progress bar */}
            <div className="mt-4">
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-3 font-medium text-slate-600">
                  <span>
                    Tổng: <strong className="text-slate-900">{stats.total}</strong> mục
                  </span>
                  <span className="text-emerald-600">Hoàn thành: {stats.done}</span>
                  {stats.processing > 0 && (
                    <span className="text-indigo-600">Đang chạy: {stats.processing}</span>
                  )}
                  {stats.pending > 0 && (
                    <span className="text-slate-500">Chờ: {stats.pending}</span>
                  )}
                  {stats.error > 0 && <span className="text-rose-600">Lỗi: {stats.error}</span>}
                </div>
                <span className="font-semibold text-indigo-600">{stats.overallProgress}%</span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-indigo-600 transition-all duration-300"
                  style={{ width: `${stats.overallProgress}%` }}
                />
              </div>
            </div>
          </section>
        )}

        {/* Filter & View Switcher */}
        {items.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-1 flex-wrap items-center gap-2.5">
              <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm theo tên ảnh hoặc nội dung..."
                  className="w-full rounded-xl border border-slate-200 bg-white py-2 pr-3 pl-9 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="no-scrollbar flex max-w-full items-center overflow-x-auto rounded-xl border border-slate-200 bg-white p-1 text-xs font-medium">
                {(
                  [
                    { key: 'all', label: `Tất cả (${stats.total})` },
                    { key: 'done', label: `Xong (${stats.done})` },
                    { key: 'pending', label: `Chờ (${stats.pending})` },
                    { key: 'error', label: `Lỗi (${stats.error})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setStatusFilter(tab.key)}
                    className={`shrink-0 rounded-lg px-2.5 py-1.5 whitespace-nowrap transition ${
                      statusFilter === tab.key
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center rounded-xl border border-slate-200 bg-white p-1 text-xs font-medium">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
                  viewMode === 'grid'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                Lưới ảnh
              </button>
              <button
                type="button"
                onClick={() => setViewMode('combined')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
                  viewMode === 'combined'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <ListOrdered className="h-3.5 w-3.5" />
                Văn bản gộp
              </button>
            </div>
          </div>
        )}

        {/* Content Area */}
        {items.length > 0 && viewMode === 'grid' && (
          <>
            {filteredItems.length > 0 ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
                {filteredItems.map(({ item, originalIndex }) => (
                  <ImageCard
                    key={item.id}
                    item={item}
                    index={originalIndex}
                    isBatchRunning={isRunning}
                    canReorder={canReorder}
                    onSelect={handleSelectCard}
                    onRemove={handleRemove}
                    onRetry={handleRerunSingle}
                    onReorder={handleReorder}
                  />
                ))}
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white px-4 py-12 text-center">
                <Search className="mb-2.5 h-8 w-8 text-slate-300" />
                <p className="text-sm font-medium text-slate-700">
                  Không tìm thấy ảnh nào phù hợp với bộ lọc hiện tại
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setStatusFilter('all');
                  }}
                  className="mt-3 rounded-lg bg-indigo-50 px-3.5 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100"
                >
                  Đặt lại bộ lọc
                </button>
              </div>
            )}
          </>
        )}

        {items.length > 0 && viewMode === 'combined' && (
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs sm:p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-800">
                Toàn bộ văn bản đã trích xuất ({stats.done}/{stats.total} mục)
              </h2>
              <div className="flex items-center gap-2">
                {stats.done > 0 && !isRunning && (
                  <button
                    type="button"
                    onClick={() => setFindReplaceOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Replace className="h-3.5 w-3.5 text-indigo-600" />
                    Tìm &amp; thay thế
                  </button>
                )}
                <button
                  type="button"
                  disabled={stats.done === 0}
                  onClick={handleCopyAll}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-40"
                >
                  {copiedAll ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedAll ? 'Đã sao chép' : 'Sao chép tất cả'}
                </button>
              </div>
            </div>
            <textarea
              readOnly
              value={
                getCombinedText(items) ||
                'Chưa có kết quả nào. Hãy nhấn "Bắt đầu chuyển đổi" để trích xuất văn bản.'
              }
              rows={18}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3.5 font-mono text-sm leading-relaxed text-slate-800 focus:outline-none sm:p-4"
            />
          </div>
        )}
      </main>

      {/* Subtle Footer */}
      <footer className="mx-auto max-w-7xl px-4 py-4 text-center text-xs text-slate-400 sm:px-6">
        <p className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
          <span>
            Xử lý OCR cục bộ bằng Tesseract.js hoặc AI Cloud bảo mật • Phiên làm việc tự động lưu
            trên trình duyệt.
          </span>
          <button
            type="button"
            onClick={() => setPrivacyOpen(true)}
            className="font-medium text-indigo-600 underline hover:text-indigo-700"
          >
            Cam kết Quyền riêng tư
          </button>
          <span>•</span>
          <button
            type="button"
            onClick={() => setPricingOpen(true)}
            className="font-medium text-indigo-600 underline hover:text-indigo-700"
          >
            Bảng giá
          </button>
        </p>
        <p className="mt-1 hidden sm:block">
          Phím tắt: <kbd className="rounded bg-slate-200/70 px-1.5 py-0.5 text-[11px] text-slate-600">Ctrl + V</kbd> dán ảnh •{' '}
          <kbd className="rounded bg-slate-200/70 px-1.5 py-0.5 text-[11px] text-slate-600">←</kbd>{' '}
          <kbd className="rounded bg-slate-200/70 px-1.5 py-0.5 text-[11px] text-slate-600">→</kbd> chuyển ảnh khi xem chi tiết •{' '}
          <kbd className="rounded bg-slate-200/70 px-1.5 py-0.5 text-[11px] text-slate-600">Esc</kbd> đóng cửa sổ
        </p>
      </footer>

      {/* Sticky Mobile Bottom Action Bar */}
      {items.length > 0 &&
        !selectedItem &&
        !settingsOpen &&
        !findReplaceOpen &&
        !authOpen &&
        !pricingOpen &&
        !privacyOpen && (
        <div className="fixed inset-x-0 bottom-0 z-20 flex items-center gap-2 border-t border-slate-200 bg-white/95 px-3.5 py-2.5 shadow-lg backdrop-blur-md sm:hidden">
          {!isRunning ? (
            <button
              type="button"
              onClick={handleStartOcr}
              disabled={stats.pending + stats.error === 0}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              <Play className="h-4 w-4 fill-current" />
              {stats.pending + stats.error > 0
                ? `Chuyển đổi (${stats.pending + stats.error})`
                : 'Đã xử lý xong'}
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={handleTogglePause}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-amber-500 px-3 py-2.5 text-sm font-semibold text-white"
              >
                {isPaused ? <Play className="h-4 w-4 fill-current" /> : <Pause className="h-4 w-4" />}
                {isPaused ? 'Tiếp tục' : 'Tạm dừng'}
              </button>
              <button
                type="button"
                onClick={handleCancel}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white"
              >
                <Square className="h-4 w-4 fill-current" />
                Dừng
              </button>
            </>
          )}

          <button
            type="button"
            disabled={stats.done === 0}
            onClick={handleCopyAll}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-semibold text-slate-700 disabled:opacity-40"
          >
            {copiedAll ? (
              <>
                <Check className="h-4 w-4 text-emerald-600" />
                <span className="text-emerald-700">Đã chép</span>
              </>
            ) : (
              <>
                <Copy className="h-4 w-4" />
                Chép hết
              </>
            )}
          </button>
        </div>
      )}

      {/* Modals */}
      <DetailModal
        key={selectedItem?.id ?? 'none'}
        item={selectedItem}
        currentIndex={selectedIndex}
        totalCount={items.length}
        isBatchRunning={isRunning}
        preprocessMode={settings.preprocessMode}
        onClose={() => setSelectedId(null)}
        onPrev={() => {
          if (selectedIndex > 0) setSelectedId(items[selectedIndex - 1].id);
        }}
        onNext={() => {
          if (selectedIndex < items.length - 1) setSelectedId(items[selectedIndex + 1].id);
        }}
        onUpdateText={(id, text) => updateItem(id, { text })}
        onRotate={handleRotate}
        onRerunSingle={handleRerunSingle}
      />

      <SettingsModal
        open={settingsOpen}
        settings={settings}
        isSignedIn={Boolean(user)}
        quota={quota}
        onOpenAuth={() => setAuthOpen(true)}
        onChange={setSettings}
        onClose={() => setSettingsOpen(false)}
      />

      <FindReplaceModal
        open={findReplaceOpen}
        items={items}
        canUndo={canUndoReplace}
        onReplaceAll={handleReplaceAll}
        onUndo={handleUndoReplace}
        onClose={() => setFindReplaceOpen(false)}
      />

      <AuthModal
        open={authOpen}
        user={user}
        quota={quota}
        onSignInGoogle={signInWithGoogle}
        onSignInEmail={signInWithEmail}
        onSignOut={signOut}
        onOpenPricing={() => setPricingOpen(true)}
        onClose={() => setAuthOpen(false)}
      />

      <PricingModal
        open={pricingOpen}
        isSignedIn={Boolean(user)}
        accessToken={accessToken}
        quota={quota}
        onOpenAuth={() => setAuthOpen(true)}
        onPaymentSuccess={refreshQuota}
        onClose={() => setPricingOpen(false)}
      />

      <PrivacyModal open={privacyOpen} onClose={() => setPrivacyOpen(false)} />
    </div>
  );
}

export default App;
