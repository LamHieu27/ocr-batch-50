import { createWorker, PSM, type Worker } from 'tesseract.js';
import type {
  GeminiDocType,
  ImageItem,
  OcrSettings,
  PageSegMode,
  QuotaInfo,
} from '../types/ocr';
import { ApiError, callCloudOcrApi } from '../services/apiClient';
import { prepareImageForGemini, preprocessImageForOcr } from './imagePreprocess';

export interface CloudAuthContext {
  apiBaseUrl: string;
  accessToken: string | null;
  onQuotaUpdate?: (quota: QuotaInfo) => void;
}

export interface OcrCallbacks {
  onItemUpdate: (id: string, patch: Partial<ImageItem>) => void;
  shouldCancel: () => boolean;
  isPaused: () => boolean;
  signal?: AbortSignal;
  cloudAuth?: CloudAuthContext;
}

const GEMINI_PROMPTS: Record<GeminiDocType, string> = {
  general:
    'Hãy trích xuất toàn bộ văn bản có trong hình ảnh này một cách chính xác tuyệt đối, giữ nguyên định dạng xuống dòng, dấu câu và dấu thanh tiếng Việt. Chỉ trả về phần văn bản trích xuất được, không thêm lời giải thích.',
  handwriting: [
    'Bạn là chuyên gia đọc chữ viết tay (tiếng Việt và tiếng Anh).',
    'Hãy đọc kỹ hình ảnh và chép lại chính xác toàn bộ nội dung chữ viết tay:',
    '- Dựa vào ngữ cảnh câu và dấu thanh tiếng Việt để suy luận đúng các chữ viết ngoáy, viết liền hoặc viết tắt.',
    '- Bỏ qua các đường gạch xóa và không nhầm lẫn dòng kẻ giấy với chữ.',
    '- Giữ nguyên bố cục xuống dòng, gạch đầu dòng, đánh số thứ tự.',
    '- Chỉ trả về văn bản đã trích xuất, không thêm lời giải thích hay nhận xét.',
  ].join('\n'),
  table: [
    'Hãy trích xuất toàn bộ nội dung văn bản, hóa đơn hoặc bảng biểu trong hình ảnh này một cách chính xác.',
    '- Nếu có bảng biểu, hãy trình bày bằng bảng Markdown hoặc căn cột rõ ràng để giữ đúng hàng và cột.',
    '- Giữ chính xác các con số, ngày tháng, đơn vị tiền tệ và mã số.',
    '- Chỉ trả về kết quả trích xuất, không thêm lời giải thích.',
  ].join('\n'),
  code: [
    'Hãy trích xuất chính xác toàn bộ đoạn mã nguồn (code), lệnh terminal hoặc văn bản kỹ thuật trong ảnh.',
    '- Giữ nguyên thụt lề (indentation), ký tự đặc biệt, ngoặc và phân biệt rõ chữ hoa/thường, số 0/chữ O, số 1/chữ l.',
    '- Chỉ trả về nội dung đã trích xuất, không thêm lời giải thích.',
  ].join('\n'),
  audio: [
    'Bạn là chuyên gia chép lời (Speech-to-Text) tiếng Việt và tiếng Anh.',
    'Hãy nghe kỹ toàn bộ file ghi âm này và chuyển đổi chính xác thành văn bản:',
    '- Ghi đúng chính tả, dấu thanh tiếng Việt, dấu câu và ngắt đoạn tự nhiên theo ý.',
    '- Nếu có nhiều người nói, hãy xuống dòng và tách rõ từng lượt nói (ví dụ: "Người nói 1:", "Người nói 2:").',
    '- Bỏ qua tiếng ồn nền hoặc tiếng ngập ngừng vô nghĩa nhưng giữ nguyên ý và từ ngữ chính xác.',
    '- Chỉ trả về phần văn bản đã chép lời, không thêm lời mở đầu hay nhận xét.',
  ].join('\n'),
};

function resolveAudioMimeType(file: File): string {
  if (file.type && file.type.startsWith('audio/')) {
    return file.type === 'audio/x-m4a' ? 'audio/mp4' : file.type;
  }
  const ext = file.name.slice(file.name.lastIndexOf('.') + 1).toLowerCase();
  switch (ext) {
    case 'mp3':
      return 'audio/mpeg';
    case 'wav':
      return 'audio/wav';
    case 'm4a':
      return 'audio/mp4';
    case 'ogg':
      return 'audio/ogg';
    case 'webm':
      return 'audio/webm';
    case 'aac':
      return 'audio/aac';
    case 'flac':
      return 'audio/flac';
    default:
      return 'audio/mpeg';
  }
}

async function prepareAudioForGemini(file: File): Promise<{ base64: string; mimeType: string }> {
  const mimeType = resolveAudioMimeType(file);
  const base64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Không thể đọc dữ liệu file ghi âm.'));
    reader.readAsDataURL(file);
  });
  return { base64, mimeType };
}

function resolvePsm(psmMode: PageSegMode, handwritingMode: boolean): PSM {
  if (handwritingMode && psmMode === 'auto') {
    return PSM.SINGLE_BLOCK;
  }
  switch (psmMode) {
    case 'single_block':
      return PSM.SINGLE_BLOCK;
    case 'single_column':
      return PSM.SINGLE_COLUMN;
    case 'sparse_text':
      return PSM.SPARSE_TEXT;
    case 'auto':
    default:
      return PSM.AUTO;
  }
}

function translateTesseractStatus(status: string): string {
  switch (status) {
    case 'loading tesseract core':
      return 'Đang tải nhân OCR...';
    case 'initializing tesseract':
      return 'Đang khởi tạo Tesseract...';
    case 'loading language traineddata':
      return 'Đang tải bộ dữ liệu ngôn ngữ...';
    case 'initializing api':
      return 'Đang chuẩn bị bộ nhận diện...';
    default:
      return status;
  }
}

function parseGeminiError(status: number, rawBody: string): string {
  let detail = '';
  try {
    const parsed = JSON.parse(rawBody);
    detail = parsed?.error?.message ?? '';
  } catch {
    detail = rawBody.slice(0, 140);
  }

  if (status === 400 || status === 401 || status === 403) {
    if (detail.toLowerCase().includes('api key')) {
      return 'Gemini API Key không hợp lệ hoặc đã hết hạn. Vui lòng kiểm tra lại trong Cài đặt.';
    }
  }
  if (status === 429) {
    return 'Vượt giới hạn tốc độ Gemini API (429). Hãy giảm số luồng xử lý xuống 1-2 hoặc thử lại sau vài giây.';
  }
  if (status === 503) {
    return 'Máy chủ Gemini AI đang quá tải (503). Vui lòng thử lại.';
  }
  return `Gemini API lỗi (${status}): ${detail || 'Không rõ nguyên nhân'}`;
}

export function postProcessOcrText(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) =>
      line.replace(/[ \t]+$/g, '').replace(/([A-Za-zÀ-ỹ0-9])\s+([,.;:!?])(?=\s|$)/g, '$1$2')
    )
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

async function sleepCancelable(ms: number, shouldCancel: () => boolean): Promise<boolean> {
  const step = 150;
  let elapsed = 0;
  while (elapsed < ms) {
    if (shouldCancel()) return false;
    await new Promise((r) => setTimeout(r, Math.min(step, ms - elapsed)));
    elapsed += step;
  }
  return !shouldCancel();
}

async function waitWhilePaused(
  isPaused: () => boolean,
  shouldCancel: () => boolean
): Promise<boolean> {
  while (isPaused()) {
    if (shouldCancel()) return false;
    await new Promise((r) => setTimeout(r, 200));
  }
  return !shouldCancel();
}

async function recognizeWithGemini(
  file: File,
  rotation: number,
  apiKey: string,
  model: string,
  docType: GeminiDocType,
  isAudio = false,
  signal?: AbortSignal,
  shouldCancel?: () => boolean,
  onRetryStatus?: (msg: string) => void
): Promise<{ text: string; confidence?: number }> {
  const { base64, mimeType } = isAudio
    ? await prepareAudioForGemini(file)
    : await prepareImageForGemini(file, rotation);
  const effectiveDocType: GeminiDocType = isAudio ? 'audio' : docType;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const payload = JSON.stringify({
    generationConfig: {
      temperature: 0.1,
    },
    contents: [
      {
        parts: [
          {
            text: GEMINI_PROMPTS[effectiveDocType] ?? GEMINI_PROMPTS.general,
          },
          {
            inline_data: {
              mime_type: mimeType,
              data: base64,
            },
          },
        ],
      },
    ],
  });

  const maxRetries = 2;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
      signal,
    });

    if (response.ok) {
      const data = await response.json();
      const text =
        data?.candidates?.[0]?.content?.parts
          ?.map((p: { text?: string }) => p.text ?? '')
          .join('')
          .trim() ?? '';
      return { text };
    }

    const errText = await response.text();
    const isRetryable = response.status === 429 || response.status === 503;

    if (isRetryable && attempt < maxRetries) {
      const waitMs = 1500 * (attempt + 1);
      onRetryStatus?.(`Giới hạn tốc độ (${response.status}), tự thử lại sau ${(waitMs / 1000).toFixed(1)}s...`);
      const canContinue = await sleepCancelable(waitMs, shouldCancel ?? (() => false));
      if (!canContinue) {
        throw new DOMException('Aborted', 'AbortError');
      }
      continue;
    }

    throw new Error(parseGeminiError(response.status, errText));
  }

  throw new Error('Không nhận được phản hồi từ Gemini AI.');
}

async function recognizeWithCloudAi(
  file: File,
  rotation: number,
  apiBaseUrl: string,
  accessToken: string,
  docType: GeminiDocType,
  isAudio = false,
  signal?: AbortSignal,
  shouldCancel?: () => boolean,
  onRetryStatus?: (msg: string) => void
): Promise<{ text: string; quota?: QuotaInfo }> {
  const { base64, mimeType } = isAudio
    ? await prepareAudioForGemini(file)
    : await prepareImageForGemini(file, rotation);
  const effectiveDocType: GeminiDocType = isAudio ? 'audio' : docType;

  const maxRetries = 2;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await callCloudOcrApi({
        baseUrl: apiBaseUrl,
        accessToken,
        base64,
        mimeType,
        docType: effectiveDocType,
        signal,
      });
    } catch (err) {
      const status = err instanceof ApiError ? err.status : 0;
      const isRetryable = status === 429 || status === 503;

      if (isRetryable && attempt < maxRetries) {
        const waitMs = 1500 * (attempt + 1);
        onRetryStatus?.(
          `Hệ thống AI đang bận (${status}), tự thử lại sau ${(waitMs / 1000).toFixed(1)}s...`
        );
        const canContinue = await sleepCancelable(waitMs, shouldCancel ?? (() => false));
        if (!canContinue) {
          throw new DOMException('Aborted', 'AbortError');
        }
        continue;
      }
      throw err;
    }
  }

  throw new Error('Không nhận được phản hồi từ AI Cloud.');
}

export async function runBatchOcr(
  items: ImageItem[],
  settings: OcrSettings,
  callbacks: OcrCallbacks
): Promise<void> {
  const pendingItems = items.filter((item) => item.status === 'pending' || item.status === 'error');
  if (pendingItems.length === 0) return;

  const queue = [...pendingItems];
  const workerCount = Math.min(Math.max(1, settings.concurrency), queue.length);

  if (settings.engine === 'cloud_ai') {
    const apiBaseUrl = callbacks.cloudAuth?.apiBaseUrl?.trim() ?? '';
    const accessToken = callbacks.cloudAuth?.accessToken ?? null;

    if (!apiBaseUrl) {
      throw new Error(
        'Chế độ AI Cloud chưa được kết nối máy chủ (thiếu VITE_API_BASE_URL). Bạn có thể dùng Tesseract miễn phí hoặc nhập Gemini API Key riêng.'
      );
    }
    if (!accessToken) {
      throw new Error(
        'Vui lòng đăng nhập tài khoản để sử dụng chế độ AI Cloud (miễn phí 10 lượt/ngày).'
      );
    }

    const effectiveDocType: GeminiDocType =
      settings.handwritingMode && settings.geminiDocType === 'general'
        ? 'handwriting'
        : settings.geminiDocType;

    const runCloudWorker = async () => {
      while (queue.length > 0) {
        const canContinue = await waitWhilePaused(callbacks.isPaused, callbacks.shouldCancel);
        if (!canContinue) break;

        const item = queue.shift();
        if (!item) break;

        const isAudio = item.sourceKind === 'audio';
        const start = performance.now();
        callbacks.onItemUpdate(item.id, {
          status: 'processing',
          progress: 25,
          progressMessage: isAudio
            ? 'AI Cloud đang nghe & chép lời ghi âm...'
            : effectiveDocType === 'handwriting'
            ? 'AI Cloud đang đọc chữ viết tay...'
            : 'Đang gửi tới AI Cloud...',
          error: undefined,
        });

        try {
          const { text, quota } = await recognizeWithCloudAi(
            item.file,
            item.rotation ?? 0,
            apiBaseUrl,
            accessToken,
            effectiveDocType,
            isAudio,
            callbacks.signal,
            callbacks.shouldCancel,
            (msg) => {
              if (!callbacks.shouldCancel()) {
                callbacks.onItemUpdate(item.id, { progressMessage: msg });
              }
            }
          );

          if (quota) {
            callbacks.cloudAuth?.onQuotaUpdate?.(quota);
          }

          if (callbacks.shouldCancel()) break;

          callbacks.onItemUpdate(item.id, {
            status: 'done',
            progress: 100,
            progressMessage: 'Hoàn thành',
            text: settings.cleanText ? postProcessOcrText(text) : text,
            durationMs: Math.round(performance.now() - start),
          });
        } catch (err) {
          if (callbacks.shouldCancel() || (err instanceof DOMException && err.name === 'AbortError')) {
            break;
          }
          callbacks.onItemUpdate(item.id, {
            status: 'error',
            progress: 0,
            progressMessage: 'Lỗi',
            error: err instanceof Error ? err.message : 'Lỗi không xác định',
          });
        }
      }
    };

    await Promise.all(Array.from({ length: workerCount }, () => runCloudWorker()));
    return;
  }

  if (settings.engine === 'gemini') {
    if (!settings.geminiApiKey.trim()) {
      throw new Error('Vui lòng nhập Gemini API Key trong phần Cài đặt trước khi chạy chế độ AI.');
    }

    const effectiveDocType: GeminiDocType =
      settings.handwritingMode && settings.geminiDocType === 'general'
        ? 'handwriting'
        : settings.geminiDocType;

    const runGeminiWorker = async () => {
      while (queue.length > 0) {
        const canContinue = await waitWhilePaused(callbacks.isPaused, callbacks.shouldCancel);
        if (!canContinue) break;

        const item = queue.shift();
        if (!item) break;

        const isAudio = item.sourceKind === 'audio';
        const start = performance.now();
        callbacks.onItemUpdate(item.id, {
          status: 'processing',
          progress: 25,
          progressMessage: isAudio
            ? 'Gemini AI đang nghe & chép lời ghi âm...'
            : effectiveDocType === 'handwriting'
            ? 'Gemini AI đang đọc chữ viết tay...'
            : 'Đang gửi tới Gemini AI...',
          error: undefined,
        });

        try {
          const { text } = await recognizeWithGemini(
            item.file,
            item.rotation ?? 0,
            settings.geminiApiKey.trim(),
            settings.geminiModel || 'gemini-flash-latest',
            effectiveDocType,
            isAudio,
            callbacks.signal,
            callbacks.shouldCancel,
            (msg) => {
              if (!callbacks.shouldCancel()) {
                callbacks.onItemUpdate(item.id, { progressMessage: msg });
              }
            }
          );

          if (callbacks.shouldCancel()) break;

          callbacks.onItemUpdate(item.id, {
            status: 'done',
            progress: 100,
            progressMessage: 'Hoàn thành',
            text: settings.cleanText ? postProcessOcrText(text) : text,
            durationMs: Math.round(performance.now() - start),
          });
        } catch (err) {
          if (callbacks.shouldCancel() || (err instanceof DOMException && err.name === 'AbortError')) {
            break;
          }
          callbacks.onItemUpdate(item.id, {
            status: 'error',
            progress: 0,
            progressMessage: 'Lỗi',
            error: err instanceof Error ? err.message : 'Lỗi không xác định',
          });
        }
      }
    };

    await Promise.all(Array.from({ length: workerCount }, () => runGeminiWorker()));
    return;
  }

  // Handle any audio items in a Tesseract batch by auto-routing them to AI Cloud or Gemini BYOK
  const audioItems = queue.filter((item) => item.sourceKind === 'audio');
  const visualQueue = queue.filter((item) => item.sourceKind !== 'audio');

  if (audioItems.length > 0) {
    const canUseCloud = Boolean(callbacks.cloudAuth?.apiBaseUrl && callbacks.cloudAuth?.accessToken);
    const canUseByok = Boolean(settings.geminiApiKey.trim());

    if (canUseCloud) {
      await runBatchOcr(audioItems, { ...settings, engine: 'cloud_ai' }, callbacks);
    } else if (canUseByok) {
      await runBatchOcr(audioItems, { ...settings, engine: 'gemini' }, callbacks);
    } else {
      for (const a of audioItems) {
        callbacks.onItemUpdate(a.id, {
          status: 'error',
          progress: 0,
          progressMessage: 'Cần AI Cloud',
          error:
            'Chuyển file ghi âm thành văn bản cần AI Cloud (đăng nhập miễn phí 10 lượt/ngày) hoặc nhập Gemini API Key trong Cài đặt.',
        });
      }
    }
  }

  if (visualQueue.length === 0) return;

  // Tesseract.js worker pool
  const workers: Worker[] = [];
  const tesseractWorkerCount = Math.min(Math.max(1, settings.concurrency), visualQueue.length);
  const activeItemIds: (string | null)[] = Array(tesseractWorkerCount).fill(null);

  try {
    for (let i = 0; i < tesseractWorkerCount; i++) {
      if (callbacks.shouldCancel()) break;
      const workerIndex = i;
      const worker = await createWorker(settings.language, 1, {
        logger: (m) => {
          if (callbacks.shouldCancel()) return;
          const currentId = activeItemIds[workerIndex];
          if (!currentId) return;
          if (m.status === 'recognizing text') {
            const pct = Math.max(15, Math.min(99, Math.round((m.progress ?? 0) * 100)));
            callbacks.onItemUpdate(currentId, {
              progress: pct,
              progressMessage: `Đang nhận diện (${pct}%)`,
            });
          } else if (m.status) {
            callbacks.onItemUpdate(currentId, {
              progressMessage: translateTesseractStatus(m.status),
            });
          }
        },
      });

      if (callbacks.shouldCancel()) {
        await worker.terminate().catch(() => undefined);
        break;
      }

      await worker.setParameters({
        tessedit_pageseg_mode: resolvePsm(settings.psmMode, settings.handwritingMode),
        preserve_interword_spaces: '1',
        user_defined_dpi: '300',
      });

      workers.push(worker);
    }

    const effectivePreprocess =
      settings.handwritingMode &&
      (settings.preprocessMode === 'off' || settings.preprocessMode === 'auto')
        ? 'handwriting'
        : settings.preprocessMode;

    const runTesseractWorker = async (worker: Worker, workerIndex: number) => {
      while (visualQueue.length > 0) {
        const canContinue = await waitWhilePaused(callbacks.isPaused, callbacks.shouldCancel);
        if (!canContinue) break;

        const item = visualQueue.shift();
        if (!item) break;

        activeItemIds[workerIndex] = item.id;
        const start = performance.now();

        callbacks.onItemUpdate(item.id, {
          status: 'processing',
          progress: 5,
          progressMessage:
            effectivePreprocess === 'handwriting'
              ? 'Đang lọc nền & tách nét viết tay...'
              : effectivePreprocess === 'document' || effectivePreprocess === 'auto'
              ? 'Đang tối ưu độ nét & tương phản...'
              : 'Đang chuẩn bị...',
          error: undefined,
        });

        try {
          const inputBlob = await preprocessImageForOcr(
            item.file,
            effectivePreprocess,
            item.rotation ?? 0
          );
          if (callbacks.shouldCancel()) break;

          const result = await worker.recognize(inputBlob);
          if (callbacks.shouldCancel()) break;

          const rawText = result.data.text.trim();
          const text = settings.cleanText ? postProcessOcrText(rawText) : rawText;
          const confidence = Math.round(result.data.confidence);

          callbacks.onItemUpdate(item.id, {
            status: 'done',
            progress: 100,
            progressMessage: 'Hoàn thành',
            text,
            confidence,
            durationMs: Math.round(performance.now() - start),
          });
        } catch (err) {
          if (callbacks.shouldCancel()) break;
          callbacks.onItemUpdate(item.id, {
            status: 'error',
            progress: 0,
            progressMessage: 'Lỗi',
            error: err instanceof Error ? err.message : 'Không thể nhận diện văn bản',
          });
        } finally {
          activeItemIds[workerIndex] = null;
        }
      }
    };

    await Promise.all(workers.map((w, idx) => runTesseractWorker(w, idx)));
  } finally {
    await Promise.all(workers.map((w) => w.terminate().catch(() => undefined)));
  }
}
