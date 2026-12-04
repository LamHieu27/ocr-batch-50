import type { ImageItem, ItemSourceKind, OcrStatus } from '../types/ocr';

const DB_NAME = 'ocr_batch_session_v1';
const DB_VERSION = 1;
const META_STORE = 'item_meta';
const FILE_STORE = 'item_files';

interface StoredItemMeta {
  id: string;
  orderIndex: number;
  name: string;
  size: number;
  mimeType: string;
  hasPreview: boolean;
  sourceKind?: ItemSourceKind;
  rotation?: number;
  status: OcrStatus;
  progress: number;
  progressMessage?: string;
  text: string;
  confidence?: number;
  error?: string;
  durationMs?: number;
}

interface StoredItemFile {
  id: string;
  blob: Blob;
}

function isIndexedDbAvailable(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openSessionDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(META_STORE)) {
        db.createObjectStore(META_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(FILE_STORE)) {
        db.createObjectStore(FILE_STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Không thể mở IndexedDB'));
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
}

function reqPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
  });
}

/**
 * Sync current items to IndexedDB.
 * Binary files are stored once per item ID; metadata & text are updated incrementally.
 */
export async function saveSessionItems(items: ImageItem[]): Promise<void> {
  if (!isIndexedDbAvailable()) return;

  let db: IDBDatabase | null = null;
  try {
    db = await openSessionDb();
    const tx = db.transaction([META_STORE, FILE_STORE], 'readwrite');
    const metaStore = tx.objectStore(META_STORE);
    const fileStore = tx.objectStore(FILE_STORE);

    const existingFileKeys = new Set(
      (await reqPromise(fileStore.getAllKeys())).map((k) => String(k))
    );
    const currentIds = new Set(items.map((it) => it.id));

    // Delete files for removed items
    for (const oldId of existingFileKeys) {
      if (!currentIds.has(oldId)) {
        fileStore.delete(oldId);
      }
    }

    // Rewrite lightweight metadata store to preserve exact order
    metaStore.clear();

    items.forEach((item, index) => {
      const persistedStatus: OcrStatus =
        item.status === 'processing' ? 'pending' : item.status;
      const meta: StoredItemMeta = {
        id: item.id,
        orderIndex: index,
        name: item.name,
        size: item.size,
        mimeType: item.file.type || 'application/octet-stream',
        hasPreview: Boolean(item.previewUrl),
        sourceKind: item.sourceKind,
        rotation: item.rotation,
        status: persistedStatus,
        progress: persistedStatus === 'done' ? 100 : 0,
        progressMessage:
          item.status === 'processing' ? undefined : item.progressMessage,
        text: item.text,
        confidence: item.confidence,
        error: item.error,
        durationMs: item.durationMs,
      };
      metaStore.put(meta);

      // Only write binary blob if not already stored
      if (!existingFileKeys.has(item.id)) {
        const fileRecord: StoredItemFile = { id: item.id, blob: item.file };
        fileStore.put(fileRecord);
      }
    });

    await txDone(tx);
  } catch {
    // Gracefully ignore quota / private mode IndexedDB failures
  } finally {
    db?.close();
  }
}

/**
 * Restore saved session items from IndexedDB and recreate object URLs for visual previews.
 */
export async function loadSessionItems(): Promise<ImageItem[]> {
  if (!isIndexedDbAvailable()) return [];

  let db: IDBDatabase | null = null;
  try {
    db = await openSessionDb();
    const tx = db.transaction([META_STORE, FILE_STORE], 'readonly');
    const metaList = (await reqPromise(
      tx.objectStore(META_STORE).getAll()
    )) as StoredItemMeta[];
    const fileList = (await reqPromise(
      tx.objectStore(FILE_STORE).getAll()
    )) as StoredItemFile[];

    const fileMap = new Map<string, Blob>();
    for (const f of fileList) {
      fileMap.set(f.id, f.blob);
    }

    metaList.sort((a, b) => a.orderIndex - b.orderIndex);

    const restored: ImageItem[] = [];
    for (const meta of metaList) {
      const blob = fileMap.get(meta.id);
      if (!blob) continue;

      const file =
        blob instanceof File
          ? blob
          : new File([blob], meta.name, { type: meta.mimeType });
      const previewUrl = meta.hasPreview ? URL.createObjectURL(file) : '';

      restored.push({
        id: meta.id,
        file,
        name: meta.name,
        size: meta.size,
        previewUrl,
        sourceKind: meta.sourceKind,
        rotation: meta.rotation,
        status: meta.status === 'processing' ? 'pending' : meta.status,
        progress: meta.status === 'done' ? 100 : 0,
        progressMessage: meta.progressMessage,
        text: meta.text,
        confidence: meta.confidence,
        error: meta.error,
        durationMs: meta.durationMs,
      });
    }

    return restored;
  } catch {
    return [];
  } finally {
    db?.close();
  }
}

/**
 * Clear all saved session data from IndexedDB.
 */
export async function clearSessionItems(): Promise<void> {
  if (!isIndexedDbAvailable()) return;

  let db: IDBDatabase | null = null;
  try {
    db = await openSessionDb();
    const tx = db.transaction([META_STORE, FILE_STORE], 'readwrite');
    tx.objectStore(META_STORE).clear();
    tx.objectStore(FILE_STORE).clear();
    await txDone(tx);
  } catch {
    // Ignore storage errors
  } finally {
    db?.close();
  }
}
