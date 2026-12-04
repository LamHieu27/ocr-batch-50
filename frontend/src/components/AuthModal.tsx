import React, { useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  LogOut,
  Mail,
  ShieldCheck,
  Sparkles,
  User as UserIcon,
  X,
} from 'lucide-react';
import type { User } from '@supabase/supabase-js';
import { isSupabaseConfigured } from '../lib/supabase';
import type { QuotaInfo } from '../types/ocr';

interface AuthModalProps {
  open: boolean;
  user: User | null;
  quota: QuotaInfo | null;
  onSignInGoogle: () => Promise<void>;
  onSignInEmail: (email: string) => Promise<void>;
  onSignOut: () => Promise<void>;
  onOpenPricing: () => void;
  onClose: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  open,
  user,
  quota,
  onSignInGoogle,
  onSignInEmail,
  onSignOut,
  onOpenPricing,
  onClose,
}) => {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [sentEmail, setSentEmail] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleGoogle = async () => {
    setError(null);
    setSubmitting(true);
    try {
      await onSignInGoogle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể đăng nhập bằng Google.');
      setSubmitting(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setError(null);
    setSubmitting(true);
    try {
      await onSignInEmail(email.trim());
      setSentEmail(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể gửi liên kết đăng nhập.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex w-full max-w-md flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2">
            <UserIcon className="h-5 w-5 text-indigo-600" />
            <h3 className="text-base font-semibold text-slate-900">
              {user ? 'Tài khoản & Hạn mức AI' : 'Đăng nhập OCR Batch 50'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {user ? (
            <>
              <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-indigo-100 font-bold text-indigo-700">
                  {(user.email?.[0] ?? 'U').toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-slate-900">
                    {user.user_metadata?.full_name || user.email}
                  </p>
                  <p className="truncate text-xs text-slate-500">{user.email}</p>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-bold uppercase ${
                    quota?.plan === 'pro'
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-slate-200 text-slate-700'
                  }`}
                >
                  {quota?.plan === 'pro' ? 'PRO' : 'FREE'}
                </span>
              </div>

              {quota && (
                <div className="space-y-2 rounded-xl border border-indigo-100 bg-indigo-50/50 p-4">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                    <span className="inline-flex items-center gap-1.5">
                      <Cloud className="h-4 w-4 text-indigo-600" />
                      Lượt AI Cloud hôm nay
                    </span>
                    <span className="text-indigo-700">
                      {quota.dailyUsed} / {quota.dailyLimit} lượt
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-white">
                    <div
                      className="h-full rounded-full bg-indigo-600 transition-all"
                      style={{
                        width: `${Math.min(100, Math.round((quota.dailyUsed / Math.max(1, quota.dailyLimit)) * 100))}%`,
                      }}
                    />
                  </div>
                  {quota.credits > 0 && (
                    <p className="text-xs text-emerald-700">
                      Credit dự phòng: <strong>{quota.credits}</strong> lượt
                    </p>
                  )}
                </div>
              )}

              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenPricing();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Xem gói Pro
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await onSignOut();
                    onClose();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-rose-50 hover:text-rose-600"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Đăng xuất
                </button>
              </div>
            </>
          ) : !isSupabaseConfigured ? (
            <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs leading-relaxed text-amber-900">
              <p className="font-semibold">Chế độ cục bộ (chưa cấu hình Supabase)</p>
              <p>
                Ứng dụng đang chạy độc lập mà chưa nối biến môi trường{' '}
                <code className="rounded bg-white/80 px-1 py-0.5">VITE_SUPABASE_URL</code> và{' '}
                <code className="rounded bg-white/80 px-1 py-0.5">VITE_API_BASE_URL</code>.
              </p>
              <p>
                Bạn vẫn có thể dùng <strong>Tesseract Offline miễn phí 100%</strong> hoặc tự nhập{' '}
                <strong>Gemini API Key</strong> trong phần Cài đặt. Xem file{' '}
                <code className="rounded bg-white/80 px-1 py-0.5">
                  DEPLOY_CLOUDFLARE_SUPABASE.md
                </code>{' '}
                để kích hoạt đăng nhập công khai.
              </p>
            </div>
          ) : (
            <>
              <div className="rounded-xl bg-indigo-50/70 p-3.5 text-xs leading-relaxed text-indigo-950">
                <p className="font-semibold">Nhận ngay 10 lượt AI Cloud miễn phí mỗi ngày</p>
                <p className="mt-1 text-indigo-800/80">
                  Đọc chữ viết tay tiếng Việt, hóa đơn và bảng biểu siêu chuẩn mà không cần tự tạo
                  API Key.
                </p>
              </div>

              {error && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
                  {error}
                </div>
              )}

              <button
                type="button"
                disabled={submitting}
                onClick={handleGoogle}
                className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 shadow-2xs transition hover:bg-slate-50 disabled:opacity-50"
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                  />
                  <path
                    fill="#34A853"
                    d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 0 0 0 10.76l3.98-3.09z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                  />
                </svg>
                Tiếp tục với Google
              </button>

              <div className="relative flex items-center py-1">
                <div className="flex-1 border-t border-slate-200" />
                <span className="px-3 text-xs text-slate-400">hoặc đăng nhập bằng Email</span>
                <div className="flex-1 border-t border-slate-200" />
              </div>

              {sentEmail ? (
                <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-800">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  <div>
                    <p className="font-semibold">Đã gửi liên kết đăng nhập!</p>
                    <p className="mt-0.5">
                      Hãy mở hộp thư <strong>{email}</strong> và nhấn vào đường dẫn để hoàn tất đăng
                      nhập.
                    </p>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleEmailSubmit} className="space-y-2.5">
                  <div className="relative">
                    <Mail className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="ban@email.com"
                      className="w-full rounded-xl border border-slate-200 py-2.5 pr-3 pl-9 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submitting || !email.trim()}
                    className="w-full rounded-xl bg-indigo-600 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:bg-slate-300"
                  >
                    {submitting ? 'Đang gửi...' : 'Gửi link đăng nhập (Magic Link)'}
                  </button>
                </form>
              )}

              <p className="flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
                Chúng tôi không lưu hình ảnh hay nội dung tài liệu của bạn.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
