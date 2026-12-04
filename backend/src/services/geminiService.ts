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
};

export function resolveDocType(raw?: string): DocType {
  if (raw && raw in GEMINI_PROMPTS) {
    return raw as DocType;
  }
  return 'general';
}

export async function recognizeImageWithGemini(
  env: Env,
  params: { base64: string; mimeType: string; docType: DocType }
): Promise<{ ok: boolean; status: number; text: string; model: string }> {
  const model = env.GEMINI_MODEL || 'gemini-2.5-flash';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`;

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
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
    }),
  });

  if (!res.ok) {
    return { ok: false, status: res.status, text: '', model };
  }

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
