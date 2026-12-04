import React from 'react';
import { Lock, ServerOff, ShieldCheck, X } from 'lucide-react';

interface PrivacyModalProps {
  open: boolean;
  onClose: () => void;
}

export const PrivacyModal: React.FC<PrivacyModalProps> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-emerald-600" />
            <h3 className="text-base font-semibold text-slate-900">Cam kết Quyền riêng tư</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto p-5 text-xs leading-relaxed text-slate-600">
          <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5">
            <ServerOff className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
            <div>
              <p className="font-semibold text-emerald-950">
                1. Chế độ Tesseract (Offline) — 100% trên thiết bị của bạn
              </p>
              <p className="mt-1 text-emerald-900/80">
                Toàn bộ ảnh, file PDF, Word, Excel được xử lý trực tiếp ngay trên trình duyệt. Không
                có bất kỳ byte dữ liệu nào được tải lên máy chủ bên ngoài.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3 rounded-xl border border-indigo-200 bg-indigo-50/60 p-3.5">
            <Lock className="mt-0.5 h-5 w-5 shrink-0 text-indigo-600" />
            <div>
              <p className="font-semibold text-indigo-950">
                2. Chế độ AI Cloud — Xử lý tức thời, không lưu trữ tài liệu
              </p>
              <p className="mt-1 text-indigo-900/80">
                Khi dùng AI Cloud, ảnh được truyền qua kết nối mã hóa HTTPS tới máy chủ trung gian
                Cloudflare Workers để chuyển sang Gemini Vision và trả kết quả về ngay lập tức. Máy
                chủ <strong>không lưu ảnh gốc và không lưu nội dung văn bản trích xuất</strong>.
              </p>
            </div>
          </div>

          <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <p className="font-semibold text-slate-800">3. Dữ liệu chúng tôi lưu trữ (khi bạn đăng nhập)</p>
            <p>
              • Thông tin cơ bản từ Google/Email (email, tên hiển thị) để định danh tài khoản và
              tính hạn mức lượt AI theo ngày.
            </p>
            <p>
              • Nhật ký thống kê ẩn danh (thời điểm gọi, loại tài liệu, trạng thái thành công/lỗi)
              để chống lạm dụng và tối ưu tốc độ hệ thống.
            </p>
            <p>
              • Phiên làm việc hiện tại được lưu cục bộ trong IndexedDB của trình duyệt bạn; nhấn{' '}
              <strong>Xóa tất cả</strong> để xóa hoàn toàn bất cứ lúc nào.
            </p>
          </div>
        </div>

        <div className="border-t border-slate-200 px-5 py-3 text-right">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
          >
            Đã hiểu
          </button>
        </div>
      </div>
    </div>
  );
};
