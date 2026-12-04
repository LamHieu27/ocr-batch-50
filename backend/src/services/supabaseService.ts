import type { DocType, Env, QuotaInfo } from '../types';

export function buildSupabaseAdminHeaders(
  env: Env,
  extra: Record<string, string> = {}
): Record<string, string> {
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  const headers: Record<string, string> = {
    apikey: key,
    ...extra,
  };
  // Legacy service_role keys are JWTs (eyJ...) and use Authorization: Bearer;
  // new sb_secret_... keys authenticate via the apikey header only.
  if (!key.startsWith('sb_secret_')) {
    headers.Authorization = `Bearer ${key}`;
  }
  return headers;
}

export async function fetchUserQuota(userId: string, env: Env): Promise<QuotaInfo> {
  const freeLimit = Math.max(1, Number(env.FREE_DAILY_LIMIT || 10));
  const proLimit = Math.max(1, Number(env.PRO_DAILY_LIMIT || 200));
  const baseUrl = env.SUPABASE_URL.replace(/\/$/, '');

  const res = await fetch(
    `${baseUrl}/rest/v1/profiles?id=eq.${encodeURIComponent(userId)}&select=plan,daily_ai_used,daily_reset_at,credits,pro_expires_at`,
    {
      headers: buildSupabaseAdminHeaders(env),
    }
  );

  if (!res.ok) {
    return { plan: 'free', dailyUsed: 0, dailyLimit: freeLimit, credits: 0 };
  }

  const rows = (await res.json()) as Array<{
    plan?: 'free' | 'pro';
    daily_ai_used?: number;
    daily_reset_at?: string;
    credits?: number;
    pro_expires_at?: string | null;
  }>;
  const row = rows[0];
  if (!row) {
    return { plan: 'free', dailyUsed: 0, dailyLimit: freeLimit, credits: 0 };
  }

  const todayUtc = new Date().toISOString().slice(0, 10);
  const isProExpired =
    row.plan === 'pro' &&
    Boolean(row.pro_expires_at) &&
    new Date(row.pro_expires_at as string).getTime() < Date.now();
  const plan = row.plan === 'pro' && !isProExpired ? 'pro' : 'free';
  const dailyUsed =
    row.daily_reset_at && row.daily_reset_at < todayUtc ? 0 : (row.daily_ai_used ?? 0);
  const dailyLimit = plan === 'pro' ? proLimit : freeLimit;

  return {
    plan,
    dailyUsed,
    dailyLimit,
    credits: row.credits ?? 0,
  };
}

export async function consumeQuotaAtomic(userId: string, env: Env): Promise<QuotaInfo> {
  const freeLimit = Math.max(1, Number(env.FREE_DAILY_LIMIT || 10));
  const proLimit = Math.max(1, Number(env.PRO_DAILY_LIMIT || 200));
  const baseUrl = env.SUPABASE_URL.replace(/\/$/, '');

  const res = await fetch(`${baseUrl}/rest/v1/rpc/consume_ai_quota`, {
    method: 'POST',
    headers: buildSupabaseAdminHeaders(env, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      p_user_id: userId,
      p_free_daily_limit: freeLimit,
      p_pro_daily_limit: proLimit,
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Không thể kiểm tra hạn mức tài khoản (${res.status}): ${errText.slice(0, 120)}`);
  }

  return (await res.json()) as QuotaInfo;
}

export async function logUsageAnonymized(
  env: Env,
  payload: {
    user_id: string;
    doc_type: DocType;
    model: string;
    status: 'ok' | 'error';
    duration_ms: number;
  }
): Promise<void> {
  const baseUrl = env.SUPABASE_URL.replace(/\/$/, '');
  await fetch(`${baseUrl}/rest/v1/ocr_usage_logs`, {
    method: 'POST',
    headers: buildSupabaseAdminHeaders(env, {
      'Content-Type': 'application/json',
      Prefer: 'return=minimal',
    }),
    body: JSON.stringify(payload),
  }).catch(() => undefined);
}
