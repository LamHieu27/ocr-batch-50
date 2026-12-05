import JSZip from 'jszip';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import * as XLSX from 'xlsx';
import type { ImageItem } from '../types/ocr';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const TEXT_EXTENSIONS = new Set([
  'txt',
  'md',
  'json',
  'csv',
  'xml',
  'html',
  'htm',
  'log',
]);

const SPREADSHEET_EXTENSIONS = new Set(['xlsx', 'xls']);

const AUDIO_EXTENSIONS = new Set(['mp3', 'wav', 'm4a', 'ogg', 'webm', 'aac', 'flac']);

const MAX_AUDIO_FILE_BYTES = 13_500_000; // ~13.5MB max (~15-25 min voice recording)

function getExtension(filename: string): string {
  const idx = filename.lastIndexOf('.');
  return idx >= 0 ? filename.slice(idx + 1).toLowerCase() : '';
}

function getBaseName(filename: string): string {
  const idx = filename.lastIndexOf('.');
  return idx > 0 ? filename.slice(0, idx) : filename;
}

function makeId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function isAudioFile(file: File): boolean {
  if (file.type.startsWith('audio/')) return true;
  return AUDIO_EXTENSIONS.has(getExtension(file.name));
}

export function isSupportedFile(file: File): boolean {
  if (file.type.startsWith('image/') || isAudioFile(file)) return true;
  const ext = getExtension(file.name);
  return (
    ext === 'pdf' ||
    ext === 'docx' ||
    SPREADSHEET_EXTENSIONS.has(ext) ||
    TEXT_EXTENSIONS.has(ext)
  );
}

/**
 * Extract readable text from a .docx file using JSZip + DOMParser.
 * Preserves paragraphs, line breaks, and table rows/columns.
 */
async function readDocxFile(file: File): Promise<string> {
  const zip = await JSZip.loadAsync(file);
  const docXmlFile = zip.file('word/document.xml');
  if (!docXmlFile) {
    throw new Error('Không tìm thấy nội dung văn bản trong file .docx.');
  }

  const xmlText = await docXmlFile.async('string');
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');
  const body = doc.getElementsByTagName('w:body')[0];
  if (!body) return '';

  const extractParagraph = (p: Element): string => {
    let line = '';
    const walk = (node: Node) => {
      if (node.nodeType !== Node.ELEMENT_NODE) return;
      const el = node as Element;
      const tag = el.tagName;
      if (tag === 'w:t') {
        line += el.textContent ?? '';
      } else if (tag === 'w:tab') {
        line += '\t';
      } else if (tag === 'w:br' || tag === 'w:cr') {
        line += '\n';
      } else {
        for (const child of Array.from(el.childNodes)) {
          walk(child);
        }
      }
    };
    walk(p);
    return line;
  };

  const blocks: string[] = [];
  for (const child of Array.from(body.children)) {
    if (child.tagName === 'w:p') {
      blocks.push(extractParagraph(child));
    } else if (child.tagName === 'w:tbl') {
      const rows = Array.from(child.getElementsByTagName('w:tr'));
      const tableLines: string[] = [];
      for (const row of rows) {
        const cells = Array.from(row.children).filter((c) => c.tagName === 'w:tc');
        const cellTexts = cells.map((cell) => {
          const ps = Array.from(cell.getElementsByTagName('w:p'));
          return ps.map(extractParagraph).join(' ').trim();
        });
        tableLines.push(cellTexts.join('\t'));
      }
      blocks.push(tableLines.join('\n'));
    }
  }

  return blocks.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * Extract readable tab-separated text from .xlsx / .xls workbooks.
 */
async function readSpreadsheetFile(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const parts: string[] = [];

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    const tsv = XLSX.utils
      .sheet_to_csv(sheet, { FS: '\t', blankrows: false })
      .trim();
    if (!tsv) continue;
    if (workbook.SheetNames.length > 1) {
      parts.push(`--- Sheet: ${sheetName} ---\n${tsv}`);
    } else {
      parts.push(tsv);
    }
  }

  return parts.join('\n\n').trim();
}

/**
 * Extract text layer from a PDF page and render it to a PNG File
 * so scanned PDFs can be OCR'd and text PDFs still have a visual preview.
 */
async function readPdfFile(
  file: File,
  maxPages: number,
  onProgress?: (message: string) => void
): Promise<{ items: ImageItem[]; skippedPages: number }> {
  const buffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
  const totalPages = pdf.numPages;
  const pagesToProcess = Math.min(totalPages, maxPages);
  const skippedPages = Math.max(0, totalPages - pagesToProcess);
  const baseName = getBaseName(file.name);
  const items: ImageItem[] = [];

  const isCompactDevice = typeof window !== 'undefined' && window.innerWidth < 640;
  const renderScale = isCompactDevice || pagesToProcess > 15 ? 1.45 : 1.75;

  try {
    for (let pageNum = 1; pageNum <= pagesToProcess; pageNum++) {
      onProgress?.(`Đang đọc PDF "${file.name}" — trang ${pageNum}/${pagesToProcess}...`);
      const start = performance.now();
      const page = await pdf.getPage(pageNum);

      try {
        // 1. Try reading embedded text layer
        const textContent = await page.getTextContent();
        let extracted = '';
        let lastY: number | null = null;
        for (const rawItem of textContent.items) {
          if (!('str' in rawItem)) continue;
          const item = rawItem as { str: string; hasEOL?: boolean; transform?: number[] };
          const y = item.transform ? Math.round(item.transform[5]) : null;
          if (lastY !== null && y !== null && Math.abs(y - lastY) > 4 && !extracted.endsWith('\n')) {
            extracted += '\n';
          }
          extracted += item.str;
          if (item.hasEOL) {
            extracted += '\n';
          } else if (item.str && !item.str.endsWith(' ')) {
            extracted += ' ';
          }
          if (y !== null) lastY = y;
        }
        const cleanExtracted = extracted
          .split('\n')
          .map((l) => l.trimEnd())
          .join('\n')
          .replace(/\n{3,}/g, '\n\n')
          .trim();

        const hasEmbeddedText = cleanExtracted.replace(/\s+/g, '').length >= 15;

        // 2. Render page to JPEG (smaller memory & IndexedDB footprint than PNG)
        const viewport = page.getViewport({ scale: hasEmbeddedText ? 1.2 : renderScale });
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          await page.render({ canvas, canvasContext: ctx, viewport }).promise;
        }

        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.86)
        );
        // Release canvas backing memory immediately (critical on mobile Safari/Chrome)
        canvas.width = 0;
        canvas.height = 0;

        const pageFileName =
          totalPages === 1 ? `${baseName}.jpg` : `${baseName} - Trang ${pageNum}.jpg`;
        const pageFile = blob
          ? new File([blob], pageFileName, { type: 'image/jpeg' })
          : file;
        const previewUrl = blob ? URL.createObjectURL(blob) : '';

        items.push({
          id: makeId(),
          file: pageFile,
          name: totalPages === 1 ? file.name : `${file.name} (Trang ${pageNum}/${totalPages})`,
          size: pageFile.size,
          previewUrl,
          sourceKind: 'pdf-page',
          status: hasEmbeddedText ? 'done' : 'pending',
          progress: hasEmbeddedText ? 100 : 0,
          progressMessage: hasEmbeddedText
            ? 'Đã đọc trực tiếp từ PDF'
            : 'PDF dạng ảnh — nhấn Bắt đầu để OCR',
          text: hasEmbeddedText ? cleanExtracted : '',
          durationMs: hasEmbeddedText ? Math.round(performance.now() - start) : undefined,
        });
      } finally {
        page.cleanup();
      }
    }
  } finally {
    await pdf.destroy().catch(() => undefined);
  }

  return { items, skippedPages };
}

export interface IngestResult {
  items: ImageItem[];
  skippedCount: number;
  unsupportedCount: number;
  directExtractedCount: number;
}

/**
 * Ingest a mixed batch of images and document files (PDF, DOCX, XLSX, CSV, TXT, MD, JSON...).
 */
export async function ingestFiles(
  files: File[],
  availableSlots: number,
  onProgress?: (message: string) => void
): Promise<IngestResult> {
  const items: ImageItem[] = [];
  let remaining = availableSlots;
  let skippedCount = 0;
  let unsupportedCount = 0;
  let directExtractedCount = 0;

  for (const file of files) {
    if (!isSupportedFile(file)) {
      unsupportedCount++;
      continue;
    }

    if (remaining <= 0) {
      skippedCount++;
      continue;
    }

    const ext = getExtension(file.name);

    // 1. Image files -> queue for OCR
    if (file.type.startsWith('image/')) {
      items.push({
        id: makeId(),
        file,
        name: file.name,
        size: file.size,
        previewUrl: URL.createObjectURL(file),
        sourceKind: 'image',
        status: 'pending',
        progress: 0,
        text: '',
      });
      remaining--;
      continue;
    }

    // 1b. Audio recording files -> queue for AI speech-to-text
    if (isAudioFile(file)) {
      const tooLarge = file.size > MAX_AUDIO_FILE_BYTES;
      items.push({
        id: makeId(),
        file,
        name: file.name,
        size: file.size,
        previewUrl: URL.createObjectURL(file),
        sourceKind: 'audio',
        status: tooLarge ? 'error' : 'pending',
        progress: 0,
        progressMessage: tooLarge
          ? 'Lỗi dung lượng'
          : 'File ghi âm — nhấn Bắt đầu để chép lời bằng AI',
        text: '',
        error: tooLarge
          ? 'File ghi âm vượt quá 13.5MB. Hãy nén sang MP3 hoặc cắt nhỏ file trước khi tải lên.'
          : undefined,
      });
      remaining--;
      continue;
    }

    // 2. PDF files -> extract text per page + render preview/OCR image
    if (ext === 'pdf') {
      try {
        const { items: pdfItems, skippedPages } = await readPdfFile(file, remaining, onProgress);
        for (const it of pdfItems) {
          if (it.status === 'done') directExtractedCount++;
        }
        items.push(...pdfItems);
        remaining -= pdfItems.length;
        skippedCount += skippedPages;
      } catch (err) {
        items.push({
          id: makeId(),
          file,
          name: file.name,
          size: file.size,
          previewUrl: '',
          sourceKind: 'pdf-page',
          status: 'error',
          progress: 0,
          text: '',
          error:
            err instanceof Error
              ? `Không thể đọc PDF: ${err.message}`
              : 'Không thể đọc file PDF này.',
        });
        remaining--;
      }
      continue;
    }

    // 3. Word .docx
    if (ext === 'docx') {
      const start = performance.now();
      try {
        const text = await readDocxFile(file);
        directExtractedCount++;
        items.push({
          id: makeId(),
          file,
          name: file.name,
          size: file.size,
          previewUrl: '',
          sourceKind: 'docx',
          status: 'done',
          progress: 100,
          progressMessage: 'Đã đọc từ Word (.docx)',
          text,
          durationMs: Math.round(performance.now() - start),
        });
      } catch (err) {
        items.push({
          id: makeId(),
          file,
          name: file.name,
          size: file.size,
          previewUrl: '',
          sourceKind: 'docx',
          status: 'error',
          progress: 0,
          text: '',
          error: err instanceof Error ? err.message : 'Không thể đọc file Word.',
        });
      }
      remaining--;
      continue;
    }

    // 4. Excel .xlsx / .xls
    if (SPREADSHEET_EXTENSIONS.has(ext)) {
      const start = performance.now();
      try {
        const text = await readSpreadsheetFile(file);
        directExtractedCount++;
        items.push({
          id: makeId(),
          file,
          name: file.name,
          size: file.size,
          previewUrl: '',
          sourceKind: 'spreadsheet',
          status: 'done',
          progress: 100,
          progressMessage: 'Đã đọc từ bảng tính Excel',
          text,
          durationMs: Math.round(performance.now() - start),
        });
      } catch (err) {
        items.push({
          id: makeId(),
          file,
          name: file.name,
          size: file.size,
          previewUrl: '',
          sourceKind: 'spreadsheet',
          status: 'error',
          progress: 0,
          text: '',
          error: err instanceof Error ? err.message : 'Không thể đọc file Excel.',
        });
      }
      remaining--;
      continue;
    }

    // 5. Plain text / CSV / MD / JSON / HTML / XML / LOG
    if (TEXT_EXTENSIONS.has(ext)) {
      const start = performance.now();
      try {
        const text = (await file.text()).trim();
        directExtractedCount++;
        items.push({
          id: makeId(),
          file,
          name: file.name,
          size: file.size,
          previewUrl: '',
          sourceKind: 'text',
          status: 'done',
          progress: 100,
          progressMessage: `Đã đọc từ file .${ext}`,
          text,
          durationMs: Math.round(performance.now() - start),
        });
      } catch (err) {
        items.push({
          id: makeId(),
          file,
          name: file.name,
          size: file.size,
          previewUrl: '',
          sourceKind: 'text',
          status: 'error',
          progress: 0,
          text: '',
          error: err instanceof Error ? err.message : 'Không thể đọc file văn bản.',
        });
      }
      remaining--;
    }
  }

  return { items, skippedCount, unsupportedCount, directExtractedCount };
}

