import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Coins,
  Copy,
  Crown,
  Loader2,
  QrCode,
  Sparkles,
  X,
} from 'lucide-react';
import {
  createPaymentOrder,
  getPaymentOrderStatus,
  type PackageId,
  type PaymentOrder,
} from '../services/apiClient';
import type { QuotaInfo } from '../types/ocr';
import { copyToClipboard } from '../utils/exportUtils';

interface PricingModalProps {
  open: boolean;
  isSignedIn: boolean;
  accessToken: string | null;
  quota: QuotaInfo | null;
  onOpenAuth: () => void;
  onPaymentSuccess: () => Promise<void>;
  onClose: () => void;
}

function formatVnd(amount: number): string {
  return `${amount.toLocaleString('vi-VN')}đ`;
}

export const PricingModal: React.FC<PricingModalProps> = ({
  open,
  isSignedIn,
  accessToken,
  quota,
  onOpenAuth,
  onPaymentSuccess,
  onClose,
}) => {
  const [creatingPkg, setCreatingPkg] = useState<PackageId | null>(null);
  const [activeOrder, setActiveOrder] = useState<PaymentOrder | null>(null);
  const [orderStatus, setOrderStatus] = useState<'pending' | 'paid' | 'expired'>('pending');
  const [error, setError] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<'account' | 'content' | null>(null);

  // Poll backend every 3s while VietQR order is pending
  useEffect(() => {
    if (!open || !activeOrder || !accessToken || orderStatus !== 'pending') return;

    const timer = setInterval(async () => {
      try {
        const res = await getPaymentOrderStatus(accessToken, activeOrder.orderCode);
        if (!res) return;
        if (res.status === 'paid') {
          setOrderStatus('paid');
          await onPaymentSuccess();
        } else if (res.status === 'expired' || res.status === 'cancelled') {
          setOrderStatus('expired');
        }
      } catch {
        // Ignore transient network errors while polling
      }
    }, 3000);

    return () => clearInterval(timer);
  }, [accessToken, activeOrder, onPaymentSuccess, open, orderStatus]);

  if (!open) return null;

  const isPro = quota?.plan === 'pro';

  const handleClose = () => {
    setActiveOrder(null);
    setOrderStatus('pending');
    setError(null);
    onClose();
  };

  const handleSelectPackage = async (packageId: PackageId) => {
    if (!isSignedIn || !accessToken) {
      handleClose();
      onOpenAuth();
      return;
    }

    setError(null);
    setCreatingPkg(packageId);
    try {
      const order = await createPaymentOrder(accessToken, packageId);
      setActiveOrder(order);
      setOrderStatus('pending');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tạo đơn thanh toán.');
    } finally {
      setCreatingPkg(null);
    }
  };

  const handleCopy = async (field: 'account' | 'content', text: string) => {
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 1500);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={handleClose}
    >
      <div
        className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2">
            {activeOrder ? (
              <button
                type="button"
                onClick={() => {
                  setActiveOrder(null);
                  setOrderStatus('pending');
                  setError(null);
                }}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                title="Quay lại bảng giá"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            ) : (
              <Crown className="h-5 w-5 text-amber-500" />
            )}
            <h3 className="text-base font-semibold text-slate-900">
              {activeOrder ? `Thanh toán VietQR — ${activeOrder.packageName}` : 'Bảng giá gói dịch vụ'}
            </h3>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="overflow-y-auto p-5">
          {error && (
            <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          {activeOrder ? (
            <div className="mx-auto max-w-lg space-y-4">
              {orderStatus === 'paid' ? (
                <div className="flex flex-col items-center rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-center">
                  <CheckCircle2 className="h-12 w-12 text-emerald-600" />
                  <h4 className="mt-3 text-lg font-bold text-emerald-950">
                    Thanh toán thành công!
                  </h4>
                  <p className="mt-1 text-xs text-emerald-800">
                    Hệ thống đã tự động kích hoạt <strong>{activeOrder.packageName}</strong> cho tài
                    khoản của bạn.
                  </p>
                  <button
                    type="button"
                    onClick={handleClose}
                    className="mt-4 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    Bắt đầu sử dụng ngay
                  </button>
                </div>
              ) : orderStatus === 'expired' ? (
                <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center">
                  <p className="text-sm font-semibold text-amber-900">
                    Đơn thanh toán đã hết hạn (quá 15 phút).
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveOrder(null);
                      setOrderStatus('pending');
                    }}
                    className="mt-3 rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700"
                  >
                    Tạo mã QR mới
                  </button>
                </div>
              ) : (
                <>
                  <div className="flex flex-col items-center rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:flex-row sm:items-start sm:gap-5">
                    <div className="shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-white p-2 shadow-2xs">
                      <img
                        src={activeOrder.qrUrl}
                        alt={`VietQR ${activeOrder.orderCode}`}
                        className="h-48 w-48 object-contain"
                      />
                    </div>

                    <div className="mt-4 w-full flex-1 space-y-2.5 text-xs sm:mt-0">
                      <div className="flex items-center gap-1.5 font-semibold text-indigo-700">
                        <QrCode className="h-4 w-4" />
                        Quét bằng App Ngân hàng bất kỳ
                      </div>

                      <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-500">Ngân hàng:</span>
                          <span className="font-semibold text-slate-900">{activeOrder.bankCode}</span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-500">Số tài khoản:</span>
                          <button
                            type="button"
                            onClick={() => handleCopy('account', activeOrder.bankAccount)}
                            className="inline-flex items-center gap-1 font-mono font-semibold text-slate-900 hover:text-indigo-600"
                          >
                            {activeOrder.bankAccount}
                            {copiedField === 'account' ? (
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="h-3.5 w-3.5 text-slate-400" />
                            )}
                          </button>
                        </div>
                        {activeOrder.bankAccountName && (
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-slate-500">Chủ tài khoản:</span>
                            <span className="font-semibold text-slate-900">
                              {activeOrder.bankAccountName}
                            </span>
                          </div>
                        )}
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-500">Số tiền:</span>
                          <span className="text-sm font-bold text-indigo-700">
                            {formatVnd(activeOrder.amountVnd)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2">
                          <span className="text-slate-500">Nội dung CK:</span>
                          <button
                            type="button"
                            onClick={() => handleCopy('content', activeOrder.transferContent)}
                            className="inline-flex items-center gap-1 rounded-md bg-indigo-50 px-2 py-0.5 font-mono font-bold text-indigo-700 hover:bg-indigo-100"
                          >
                            {activeOrder.transferContent}
                            {copiedField === 'content' ? (
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 rounded-xl bg-indigo-50/70 px-3 py-2 text-[11px] font-medium text-indigo-800">
                        <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-indigo-600" />
                        Đang chờ xác nhận chuyển khoản tự động (thường mất 3–10 giây)...
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {/* Free Tier */}
              <div className="flex flex-col rounded-2xl border border-slate-200 bg-slate-50/50 p-4">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-bold text-slate-900">Miễn phí</h4>
                  {!isPro && (
                    <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                      Mặc định
                    </span>
                  )}
                </div>
                <p className="mt-2 text-2xl font-extrabold text-slate-900">
                  0đ <span className="text-xs font-normal text-slate-500">/ mãi mãi</span>
                </p>
                <ul className="mt-4 flex-1 space-y-2 text-xs text-slate-700">
                  {[
                    'Tesseract Offline không giới hạn',
                    '10 lượt AI Cloud miễn phí/ngày',
                    'Tải 50 mục/lần (Ảnh, PDF, Word, Excel)',
                    'Xuất .DOCX, .XLSX, .TXT, .MD, .ZIP',
                  ].map((feat) => (
                    <li key={feat} className="flex items-start gap-1.5">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  onClick={() => {
                    handleClose();
                    if (!isSignedIn) onOpenAuth();
                  }}
                  className="mt-4 w-full rounded-xl border border-slate-300 bg-white py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  {isSignedIn ? 'Đang sử dụng' : 'Đăng nhập miễn phí'}
                </button>
              </div>

              {/* Credits Pack */}
              <div className="flex flex-col rounded-2xl border border-emerald-200 bg-emerald-50/30 p-4">
                <div className="flex items-center justify-between">
                  <h4 className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900">
                    <Coins className="h-4 w-4 text-emerald-600" />
                    100 Credit AI
                  </h4>
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                    Dùng dần
                  </span>
                </div>
                <p className="mt-2 text-2xl font-extrabold text-emerald-700">
                  29.000đ <span className="text-xs font-normal text-slate-500">/ 1 lần</span>
                </p>
                <ul className="mt-4 flex-1 space-y-2 text-xs text-slate-700">
                  {[
                    '+100 lượt AI Cloud dự phòng',
                    'Không giới hạn thời gian hết hạn',
                    'Tự động trừ khi hết 10 lượt miễn phí/ngày',
                    'Quét VietQR kích hoạt tức thì',
                  ].map((feat) => (
                    <li key={feat} className="flex items-start gap-1.5">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  disabled={creatingPkg !== null}
                  onClick={() => void handleSelectPackage('credits_100')}
                  className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
                >
                  {creatingPkg === 'credits_100' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {isSignedIn ? 'Mua bằng VietQR' : 'Đăng nhập để mua'}
                </button>
              </div>

              {/* Pro Monthly Tier */}
              <div className="relative flex flex-col rounded-2xl border-2 border-indigo-600 bg-indigo-50/30 p-4 shadow-sm">
                <span className="absolute -top-2.5 right-3 inline-flex items-center gap-1 rounded-full bg-indigo-600 px-2 py-0.5 text-[10px] font-semibold text-white">
                  <Sparkles className="h-3 w-3" />
                  Khuyên dùng
                </span>
                <h4 className="text-sm font-bold text-slate-900">Pro — 30 ngày</h4>
                <p className="mt-2 text-2xl font-extrabold text-indigo-700">
                  79.000đ <span className="text-xs font-normal text-slate-500">/ tháng</span>
                </p>
                <ul className="mt-4 flex-1 space-y-2 text-xs text-slate-800">
                  {[
                    '200 lượt AI Cloud mỗi ngày (6.000/tháng)',
                    'Chữ viết tay tiếng Việt & bảng biểu siêu chuẩn',
                    'Tự động tách bảng hóa đơn ra Excel',
                    'Quét VietQR kích hoạt tự động sau 5 giây',
                  ].map((feat) => (
                    <li key={feat} className="flex items-start gap-1.5">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-600" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  disabled={creatingPkg !== null}
                  onClick={() => void handleSelectPackage('pro_monthly')}
                  className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-600 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-60"
                >
                  {creatingPkg === 'pro_monthly' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {isPro
                    ? 'Gia hạn thêm 30 ngày'
                    : isSignedIn
                    ? 'Nâng cấp bằng VietQR'
                    : 'Đăng nhập để nâng cấp'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
