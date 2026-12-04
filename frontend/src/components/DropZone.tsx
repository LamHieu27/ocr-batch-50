import React, { useRef, useState } from 'react';
import { Camera, FileUp, Loader2, UploadCloud } from 'lucide-react';
import { ACCEPTED_FILE_TYPES, MAX_PER_UPLOAD } from '../types/ocr';

interface DropZoneProps {
  currentCount: number;
  disabled?: boolean;
  isImporting?: boolean;
  importMessage?: string;
  onFilesSelected: (files: File[]) => void;
}

export const DropZone: React.FC<DropZoneProps> = ({
  currentCount,
  disabled = false,
  isImporting = false,
  importMessage,
  onFilesSelected,
}) => {
  const [isDragging, setIsDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const isBlocked = disabled || isImporting;

  const handleFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    onFilesSelected(Array.from(fileList));
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (isBlocked) return;
    handleFiles(e.dataTransfer.files);
  };

  if (currentCount > 0) {
    return (
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!isBlocked) setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`flex flex-col gap-3 rounded-xl border-2 border-dashed px-4 py-3 transition-colors sm:flex-row sm:items-center sm:justify-between ${
          isDragging
            ? 'border-indigo-500 bg-indigo-50/70'
            : 'border-slate-300 bg-white hover:border-indigo-400'
        } ${isBlocked ? 'opacity-60' : ''}`}
      >
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
            {isImporting ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <FileUp className="h-5 w-5" />
            )}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-medium text-slate-800">
              {isImporting
                ? importMessage || 'Đang đọc và tách nội dung file...'
                : `Thêm ảnh hoặc file tài liệu (tối đa ${MAX_PER_UPLOAD} mục/lần tải)`}
            </p>
            <p className="text-xs text-slate-500">
              <span className="hidden sm:inline">Kéo thả, chọn file hoặc Ctrl+V • </span>
              Không giới hạn tổng số lượng • Ảnh, PDF, Word, Excel, TXT, CSV, MD, JSON
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <input
            ref={inputRef}
            type="file"
            multiple
            accept={ACCEPTED_FILE_TYPES}
            className="hidden"
            disabled={isBlocked}
            onChange={(e) => {
              handleFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            disabled={isBlocked}
            onChange={(e) => {
              handleFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            disabled={isBlocked}
            onClick={() => cameraInputRef.current?.click()}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-sm font-medium text-indigo-700 transition hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-50 sm:hidden"
          >
            <Camera className="h-4 w-4" />
            Chụp ảnh
          </button>
          <button
            type="button"
            disabled={isBlocked}
            onClick={() => inputRef.current?.click()}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-300 sm:flex-none"
          >
            <FileUp className="h-4 w-4" />
            Thêm file (đang có {currentCount})
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled && !isImporting) setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={handleDrop}
      onClick={() => !disabled && !isImporting && inputRef.current?.click()}
      className={`group flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-4 py-10 text-center transition-all sm:px-6 sm:py-14 ${
        isDragging
          ? 'scale-[1.01] border-indigo-500 bg-indigo-50/80 shadow-md'
          : 'border-slate-300 bg-white hover:border-indigo-400 hover:bg-slate-50/60'
      }`}
    >
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={ACCEPTED_FILE_TYPES}
        className="hidden"
        disabled={disabled || isImporting}
        onChange={(e) => {
          handleFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        disabled={disabled || isImporting}
        onChange={(e) => {
          handleFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <div className="mb-3.5 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 transition-transform group-hover:scale-105 sm:mb-4 sm:h-16 sm:w-16">
        {isImporting ? (
          <Loader2 className="h-7 w-7 animate-spin sm:h-8 sm:w-8" />
        ) : (
          <UploadCloud className="h-7 w-7 sm:h-8 sm:w-8" />
        )}
      </div>
      <h2 className="text-base font-semibold text-slate-900 sm:text-lg">
        {isImporting
          ? importMessage || 'Đang đọc nội dung từ file...'
          : `Tải lên không giới hạn ảnh & file (tối đa ${MAX_PER_UPLOAD} mục/lần)`}
      </h2>
      <p className="mt-1.5 max-w-lg text-xs text-slate-500 sm:text-sm">
        <span className="hidden sm:inline">
          Kéo &amp; thả hàng loạt ảnh, PDF, Word, Excel, TXT vào đây, nhấn để chọn từ máy tính, hoặc
          nhấn{' '}
          <kbd className="rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-xs font-semibold text-slate-700">
            Ctrl + V
          </kbd>{' '}
          để dán ảnh.
        </span>
        <span className="sm:hidden">
          Chọn ảnh, file PDF/Word/Excel/TXT từ thiết bị hoặc chụp ảnh tài liệu trực tiếp bằng
          camera.
        </span>
      </p>
      <div className="mt-5 flex w-full max-w-xs flex-col gap-2.5 sm:w-auto sm:max-w-none sm:flex-row">
        <button
          type="button"
          disabled={disabled || isImporting}
          onClick={(e) => {
            e.stopPropagation();
            inputRef.current?.click();
          }}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-60"
        >
          <FileUp className="h-4 w-4" />
          Chọn ảnh / file tài liệu
        </button>
        <button
          type="button"
          disabled={disabled || isImporting}
          onClick={(e) => {
            e.stopPropagation();
            cameraInputRef.current?.click();
          }}
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-5 py-2.5 text-sm font-medium text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-60 sm:hidden"
        >
          <Camera className="h-4 w-4" />
          Chụp ảnh bằng Camera
        </button>
      </div>
      <p className="mt-3 text-xs text-slate-400">
        Hỗ trợ PNG, JPG, WEBP • PDF (tự đọc chữ &amp; OCR trang scan) • Word (.docx) • Excel (.xlsx) • TXT, CSV, MD, JSON
      </p>
    </div>
  );
};
