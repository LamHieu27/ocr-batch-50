import type { DocType, Env } from '../types';

export const GEMINI_PROMPTS: Record<DocType, string> = {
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
    '- Ghi đúng chính tả, dấu thanh tiếng Việt, dấu câu (chấm, phẩy, chấm hỏi) và ngắt đoạn tự nhiên theo ý.',
    '- Nếu có nhiều người nói, hãy xuống dòng và tách rõ từng lượt nói (ví dụ: "Người nói 1:", "Người nói 2:").',
    '- Bỏ qua tiếng ồn nền hoặc tiếng ngập ngừng vô nghĩa (à, ừm) nhưng giữ nguyên ý và từ ngữ chính xác.',
    '- Chỉ trả về phần văn bản đã chép lời, không thêm lời mở đầu hay nhận xét.',
  ].join('\n'),
};

export function resolveDocType(raw?: string): DocType {
  if (raw && raw in GEMINI_PROMPTS) {
    return raw as DocType;
  }
  return 'general';
}

const FALLBACK_MODELS = [
  'gemini-flash-latest',
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-3.1-flash-lite',
  'gemini-2.5-flash-lite',
];

export async function recognizeImageWithGemini(
  env: Env,
  params: { base64: string; mimeType: string; docType: DocType }
): Promise<{ ok: boolean; status: number; text: string; model: string; errorDetail?: string }> {
  const primary = (env.GEMINI_MODEL || 'gemini-flash-latest').trim();
  const candidates = [primary, ...FALLBACK_MODELS.filter((m) => m !== primary)];

  const payload = JSON.stringify({
    generationConfig: { temperature: 0.1 },
    contents: [
      {
        parts: [
          { text: GEMINI_PROMPTS[params.docType] },
          {
            inline_data: {
              mime_type: params.mimeType,
              data: params.base64,
            },
          },
        ],
      },
    ],
  });

  let lastStatus = 502;
  let lastModel = primary;
  let lastDetail = '';

  for (const model of candidates) {
    lastModel = model;
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`;

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
    });

    if (res.ok) {
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text =
        data?.candidates?.[0]?.content?.parts
          ?.map((p) => p.text ?? '')
          .join('')
          .trim() ?? '';

      return { ok: true, status: 200, text, model };
    }

    lastStatus = res.status;
    const rawErr = await res.text().catch(() => '');
    try {
      const parsed = JSON.parse(rawErr) as { error?: { message?: string } };
      lastDetail = parsed?.error?.message ?? rawErr.slice(0, 140);
    } catch {
      lastDetail = rawErr.slice(0, 140);
    }

    // Only fall back to another model if this model ID returned 404 (not found / retired)
    if (res.status !== 404) {
      break;
    }
  }

  return { ok: false, status: lastStatus, text: '', model: lastModel, errorDetail: lastDetail };
}
