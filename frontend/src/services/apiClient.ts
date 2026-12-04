import { API_BASE_URL } from '../lib/supabase';
import type { GeminiDocType, QuotaInfo } from '../types/ocr';

export class ApiError extends Error {
  status: number;
  quota?: QuotaInfo;

  constructor(message: string, status: number, quota?: QuotaInfo) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.quota = quota;
  }
}

export async function fetchQuotaFromBackend(
  accessToken: string,
  baseUrl = API_BASE_URL
): Promise<QuotaInfo | null> {
  if (!baseUrl) return null;
  const res = await fetch(`${baseUrl.replace(/\/$/, '')}/api/quota`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { quota?: QuotaInfo };
  return data.quota ?? null;
}

export async function callCloudOcrApi(params: {
  baseUrl: string;
  accessToken: string;
  base64: string;
  mimeType: string;
  docType: GeminiDocType;
  signal?: AbortSignal;
}): Promise<{ text: string; quota?: QuotaInfo }> {
  const url = `${params.baseUrl.replace(/\/$/, '')}/api/ocr`;
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${params.accessToken}`,
    },
    body: JSON.stringify({
      base64: params.base64,
      mimeType: params.mimeType,
      docType: params.docType,
    }),
    signal: params.signal,
  });

  const data = (await response.json().catch(() => ({}))) as {
    text?: string;
    quota?: QuotaInfo;
    error?: string;
  };

  if (!response.ok) {
    throw new ApiError(
      data.error || `AI Cloud lỗi (${response.status}). Vui lòng thử lại.`,
      response.status,
      data.quota
    );
  }

  return {
    text: (data.text ?? '').trim(),
    quota: data.quota,
  };
}

export type PackageId = 'pro_monthly' | 'credits_100';

export interface PaymentOrder {
  orderCode: string;
  packageId: PackageId;
  packageName: string;
  amountVnd: number;
  bankCode: string;
  bankAccount: string;
  bankAccountName: string;
  transferContent: string;
  qrUrl: string;
  expiresAt: string;
}

export interface PaymentStatusResult {
  orderCode: string;
  packageId: PackageId;
  amountVnd: number;
  status: 'pending' | 'paid' | 'expired' | 'cancelled';
  paidAt: string | null;
  expiresAt: string;
}

export async function createPaymentOrder(
  accessToken: string,
  packageId: PackageId,
  baseUrl = API_BASE_URL
): Promise<PaymentOrder> {
  if (!baseUrl) {
    throw new ApiError(
      'Chưa kết nối máy chủ thanh toán (thiếu VITE_API_BASE_URL).',
      503
    );
  }
  const res = await fetch(`${baseUrl.replace(/\/$/, '')}/api/payments/create`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ packageId }),
  });

  const data = (await res.json().catch(() => ({}))) as {
    order?: PaymentOrder;
    error?: string;
  };
  if (!res.ok || !data.order) {
    throw new ApiError(data.error || 'Không thể tạo đơn thanh toán VietQR.', res.status);
  }
  return data.order;
}

export async function getPaymentOrderStatus(
  accessToken: string,
  orderCode: string,
  baseUrl = API_BASE_URL
): Promise<PaymentStatusResult | null> {
  if (!baseUrl) return null;
  const res = await fetch(
    `${baseUrl.replace(/\/$/, '')}/api/payments/${encodeURIComponent(orderCode)}`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );
  if (!res.ok) return null;
  const data = (await res.json()) as { order?: PaymentStatusResult };
  return data.order ?? null;
}
