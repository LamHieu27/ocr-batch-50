import { jsonResponse } from '../middleware/cors';
import { fetchUserQuota } from '../services/supabaseService';
import type { AuthUser, Env } from '../types';

export async function handleGetQuota(
  user: AuthUser,
  env: Env,
  cors: Record<string, string>
): Promise<Response> {
  const quota = await fetchUserQuota(user.id, env);
  return jsonResponse({ quota }, 200, cors);
}
