import { authenticateRequest } from './middleware/auth';
import { getCorsHeaders, jsonResponse } from './middleware/cors';
import { handleOcrRequest } from './routes/ocr';
import {
  handleCreatePayment,
  handleGetPaymentStatus,
  handleSePayWebhook,
} from './routes/payments';
import { handleGetQuota } from './routes/quota';
import type { Env } from './types';

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const cors = getCorsHeaders(request, env);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors });
    }

    const url = new URL(request.url);

    // Public health endpoint
    if (url.pathname === '/api/health' && request.method === 'GET') {
      return jsonResponse({ ok: true, service: 'ocr-batch-backend' }, 200, cors);
    }

    if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY || !env.SUPABASE_SERVICE_ROLE_KEY) {
      return jsonResponse(
        { error: 'Backend chưa cấu hình đầy đủ biến môi trường Supabase.' },
        500,
        cors
      );
    }

    // SePay VietQR Webhook (authenticated by SEPAY_WEBHOOK_API_KEY header)
    if (url.pathname === '/api/webhooks/sepay' && request.method === 'POST') {
      return handleSePayWebhook(request, env, cors);
    }

    // Authenticated user API routes
    const auth = await authenticateRequest(request, env);
    if (!auth.user) {
      return jsonResponse(
        { error: auth.errorMessage ?? 'Unauthorized' },
        auth.errorStatus ?? 401,
        cors
      );
    }

    if (url.pathname === '/api/quota' && request.method === 'GET') {
      return handleGetQuota(auth.user, env, cors);
    }

    if (url.pathname === '/api/ocr' && request.method === 'POST') {
      return handleOcrRequest(request, auth.user, env, ctx, cors);
    }

    if (url.pathname === '/api/payments/create' && request.method === 'POST') {
      return handleCreatePayment(request, auth.user, env, cors);
    }

    if (url.pathname.startsWith('/api/payments/') && request.method === 'GET') {
      const orderCode = decodeURIComponent(url.pathname.slice('/api/payments/'.length));
      if (orderCode) {
        return handleGetPaymentStatus(orderCode, auth.user, env, cors);
      }
    }

    return jsonResponse({ error: 'Not Found' }, 404, cors);
  },
};
