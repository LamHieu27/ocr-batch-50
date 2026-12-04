import type { AuthUser, Env } from '../types';

function extractBearerToken(request: Request): string | null {
  const auth = request.headers.get('Authorization') ?? '';
  if (!auth.toLowerCase().startsWith('bearer ')) return null;
  return auth.slice(7).trim() || null;
}

export async function authenticateRequest(
  request: Request,
  env: Env
): Promise<{ user: AuthUser | null; errorStatus?: number; errorMessage?: string }> {
  const token = extractBearerToken(request);
  if (!token) {
    return {
      user: null,
      errorStatus: 401,
      errorMessage: 'Vui lòng đăng nhập để sử dụng chế độ AI Cloud miễn phí.',
    };
  }

  const res = await fetch(`${env.SUPABASE_URL.replace(/\/$/, '')}/auth/v1/user`, {
    method: 'GET',
    headers: {
      apikey: env.SUPABASE_ANON_KEY,
      Authorization: `Bearer ${token}`,
    },
  });

  if (!res.ok) {
    return {
      user: null,
      errorStatus: 401,
      errorMessage: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn. Vui lòng đăng nhập lại.',
    };
  }

  const data = (await res.json()) as { id?: string; email?: string };
  if (!data?.id) {
    return {
      user: null,
      errorStatus: 401,
      errorMessage: 'Không xác định được tài khoản người dùng.',
    };
  }

  return { user: { id: data.id, email: data.email } };
}
