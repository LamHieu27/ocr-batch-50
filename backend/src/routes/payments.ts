import { jsonResponse } from '../middleware/cors';
import {
  PAYMENT_PACKAGES,
  buildVietQrUrl,
  completePaymentOrderAtomic,
  createPaymentOrderInDb,
  extractOrderCodeFromText,
  generateOrderCode,
  getPaymentOrderForUser,
  isValidPackageId,
} from '../services/paymentService';
import type { AuthUser, Env, SePayWebhookPayload } from '../types';

export async function handleCreatePayment(
  request: Request,
  user: AuthUser,
  env: Env,
  cors: Record<string, string>
): Promise<Response> {
  if (!env.SEPAY_BANK_CODE || !env.SEPAY_BANK_ACCOUNT) {
    return jsonResponse(
      { error: 'Hệ thống thanh toán VietQR chưa được cấu hình tài khoản ngân hàng.' },
      503,
      cors
    );
  }

  let body: { packageId?: unknown };
  try {
    body = (await request.json()) as { packageId?: unknown };
  } catch {
    return jsonResponse({ error: 'Dữ liệu yêu cầu không hợp lệ.' }, 400, cors);
  }

  if (!isValidPackageId(body.packageId)) {
    return jsonResponse({ error: 'Gói dịch vụ không hợp lệ.' }, 400, cors);
  }

  const pkg = PAYMENT_PACKAGES[body.packageId];
  const orderCode = generateOrderCode();
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString(); // 15 minutes

  try {
    await createPaymentOrderInDb(env, {
      orderCode,
      userId: user.id,
      packageId: pkg.id,
      amountVnd: pkg.amountVnd,
      expiresAt,
    });
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Không thể tạo đơn thanh toán.' },
      500,
      cors
    );
  }

  const qrUrl = buildVietQrUrl({
    bankCode: env.SEPAY_BANK_CODE,
    bankAccount: env.SEPAY_BANK_ACCOUNT,
    amountVnd: pkg.amountVnd,
    transferContent: orderCode,
  });

  return jsonResponse(
    {
      order: {
        orderCode,
        packageId: pkg.id,
        packageName: pkg.name,
        amountVnd: pkg.amountVnd,
        bankCode: env.SEPAY_BANK_CODE,
        bankAccount: env.SEPAY_BANK_ACCOUNT,
        bankAccountName: env.SEPAY_ACCOUNT_NAME || '',
        transferContent: orderCode,
        qrUrl,
        expiresAt,
      },
    },
    200,
    cors
  );
}

export async function handleGetPaymentStatus(
  orderCode: string,
  user: AuthUser,
  env: Env,
  cors: Record<string, string>
): Promise<Response> {
  const cleanCode = orderCode.trim().toUpperCase();
  const order = await getPaymentOrderForUser(env, cleanCode, user.id);
  if (!order) {
    return jsonResponse({ error: 'Không tìm thấy đơn thanh toán.' }, 404, cors);
  }

  const isExpired =
    order.status === 'pending' && new Date(order.expires_at).getTime() < Date.now();

  return jsonResponse(
    {
      order: {
        orderCode: order.order_code,
        packageId: order.package_id,
        amountVnd: order.amount_vnd,
        status: isExpired ? 'expired' : order.status,
        paidAt: order.paid_at,
        expiresAt: order.expires_at,
      },
    },
    200,
    cors
  );
}

/**
 * SePay Webhook handler (https://docs.sepay.vn/tich-hop-webhooks.html).
 * Authenticates via `Authorization: Apikey <SEPAY_WEBHOOK_API_KEY>`.
 */
export async function handleSePayWebhook(
  request: Request,
  env: Env,
  cors: Record<string, string>
): Promise<Response> {
  if (!env.SEPAY_WEBHOOK_API_KEY) {
    return jsonResponse({ error: 'SEPAY_WEBHOOK_API_KEY chưa được cấu hình.' }, 500, cors);
  }

  const authHeader = (request.headers.get('Authorization') ?? '').trim();
  const expectedHeader = `Apikey ${env.SEPAY_WEBHOOK_API_KEY}`;
  if (authHeader !== expectedHeader) {
    return jsonResponse({ error: 'Unauthorized webhook' }, 401, cors);
  }

  let payload: SePayWebhookPayload;
  try {
    payload = (await request.json()) as SePayWebhookPayload;
  } catch {
    return jsonResponse({ error: 'Invalid JSON' }, 400, cors);
  }

  // Only process incoming money transfers
  if (payload.transferType && payload.transferType !== 'in') {
    return jsonResponse({ success: true, ignored: 'outgoing_transfer' }, 200, cors);
  }

  const amountVnd = Math.round(Number(payload.transferAmount ?? 0));
  const combinedText = `${payload.code ?? ''} ${payload.content ?? ''} ${payload.description ?? ''}`;
  const orderCode = extractOrderCodeFromText(combinedText);

  if (!orderCode || amountVnd <= 0) {
    return jsonResponse({ success: true, ignored: 'no_matching_order_code' }, 200, cors);
  }

  try {
    const result = await completePaymentOrderAtomic(env, {
      orderCode,
      amountVnd,
      providerTxId: payload.referenceCode || (payload.id ? String(payload.id) : undefined),
    });
    return jsonResponse({ success: true, result }, 200, cors);
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Webhook processing failed' },
      500,
      cors
    );
  }
}
