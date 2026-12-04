import { jsonResponse } from '../middleware/cors';
import { recognizeImageWithGemini, resolveDocType } from '../services/geminiService';
import { consumeQuotaAtomic, logUsageAnonymized } from '../services/supabaseService';
import type { AuthUser, Env, OcrRequestBody, QuotaInfo } from '../types';

const MAX_BASE64_LENGTH = 7_500_000; // ~5.5MB image max

export async function handleOcrRequest(
  request: Request,
  user: AuthUser,
  env: Env,
  ctx: ExecutionContext,
  cors: Record<string, string>
): Promise<Response> {
  if (!env.GEMINI_API_KEY) {
    return jsonResponse({ error: 'Máy chủ chưa cấu hình GEMINI_API_KEY.' }, 500, cors);
  }

  let body: OcrRequestBody;
  try {
    body = (await request.json()) as OcrRequestBody;
  } catch {
    return jsonResponse({ error: 'Dữ liệu gửi lên không hợp lệ.' }, 400, cors);
  }

  if (!body.base64 || !body.mimeType) {
    return jsonResponse({ error: 'Thiếu dữ liệu hình ảnh (base64/mimeType).' }, 400, cors);
  }
  if (body.base64.length > MAX_BASE64_LENGTH) {
    return jsonResponse({ error: 'Ảnh vượt quá kích thước tối đa cho phép (~5MB).' }, 413, cors);
  }

  const docType = resolveDocType(body.docType);

  let quota: QuotaInfo;
  try {
    quota = await consumeQuotaAtomic(user.id, env);
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Lỗi kiểm tra hạn mức.' },
      500,
      cors
    );
  }

  if (!quota.allowed) {
    return jsonResponse(
      {
        error: `Bạn đã dùng hết ${quota.dailyLimit} lượt AI miễn phí hôm nay. Hãy nâng cấp gói Pro hoặc chuyển sang chế độ Tesseract (Offline miễn phí không giới hạn).`,
        quota,
      },
      402,
      cors
    );
  }

  const start = Date.now();
  const result = await recognizeImageWithGemini(env, {
    base64: body.base64,
    mimeType: body.mimeType,
    docType,
  });
  const durationMs = Date.now() - start;

  ctx.waitUntil(
    logUsageAnonymized(env, {
      user_id: user.id,
      doc_type: docType,
      model: result.model,
      status: result.ok ? 'ok' : 'error',
      duration_ms: durationMs,
    })
  );

  if (!result.ok) {
    if (result.status === 429) {
      return jsonResponse(
        {
          error: 'Hệ thống AI đang có nhiều lượt truy cập (429). Vui lòng thử lại sau vài giây.',
          quota,
        },
        429,
        cors
      );
    }
    if (result.status === 503) {
      return jsonResponse(
        { error: 'Máy chủ AI đang quá tải (503). Vui lòng thử lại.', quota },
        503,
        cors
      );
    }
    return jsonResponse(
      { error: `Lỗi từ dịch vụ AI (${result.status}). Vui lòng thử lại.`, quota },
      502,
      cors
    );
  }

  return jsonResponse({ text: result.text, quota }, 200, cors);
}
