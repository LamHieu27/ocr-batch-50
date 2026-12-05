import React, { useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  FileAudio,
  FileCode2,
  FileSpreadsheet,
  FileText,
  GripVertical,
  Loader2,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import type { ImageItem } from '../types/ocr';
import { copyToClipboard } from '../utils/exportUtils';
import { formatFileSize } from '../utils/imagePreprocess';

interface ImageCardProps {
  item: ImageItem;
  index: number;
  isBatchRunning: boolean;
  canReorder?: boolean;
  onSelect: (item: ImageItem) => void;
  onRemove: (id: string) => void;
  onRetry: (id: string) => void;
  onReorder?: (fromId: string, toId: string) => void;
}

export const ImageCard: React.FC<ImageCardProps> = React.memo(
  ({
    item,
    index,
    isBatchRunning,
    canReorder = false,
    onSelect,
    onRemove,
    onRetry,
    onReorder,
  }) => {
    const [copied, setCopied] = useState(false);
    const [isDragOver, setIsDragOver] = useState(false);

    const handleCopy = async (e: React.MouseEvent) => {
      e.stopPropagation();
      if (!item.text) return;
      const ok = await copyToClipboard(item.text);
      if (ok) {
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }
    };

  const statusBadge = () => {
    switch (item.status) {
      case 'pending':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
            <Clock className="h-3 w-3" />
            Chờ xử lý
          </span>
        );
      case 'processing':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700">
            <Loader2 className="h-3 w-3 animate-spin" />
            {item.progress}%
          </span>
        );
      case 'done': {
        const isLowConf = item.confidence !== undefined && item.confidence < 65;
        return (
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${
              isLowConf
                ? 'bg-amber-50 text-amber-700'
                : 'bg-emerald-50 text-emerald-700'
            }`}
          >
            <CheckCircle2 className="h-3 w-3" />
            Xong
            {item.confidence !== undefined && ` (${item.confidence}%)`}
          </span>
        );
      }
      case 'error':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-xs font-medium text-rose-700">
            <AlertCircle className="h-3 w-3" />
            Lỗi
          </span>
        );
    }
  };

  return (
    <div
      draggable={canReorder && !isBatchRunning}
      onDragStart={(e) => {
        if (!canReorder || isBatchRunning) return;
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', item.id);
      }}
      onDragOver={(e) => {
        if (!canReorder || isBatchRunning) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        if (!isDragOver) setIsDragOver(true);
      }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={(e) => {
        if (!canReorder || isBatchRunning) return;
        e.preventDefault();
        setIsDragOver(false);
        const fromId = e.dataTransfer.getData('text/plain');
        if (fromId && fromId !== item.id) {
          onReorder?.(fromId, item.id);
        }
      }}
      onDragEnd={() => setIsDragOver(false)}
      onClick={() => onSelect(item)}
      className={`group flex cursor-pointer flex-col overflow-hidden rounded-xl border bg-white shadow-xs transition-all hover:shadow-md ${
        isDragOver
          ? 'border-indigo-500 ring-2 ring-indigo-300'
          : item.status === 'processing'
          ? 'border-indigo-300 ring-2 ring-indigo-100'
          : item.status === 'error'
          ? 'border-rose-200'
          : 'border-slate-200 hover:border-indigo-300'
      }`}
    >
      {/* Thumbnail or Document Preview */}
      <div className="relative h-36 w-full overflow-hidden bg-slate-100">
        {item.previewUrl && item.sourceKind !== 'audio' ? (
          <img
            src={item.previewUrl}
            alt={item.name}
            loading="lazy"
            style={
              item.rotation
                ? { transform: `rotate(${item.rotation}deg)` }
                : undefined
            }
            className={`h-full w-full transition-transform duration-200 ${
              item.rotation === 90 || item.rotation === 270
                ? 'object-contain'
                : 'object-cover group-hover:scale-105'
            }`}
          />
        ) : (
          <div
            className={`flex h-full w-full flex-col items-center justify-center gap-1.5 ${
              item.sourceKind === 'audio'
                ? 'bg-violet-50 text-violet-600'
                : item.sourceKind === 'docx'
                ? 'bg-blue-50 text-blue-600'
                : item.sourceKind === 'spreadsheet'
                ? 'bg-emerald-50 text-emerald-600'
                : 'bg-slate-100 text-slate-600'
            }`}
          >
            {item.sourceKind === 'audio' ? (
              <FileAudio className="h-9 w-9" />
            ) : item.sourceKind === 'spreadsheet' ? (
              <FileSpreadsheet className="h-9 w-9" />
            ) : item.sourceKind === 'text' ? (
              <FileCode2 className="h-9 w-9" />
            ) : (
              <FileText className="h-9 w-9" />
            )}
            <span className="rounded-md bg-white/80 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide">
              {item.sourceKind === 'audio'
                ? 'Ghi âm (Audio)'
                : item.sourceKind === 'docx'
                ? 'Word (.docx)'
                : item.sourceKind === 'spreadsheet'
                ? 'Excel'
                : item.sourceKind === 'pdf-page'
                ? 'PDF'
                : 'Văn bản'}
            </span>
          </div>
        )}
        <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-md bg-slate-900/75 px-2 py-0.5 text-xs font-semibold text-white backdrop-blur-xs">
          {canReorder && !isBatchRunning && (
            <GripVertical className="h-3 w-3 cursor-grab opacity-75" />
          )}
          #{index + 1}
          {item.sourceKind === 'pdf-page' ? ' • PDF' : ''}
          {item.sourceKind === 'audio' ? ' • Audio' : ''}
          {item.rotation ? ` • ${item.rotation}°` : ''}
        </span>

        {!isBatchRunning && (
          <button
            type="button"
            title="Xóa ảnh"
            onClick={(e) => {
              e.stopPropagation();
              onRemove(item.id);
            }}
            className="absolute top-2 right-2 rounded-lg bg-white/90 p-2 text-slate-600 opacity-100 shadow-xs transition sm:p-1.5 sm:opacity-0 sm:group-hover:opacity-100 hover:bg-rose-50 hover:text-rose-600"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        )}

        {item.status === 'processing' && (
          <div className="absolute inset-x-0 bottom-0 h-1.5 bg-slate-200/80">
            <div
              className="h-full bg-indigo-600 transition-all duration-200"
              style={{ width: `${item.progress}%` }}
            />
          </div>
        )}
      </div>

      {/* Info & Preview */}
      <div className="flex flex-1 flex-col p-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-slate-800" title={item.name}>
              {item.name}
            </p>
            <p className="text-xs text-slate-400">{formatFileSize(item.size)}</p>
          </div>
          {statusBadge()}
        </div>

        <div className="mt-2.5 flex-1">
          {item.status === 'done' ? (
            <p className="line-clamp-3 rounded-lg bg-slate-50 p-2 text-xs leading-relaxed text-slate-700">
              {item.text || <span className="italic text-slate-400">(Không phát hiện văn bản)</span>}
            </p>
          ) : item.status === 'error' ? (
            <p className="line-clamp-2 rounded-lg bg-rose-50 p-2 text-xs text-rose-600">
              {item.error}
            </p>
          ) : item.status === 'processing' ? (
            <p className="text-xs text-indigo-600">{item.progressMessage || 'Đang xử lý...'}</p>
          ) : (
            <p className="text-xs text-slate-400">Nhấn "Bắt đầu chuyển đổi" để nhận diện</p>
          )}
        </div>

        {/* Footer actions */}
        <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2">
          <span className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 group-hover:underline">
            <Eye className="h-3.5 w-3.5" />
            Xem &amp; sửa
          </span>

          <div className="flex items-center gap-1">
            {item.status === 'error' && !isBatchRunning && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onRetry(item.id);
                }}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-amber-700 hover:bg-amber-50"
              >
                <RotateCcw className="h-3 w-3" />
                Thử lại
              </button>
            )}
            {item.status === 'done' && item.text && (
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100"
              >
                {copied ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-600" />
                    <span className="text-emerald-600">Đã chép</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    Chép
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
});

ImageCard.displayName = 'ImageCard';
