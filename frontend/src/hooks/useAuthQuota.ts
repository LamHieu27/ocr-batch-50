import { useCallback, useEffect, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { fetchQuotaFromBackend } from '../services/apiClient';
import type { QuotaInfo } from '../types/ocr';

const DEFAULT_FREE_QUOTA: QuotaInfo = {
  plan: 'free',
  dailyUsed: 0,
  dailyLimit: 10,
  credits: 0,
};

async function loadQuotaViaApi(token: string): Promise<QuotaInfo> {
  try {
    const quota = await fetchQuotaFromBackend(token);
    if (quota) return quota;
  } catch {
    // Backend unreachable or not configured yet
  }
  return DEFAULT_FREE_QUOTA;
}

export function useAuthQuota() {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [loadingAuth, setLoadingAuth] = useState<boolean>(isSupabaseConfigured);
  const [quota, setQuota] = useState<QuotaInfo | null>(null);

  const refreshQuota = useCallback(async () => {
    const token = session?.access_token;
    if (!token) {
      setQuota(null);
      return;
    }
    const next = await loadQuotaViaApi(token);
    setQuota(next);
  }, [session?.access_token]);

  useEffect(() => {
    if (!supabase) return;

    let mounted = true;
    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!mounted) return;
        setSession(data.session ?? null);
        setUser(data.session?.user ?? null);
      })
      .finally(() => {
        if (mounted) setLoadingAuth(false);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession ?? null);
      setUser(nextSession?.user ?? null);
      if (!nextSession) {
        setQuota(null);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    const token = session?.access_token;
    if (!token) return;

    let active = true;
    loadQuotaViaApi(token).then((next) => {
      if (active) setQuota(next);
    });
    return () => {
      active = false;
    };
  }, [session?.access_token]);

  const signInWithGoogle = useCallback(async () => {
    if (!supabase) {
      throw new Error('Hệ thống đăng nhập chưa được cấu hình (thiếu VITE_SUPABASE_URL).');
    }
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.origin,
      },
    });
    if (error) throw error;
  }, []);

  const signInWithEmail = useCallback(async (email: string) => {
    if (!supabase) {
      throw new Error('Hệ thống đăng nhập chưa được cấu hình (thiếu VITE_SUPABASE_URL).');
    }
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: {
        emailRedirectTo: window.location.origin,
      },
    });
    if (error) throw error;
  }, []);

  const signOut = useCallback(async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    setQuota(null);
  }, []);

  const setQuotaFromApi = useCallback((next: QuotaInfo) => {
    setQuota(next);
  }, []);

  return {
    user,
    accessToken: session?.access_token ?? null,
    loadingAuth,
    quota,
    refreshQuota,
    setQuotaFromApi,
    signInWithGoogle,
    signInWithEmail,
    signOut,
  };
}
