import JSZip from 'jszip';
import * as XLSX from 'xlsx';
import type { ImageItem } from '../types/ocr';

/**
 * Copy text to clipboard with fallback for non-HTTPS (e.g. mobile LAN testing).
 */
export async function copyToClipboard(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to legacy textarea fallback
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function getBaseName(filename: string): string {
  const lastDot = filename.lastIndexOf('.');
  return lastDot > 0 ? filename.slice(0, lastDot) : filename;
}

export function getCombinedText(items: ImageItem[]): string {
  const completed = items.filter((item) => item.status === 'done');
  return completed
    .map((item, idx) => {
      const header = `===== [${idx + 1}/${completed.length}] ${item.name} =====`;
      return `${header}\n${item.text.trim()}`;
    })
    .join('\n\n');
}

export function exportSingleAsTxt(item: ImageItem) {
  const base = getBaseName(item.name);
  const blob = new Blob([item.text], { type: 'text/plain;charset=utf-8' });
  triggerDownload(blob, `${base}.txt`);
}

export function exportAsTxt(items: ImageItem[]) {
  const content = getCombinedText(items);
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  triggerDownload(blob, `ocr-ket-qua-${new Date().toISOString().slice(0, 10)}.txt`);
}

export function exportAsMarkdown(items: ImageItem[]) {
  const completed = items.filter((item) => item.status === 'done');
  const content = completed
    .map((item, idx) => `## ${idx + 1}. ${item.name}\n\n${item.text.trim()}`)
    .join('\n\n---\n\n');
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  triggerDownload(blob, `ocr-ket-qua-${new Date().toISOString().slice(0, 10)}.md`);
}

export function exportAsJson(items: ImageItem[]) {
  const completed = items.filter((item) => item.status === 'done');
  const payload = completed.map((item, idx) => ({
    index: idx + 1,
    filename: item.name,
    sizeBytes: item.size,
    confidence: item.confidence ?? null,
    durationMs: item.durationMs ?? null,
    text: item.text,
  }));
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  triggerDownload(blob, `ocr-ket-qua-${new Date().toISOString().slice(0, 10)}.json`);
}

export async function exportAsZip(items: ImageItem[]) {
  const completed = items.filter((item) => item.status === 'done');
  const zip = new JSZip();
  const usedNames = new Map<string, number>();

  completed.forEach((item) => {
    const base = getBaseName(item.name);
    const count = usedNames.get(base) ?? 0;
    usedNames.set(base, count + 1);
    const fileName = count === 0 ? `${base}.txt` : `${base}_${count}.txt`;
    zip.file(fileName, item.text);
  });

  // Also include a combined summary file inside the zip
  zip.file('_TONG_HOP.txt', getCombinedText(items));

  const blob = await zip.generateAsync({ type: 'blob' });
  triggerDownload(
    blob,
    `ocr-ket-qua-${completed.length}-muc-${new Date().toISOString().slice(0, 10)}.zip`
  );
}

/**
 * Parse Markdown tables (`| a | b |`) or tab-separated tables from OCR text.
 */
function extractTableRows(text: string): string[][] {
  const lines = text.split(/\r?\n/);
  const rows: string[][] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    // Markdown table row
    if (line.includes('|')) {
      // Skip separator row like | --- | :---: |
      if (/^\|?[\s:-]+(\|[\s:-]+)+\|?$/.test(line)) continue;
      const trimmed = line.replace(/^\|/, '').replace(/\|$/, '');
      const cells = trimmed.split('|').map((c) => c.trim());
      if (cells.length >= 2) {
        rows.push(cells);
        continue;
      }
    }

    // Tab-separated row
    if (line.includes('\t')) {
      const cells = line.split('\t').map((c) => c.trim());
      if (cells.length >= 2) {
        rows.push(cells);
      }
    }
  }

  return rows.length >= 2 ? rows : [];
}

/**
 * Export completed OCR results to an Excel (.xlsx) workbook.
 * Sheet 1: Summary of all items.
 * Sheet 2 (optional): Structured tables auto-detected from Markdown / TSV output.
 */
export function exportAsExcel(items: ImageItem[]) {
  const completed = items.filter((item) => item.status === 'done');
  if (completed.length === 0) return;

  const wb = XLSX.utils.book_new();

  const summaryData = completed.map((item, idx) => ({
    STT: idx + 1,
    'Tên file': item.name,
    'Độ tin cậy (%)': item.confidence ?? '',
    'Thời gian (ms)': item.durationMs ?? '',
    'Nội dung': item.text.trim(),
  }));

  const summarySheet = XLSX.utils.json_to_sheet(summaryData);
  summarySheet['!cols'] = [
    { wch: 6 },
    { wch: 30 },
    { wch: 15 },
    { wch: 15 },
    { wch: 90 },
  ];
  XLSX.utils.book_append_sheet(wb, summarySheet, 'Tổng hợp');

  const extractedRows: string[][] = [];
  completed.forEach((item, idx) => {
    const tableRows = extractTableRows(item.text);
    if (tableRows.length > 0) {
      if (extractedRows.length > 0) extractedRows.push([]);
      extractedRows.push([`[${idx + 1}] ${item.name}`]);
      extractedRows.push(...tableRows);
    }
  });

  if (extractedRows.length > 0) {
    const tableSheet = XLSX.utils.aoa_to_sheet(extractedRows);
    XLSX.utils.book_append_sheet(wb, tableSheet, 'Bảng trích xuất');
  }

  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerDownload(blob, `ocr-ket-qua-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

function escapeXml(str: string): string {
  // Strip invalid XML 1.0 control characters before escaping
  // eslint-disable-next-line no-control-regex
  const cleaned = str.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
  return cleaned
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function buildDocxParagraph(text: string, isHeading = false): string {
  const escaped = escapeXml(text);
  if (isHeading) {
    return (
      '<w:p>' +
      '<w:pPr><w:spacing w:before="200" w:after="120"/></w:pPr>' +
      '<w:r><w:rPr><w:b/><w:color w:val="1E293B"/><w:sz w:val="26"/></w:rPr>' +
      `<w:t xml:space="preserve">${escaped}</w:t></w:r>` +
      '</w:p>'
    );
  }
  return (
    '<w:p>' +
    '<w:pPr><w:spacing w:after="80" w:line="276" w:lineRule="auto"/></w:pPr>' +
    '<w:r><w:rPr><w:sz w:val="22"/></w:rPr>' +
    `<w:t xml:space="preserve">${escaped}</w:t></w:r>` +
    '</w:p>'
  );
}

/**
 * Export completed OCR results to a valid Word (.docx) document using JSZip.
 */
export async function exportAsDocx(items: ImageItem[]) {
  const completed = items.filter((item) => item.status === 'done');
  if (completed.length === 0) return;

  const bodyParts: string[] = [];
  completed.forEach((item, idx) => {
    bodyParts.push(buildDocxParagraph(`${idx + 1}. ${item.name}`, true));
    const lines = item.text.replace(/\r\n/g, '\n').split('\n');
    for (const line of lines) {
      bodyParts.push(buildDocxParagraph(line, false));
    }
    if (idx < completed.length - 1) {
      bodyParts.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>');
    }
  });

  const documentXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    '<w:body>' +
    bodyParts.join('') +
    '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134"/></w:sectPr>' +
    '</w:body></w:document>';

  const contentTypesXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
    '</Types>';

  const relsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
    '</Relationships>';

  const zip = new JSZip();
  zip.file('[Content_Types].xml', contentTypesXml);
  zip.file('_rels/.rels', relsXml);
  zip.file('word/document.xml', documentXml);

  const blob = await zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
  triggerDownload(blob, `ocr-ket-qua-${new Date().toISOString().slice(0, 10)}.docx`);
}
