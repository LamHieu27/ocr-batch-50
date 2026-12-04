import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MAX_PER_UPLOAD, type ImageItem, type OcrSettings } from '../types/ocr';
import { ingestFiles } from '../utils/fileReader';
import { runBatchOcr, type CloudAuthContext } from '../utils/ocrEngine';
import {
  clearSessionItems,
  loadSessionItems,
  saveSessionItems,
} from '../utils/sessionStorage';
import { buildSearchRegex } from '../utils/textSearch';

export type NoticeType = 'info' | 'warn' | 'error';

interface UseOcrSessionOptions {
  settings: OcrSettings;
  showNotice: (type: NoticeType, text: string) => void;
  cloudAuth?: CloudAuthContext;
}

export function useOcrSession({ settings, showNotice, cloudAuth }: UseOcrSessionOptions) {
  const [items, setItems] = useState<ImageItem[]>([]);
  const [isRunning, setIsRunning] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [importMessage, setImportMessage] = useState('');
  const [isPaused, setIsPaused] = useState(false);
  const [isSessionRestored, setIsSessionRestored] = useState(false);
  const [undoSnapshot, setUndoSnapshot] = useState<Map<string, string> | null>(null);

  const cancelRef = useRef(false);
  const pausedRef = useRef(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const itemsRef = useRef<ImageItem[]>(items);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  // Restore saved session from IndexedDB on initial mount
  useEffect(() => {
    let active = true;
    loadSessionItems()
      .then((restored) => {
        if (!active) {
          restored.forEach((it) => {
            if (it.previewUrl) URL.revokeObjectURL(it.previewUrl);
          });
          return;
        }
        if (restored.length > 0) {
          setItems(restored);
          showNotice(
            'info',
            `Đã khôi phục ${restored.length} mục từ phiên làm việc trước.`
          );
        }
      })
      .finally(() => {
        if (active) setIsSessionRestored(true);
      });

    return () => {
      active = false;
    };
  }, [showNotice]);

  // Debounced auto-save to IndexedDB whenever items settle (skip mid-OCR progress ticks)
  useEffect(() => {
    if (!isSessionRestored || isRunning) return;
    const timer = setTimeout(() => {
      void saveSessionItems(itemsRef.current);
    }, 600);
    return () => clearTimeout(timer);
  }, [items, isRunning, isSessionRestored]);

  // Warn user before leaving while OCR is running
  useEffect(() => {
    if (!isRunning) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isRunning]);

  // Cleanup object URLs on unmount
  useEffect(() => {
    return () => {
      itemsRef.current.forEach((it) => {
        if (it.previewUrl) URL.revokeObjectURL(it.previewUrl);
      });
    };
  }, []);

  const addFiles = useCallback(
    async (files: File[]) => {
      if (files.length === 0) return;

      setIsImporting(true);
      setImportMessage('Đang đọc và chuẩn bị file...');
      try {
        const result = await ingestFiles(files, MAX_PER_UPLOAD, (msg) => {
          setImportMessage(msg);
        });

        if (result.items.length > 0) {
          setItems((prev) => [...prev, ...result.items]);
        }

        const notes: string[] = [];
        if (result.directExtractedCount > 0) {
          notes.push(`Đã đọc trực tiếp nội dung từ ${result.directExtractedCount} file/trang.`);
        }
        if (result.skippedCount > 0) {
          notes.push(
            `Mỗi lần tải nhận tối đa ${MAX_PER_UPLOAD} mục (bỏ qua ${result.skippedCount} mục thừa — bạn có thể tải thêm ở lượt tiếp theo).`
          );
        }
        if (result.unsupportedCount > 0) {
          notes.push(`Bỏ qua ${result.unsupportedCount} file chưa hỗ trợ.`);
        }

        if (notes.length > 0) {
          const type: NoticeType =
            result.skippedCount > 0 || result.unsupportedCount > 0 ? 'warn' : 'info';
          showNotice(type, notes.join(' '));
        }
      } catch (err) {
        showNotice(
          'error',
          err instanceof Error ? err.message : 'Không thể đọc file đã chọn.'
        );
      } finally {
        setIsImporting(false);
        setImportMessage('');
      }
    },
    [showNotice]
  );

  const updateItem = useCallback((id: string, patch: Partial<ImageItem>) => {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  }, []);

  const executeOcrOnItems = useCallback(
    async (targetItems: ImageItem[]) => {
      if (targetItems.length === 0) return;

      const controller = new AbortController();
      abortControllerRef.current = controller;
      cancelRef.current = false;
      pausedRef.current = false;
      setIsPaused(false);
      setIsRunning(true);

      try {
        await runBatchOcr(targetItems, settings, {
          onItemUpdate: updateItem,
          shouldCancel: () => cancelRef.current,
          isPaused: () => pausedRef.current,
          signal: controller.signal,
          cloudAuth,
        });
      } catch (err) {
        showNotice('error', err instanceof Error ? err.message : 'Có lỗi xảy ra khi chạy OCR.');
      } finally {
        abortControllerRef.current = null;
        setIsRunning(false);
        setIsPaused(false);
        pausedRef.current = false;
      }
    },
    [cloudAuth, settings, showNotice, updateItem]
  );

  const handleStartOcr = useCallback(async () => {
    const targetItems = itemsRef.current.filter(
      (it) => Boolean(it.previewUrl) && (it.status === 'pending' || it.status === 'error')
    );
    await executeOcrOnItems(targetItems);
  }, [executeOcrOnItems]);

  const handleTogglePause = useCallback(() => {
    setIsPaused((prev) => {
      const next = !prev;
      pausedRef.current = next;
      return next;
    });
  }, []);

  const handleCancel = useCallback(() => {
    cancelRef.current = true;
    pausedRef.current = false;
    setIsPaused(false);
    abortControllerRef.current?.abort();
    setItems((prev) =>
      prev.map((it) =>
        it.status === 'processing'
          ? { ...it, status: 'pending', progress: 0, progressMessage: undefined }
          : it
      )
    );
  }, []);

  const handleRemove = useCallback((id: string) => {
    setItems((prev) => {
      const target = prev.find((it) => it.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((it) => it.id !== id);
    });
  }, []);

  const handleClearAll = useCallback((): boolean => {
    const current = itemsRef.current;
    const hasCompleted = current.some((it) => it.status === 'done');
    if (
      hasCompleted &&
      !window.confirm(`Bạn có chắc muốn xóa toàn bộ ${current.length} mục và kết quả đã trích xuất?`)
    ) {
      return false;
    }
    current.forEach((it) => {
      if (it.previewUrl) URL.revokeObjectURL(it.previewUrl);
    });
    setItems([]);
    setUndoSnapshot(null);
    void clearSessionItems();
    return true;
  }, []);

  const handleRotate = useCallback((id: string) => {
    setItems((prev) =>
      prev.map((it) =>
        it.id === id ? { ...it, rotation: ((it.rotation ?? 0) + 90) % 360 } : it
      )
    );
  }, []);

  const handleReorder = useCallback((fromId: string, toId: string) => {
    setItems((prev) => {
      const fromIndex = prev.findIndex((it) => it.id === fromId);
      const toIndex = prev.findIndex((it) => it.id === toId);
      if (fromIndex < 0 || toIndex < 0 || fromIndex === toIndex) return prev;
      const next = [...prev];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return next;
    });
  }, []);

  const handleRerunSingle = useCallback(
    async (id: string) => {
      const target = itemsRef.current.find((it) => it.id === id);
      if (!target || !target.previewUrl || isRunning) return;

      const resetItem: ImageItem = {
        ...target,
        status: 'pending',
        progress: 0,
        error: undefined,
      };
      updateItem(id, { status: 'pending', progress: 0, error: undefined });
      await executeOcrOnItems([resetItem]);
    },
    [executeOcrOnItems, isRunning, updateItem]
  );

  const handleRetryAllErrors = useCallback(async () => {
    if (isRunning) return;
    const errorItems = itemsRef.current.filter(
      (it) => Boolean(it.previewUrl) && it.status === 'error'
    );
    if (errorItems.length === 0) return;

    const resetItems: ImageItem[] = errorItems.map((it) => ({
      ...it,
      status: 'pending',
      progress: 0,
      error: undefined,
    }));

    setItems((prev) =>
      prev.map((it) =>
        it.status === 'error'
          ? { ...it, status: 'pending', progress: 0, error: undefined }
          : it
      )
    );

    await executeOcrOnItems(resetItems);
  }, [executeOcrOnItems, isRunning]);

  const handleReplaceAll = useCallback(
    (
      findText: string,
      replaceText: string,
      options: { matchCase: boolean; useRegex: boolean }
    ): number => {
      const regex = buildSearchRegex(findText, options);
      if (!regex) return 0;

      let totalReplaced = 0;
      const snapshot = new Map<string, string>();
      const nextItems = itemsRef.current.map((it) => {
        if (it.status !== 'done' || !it.text) return it;
        const matches = it.text.match(regex);
        if (!matches || matches.length === 0) return it;
        snapshot.set(it.id, it.text);
        totalReplaced += matches.length;
        return { ...it, text: it.text.replace(regex, replaceText) };
      });

      if (totalReplaced > 0) {
        setItems(nextItems);
        setUndoSnapshot(snapshot);
      }
      return totalReplaced;
    },
    []
  );

  const handleUndoReplace = useCallback(() => {
    if (!undoSnapshot) return;
    setItems((prev) =>
      prev.map((it) =>
        undoSnapshot.has(it.id) ? { ...it, text: undoSnapshot.get(it.id) ?? it.text } : it
      )
    );
    setUndoSnapshot(null);
    showNotice('info', 'Đã hoàn tác lần thay thế hàng loạt vừa rồi.');
  }, [showNotice, undoSnapshot]);

  const stats = useMemo(() => {
    const total = items.length;
    const done = items.filter((i) => i.status === 'done').length;
    const processing = items.filter((i) => i.status === 'processing').length;
    const error = items.filter((i) => i.status === 'error').length;
    const pending = items.filter((i) => i.status === 'pending').length;
    const overallProgress =
      total === 0
        ? 0
        : Math.round(
            items.reduce((acc, it) => acc + (it.status === 'done' ? 100 : it.progress), 0) / total
          );
    return { total, done, processing, error, pending, overallProgress };
  }, [items]);

  return {
    items,
    stats,
    isRunning,
    isImporting,
    importMessage,
    isPaused,
    canUndoReplace: undoSnapshot !== null,
    addFiles,
    updateItem,
    handleStartOcr,
    handleTogglePause,
    handleCancel,
    handleRemove,
    handleClearAll,
    handleRotate,
    handleReorder,
    handleRerunSingle,
    handleRetryAllErrors,
    handleReplaceAll,
    handleUndoReplace,
  };
}
