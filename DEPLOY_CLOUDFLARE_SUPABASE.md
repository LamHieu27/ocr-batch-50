# Hướng dẫn triển khai OCR Batch 50 (Frontend + Backend tách biệt)

Dự án được tổ chức thành **2 tầng độc lập hoàn toàn**:
```text
e:\app\
├── frontend/                     # React + Vite + Tailwind (deploy lên Cloudflare Pages)
│   ├── src/services/apiClient.ts # Chỉ gọi REST API sang backend
│   └── .env.example
└── backend/                      # Cloudflare Workers API + Supabase SQL
    ├── src/
    │   ├── middleware/           # auth.ts (JWT), cors.ts
    │   ├── services/             # supabaseService.ts, geminiService.ts
    │   ├── routes/               # ocr.ts, quota.ts
    │   └── index.ts
    ├── supabase/migrations/      # 001_init_profiles_and_quota.sql
    ├── wrangler.toml
    └── .dev.vars.example
```

---

## Bước 1: Thiết lập Supabase (Database & Auth)
1. Tạo project mới tại [supabase.com](https://supabase.com).
2. Vào **SQL Editor**, chạy lần lượt 2 file migration:
   - `backend/supabase/migrations/001_init_profiles_and_quota.sql`
   - `backend/supabase/migrations/002_payments_and_pro_plans.sql`
3. Vào **Authentication → Providers**: bật **Google** và **Email (Magic Link)**.
4. Vào **Authentication → URL Configuration**: thêm `http://localhost:5173` và domain thật vào **Redirect URLs**.
5. Lấy khóa tại **Project Settings → API**:
   - `Project URL` (`SUPABASE_URL`)
   - `anon public` (`SUPABASE_ANON_KEY`)
   - `service_role` (`SUPABASE_SERVICE_ROLE_KEY` — **chỉ đặt ở `backend/`, tuyệt đối không đưa vào `frontend/`**).

---

## Bước 2: Deploy tầng Backend (`backend/` → Cloudflare Workers)
```bash
cd backend
npm install
npx wrangler login
```

Cấu hình các biến bí mật trên Cloudflare:
```bash
npx wrangler secret put GEMINI_API_KEY
npx wrangler secret put SUPABASE_URL
npx wrangler secret put SUPABASE_ANON_KEY
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
```

Chỉnh `ALLOWED_ORIGINS` trong `backend/wrangler.toml` thành domain frontend thật của bạn rồi deploy:
```bash
npm run deploy
```
Kiểm tra endpoint sức khỏe tại `https://<worker-url>/api/health`.

---

## Bước 3: Deploy tầng Frontend (`frontend/` → Cloudflare Pages)
1. Vào **Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git**.
2. Cấu hình build:
   - **Root directory:** `frontend`
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
3. Thêm **Environment variables**:
   - `VITE_SUPABASE_URL` = URL project Supabase
   - `VITE_SUPABASE_ANON_KEY` = `anon public` key
   - `VITE_API_BASE_URL` = URL Cloudflare Worker từ Bước 2
4. Nhấn **Save and Deploy**.

---

## Bước 4: Kích hoạt thanh toán VietQR tự động (SePay)
1. Đăng ký tài khoản tại [sepay.vn](https://sepay.vn) và liên kết tài khoản ngân hàng nhận tiền (MBBank, Vietcombank, Techcombank, ACB, BIDV...).
2. Trên Cloudflare Worker (`cd backend`), nạp thêm 4 biến bí mật:
   ```bash
   npx wrangler secret put SEPAY_BANK_CODE        # Ví dụ: MBBank, VCB, TCB
   npx wrangler secret put SEPAY_BANK_ACCOUNT     # Số tài khoản nhận tiền
   npx wrangler secret put SEPAY_ACCOUNT_NAME     # Tên chủ tài khoản (không dấu)
   npx wrangler secret put SEPAY_WEBHOOK_API_KEY  # Chuỗi bí mật bất kỳ tự tạo
   ```
3. Trong trang quản trị **SePay → Webhooks → Thêm Webhook**:
   - **URL:** `https://<worker-url>/api/webhooks/sepay`
   - **Sự kiện:** Chỉ khi có tiền vào (`In`)
   - **Kiểu chứng thực:** `API Key` → nhập đúng giá trị `SEPAY_WEBHOOK_API_KEY` ở bước trên.
4. Khi người dùng quét mã VietQR trên web, SePay gửi webhook trong 3–10 giây và hệ thống tự động nâng cấp **Pro (30 ngày)** hoặc cộng **+100 Credit**.

---

## Chạy thử trên máy cá nhân (Local Dev)
- **Backend:**
  ```bash
  cd backend
  copy .dev.vars.example .dev.vars   # điền khóa thật
  npm install
  npm run dev                        # chạy tại http://localhost:8787
  ```
- **Frontend:**
  ```bash
  cd frontend
  copy .env.example .env.local       # điền VITE_SUPABASE_* và VITE_API_BASE_URL=http://localhost:8787
  npm install
  npm run dev                        # chạy tại http://localhost:5173
  ```
