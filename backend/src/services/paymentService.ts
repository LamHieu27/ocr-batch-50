import type { Env, PackageId, PaymentStatus } from '../types';
import { buildSupabaseAdminHeaders } from './supabaseService';

export interface PackageDefinition {
  id: PackageId;
  name: string;
  amountVnd: number;
  description: string;
}

export const PAYMENT_PACKAGES: Record<PackageId, PackageDefinition> = {
  pro_monthly: {
    id: 'pro_monthly',
    name: 'Gói Pro (30 ngày)',
    amountVnd: 79_000,
    description: '200 lượt AI Cloud mỗi ngày trong 30 ngày',
  },
  credits_100: {
    id: 'credits_100',
    name: 'Gói 100 Credit AI',
    amountVnd: 29_000,
    description: '100 lượt AI Cloud dự phòng, không giới hạn thời gian sử dụng',
  },
};

export function isValidPackageId(value: unknown): value is PackageId {
  return value === 'pro_monthly' || value === 'credits_100';
}

const ORDER_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateOrderCode(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let suffix = '';
  for (const b of bytes) {
    suffix += ORDER_ALPHABET[b % ORDER_ALPHABET.length];
  }
  return `OCR${suffix}`;
}

export function extractOrderCodeFromText(text: string): string | null {
  const match = text.toUpperCase().match(/\bOCR[A-Z0-9]{8}\b/);
  return match ? match[0] : null;
}

export function buildVietQrUrl(params: {
  bankCode: string;
  bankAccount: string;
  amountVnd: number;
  transferContent: string;
}): string {
  const qs = new URLSearchParams({
    acc: params.bankAccount,
    bank: params.bankCode,
    amount: String(params.amountVnd),
    des: params.transferContent,
    template: 'compact',
  });
  return `https://qr.sepay.vn/img?${qs.toString()}`;
}

export interface StoredPaymentOrder {
  order_code: string;
  user_id: string;
  package_id: PackageId;
  amount_vnd: number;
  status: PaymentStatus;
  paid_at: string | null;
  expires_at: string;
}

export async function createPaymentOrderInDb(
  env: Env,
  params: {
    orderCode: string;
    userId: string;
    packageId: PackageId;
    amountVnd: number;
    expiresAt: string;
  }
): Promise<void> {
  const baseUrl = env.SUPABASE_URL.replace(/\/$/, '');
  const res = await fetch(`${baseUrl}/rest/v1/payment_orders`, {
    method: 'POST',
    headers: buildSupabaseAdminHeaders(env, {
      'Content-Type': 'application/json',
      Prefer: 'return=minimal',
    }),
    body: JSON.stringify({
      order_code: params.orderCode,
      user_id: params.userId,
      package_id: params.packageId,
      amount_vnd: params.amountVnd,
      status: 'pending',
      expires_at: params.expiresAt,
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Không thể tạo đơn thanh toán (${res.status}): ${errText.slice(0, 120)}`);
  }
}

export async function getPaymentOrderForUser(
  env: Env,
  orderCode: string,
  userId: string
): Promise<StoredPaymentOrder | null> {
  const baseUrl = env.SUPABASE_URL.replace(/\/$/, '');
  const res = await fetch(
    `${baseUrl}/rest/v1/payment_orders?order_code=eq.${encodeURIComponent(orderCode)}&user_id=eq.${encodeURIComponent(userId)}&select=order_code,user_id,package_id,amount_vnd,status,paid_at,expires_at`,
    {
      headers: buildSupabaseAdminHeaders(env),
    }
  );
  if (!res.ok) return null;
  const rows = (await res.json()) as StoredPaymentOrder[];
  return rows[0] ?? null;
}

export async function completePaymentOrderAtomic(
  env: Env,
  params: { orderCode: string; amountVnd: number; providerTxId?: string }
): Promise<{ ok: boolean; alreadyPaid?: boolean; reason?: string }> {
  const baseUrl = env.SUPABASE_URL.replace(/\/$/, '');
  const res = await fetch(`${baseUrl}/rest/v1/rpc/complete_payment_order`, {
    method: 'POST',
    headers: buildSupabaseAdminHeaders(env, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      p_order_code: params.orderCode,
      p_amount_vnd: params.amountVnd,
      p_provider_tx_id: params.providerTxId ?? null,
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Lỗi xác nhận thanh toán (${res.status}): ${errText.slice(0, 120)}`);
  }

  return (await res.json()) as { ok: boolean; alreadyPaid?: boolean; reason?: string };
}
