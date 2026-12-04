import React, { useMemo, useState } from 'react';
import { Replace, RotateCcw, Search, X } from 'lucide-react';
import type { ImageItem } from '../types/ocr';
import { buildSearchRegex } from '../utils/textSearch';

interface FindReplaceModalProps {
  open: boolean;
  items: ImageItem[];
  canUndo: boolean;
  onReplaceAll: (findText: string, replaceText: string, options: { matchCase: boolean; useRegex: boolean }) => number;
  onUndo: () => void;
  onClose: () => void;
}

export const FindReplaceModal: React.FC<FindReplaceModalProps> = ({
  open,
  items,
  canUndo,
  onReplaceAll,
  onUndo,
  onClose,
}) => {
  const [findText, setFindText] = useState('');
  const [replaceText, setReplaceText] = useState('');
  const [matchCase, setMatchCase] = useState(false);
  const [useRegex, setUseRegex] = useState(false);
  const [lastReplaced, setLastReplaced] = useState<number | null>(null);

  const preview = useMemo(() => {
    if (!findText) {
      return { totalMatches: 0, affectedItems: 0, regexError: null as string | null };
    }
    try {
      const regex = buildSearchRegex(findText, { matchCase, useRegex });
      if (!regex) return { totalMatches: 0, affectedItems: 0, regexError: null as string | null };

      let totalMatches = 0;
      let affectedItems = 0;

      for (const item of items) {
        if (item.status !== 'done' || !item.text) continue;
        const matches = item.text.match(regex);
        if (matches && matches.length > 0) {
          totalMatches += matches.length;
          affectedItems += 1;
        }
      }
      return { totalMatches, affectedItems, regexError: null as string | null };
    } catch (err) {
      return {
        totalMatches: 0,
        affectedItems: 0,
        regexError: err instanceof Error ? err.message : 'Biểu thức Regex không hợp lệ.',
      };
    }
  }, [findText, items, matchCase, useRegex]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!findText || preview.regexError || preview.totalMatches === 0) return;
    const count = onReplaceAll(findText, replaceText, { matchCase, useRegex });
    setLastReplaced(count);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex w-full max-w-md flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2">
            <Replace className="h-5 w-5 text-indigo-600" />
            <h3 className="text-base font-semibold text-slate-900">
              Tìm &amp; Thay thế hàng loạt
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              Nội dung cần tìm
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                autoFocus
                value={findText}
                onChange={(e) => {
                  setFindText(e.target.value);
                  setLastReplaced(null);
                }}
                placeholder="Nhập từ hoặc cụm từ hay bị OCR nhận nhầm..."
                className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-3 pl-9 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              Thay thế bằng
            </label>
            <input
              type="text"
              value={replaceText}
              onChange={(e) => {
                setReplaceText(e.target.value);
                setLastReplaced(null);
              }}
              placeholder="Để trống nếu muốn xóa nội dung đã tìm"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700">
            <label className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={matchCase}
                onChange={(e) => setMatchCase(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              Phân biệt hoa/thường
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={useRegex}
                onChange={(e) => setUseRegex(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              Dùng Regex
            </label>
          </div>

          {/* Match feedback */}
          <div className="rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs">
            {preview.regexError ? (
              <span className="font-medium text-rose-600">Lỗi Regex: {preview.regexError}</span>
            ) : lastReplaced !== null ? (
              <span className="font-medium text-emerald-700">
                Đã thay thế {lastReplaced} vị trí thành công.
              </span>
            ) : !findText ? (
              <span className="text-slate-500">
                Áp dụng trên tất cả các mục đã trích xuất hoàn thành.
              </span>
            ) : preview.totalMatches > 0 ? (
              <span className="font-medium text-indigo-700">
                Tìm thấy <strong>{preview.totalMatches}</strong> vị trí trong{' '}
                <strong>{preview.affectedItems}</strong> mục.
              </span>
            ) : (
              <span className="text-slate-500">Không tìm thấy kết quả khớp nào.</span>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            {canUndo ? (
              <button
                type="button"
                onClick={() => {
                  onUndo();
                  setLastReplaced(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Hoàn tác
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Đóng
              </button>
              <button
                type="submit"
                disabled={!findText || Boolean(preview.regexError) || preview.totalMatches === 0}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-300"
              >
                <Replace className="h-3.5 w-3.5" />
                Thay thế tất cả
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
