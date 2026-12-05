export interface Env {
  GEMINI_API_KEY: string;
  GEMINI_MODEL?: string;
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  FREE_DAILY_LIMIT?: string;
  PRO_DAILY_LIMIT?: string;
  ALLOWED_ORIGINS?: string;
  SEPAY_BANK_CODE?: string;
  SEPAY_BANK_ACCOUNT?: string;
  SEPAY_ACCOUNT_NAME?: string;
  SEPAY_WEBHOOK_API_KEY?: string;
}

export type DocType = 'general' | 'handwriting' | 'table' | 'code' | 'audio';

export type PackageId = 'pro_monthly' | 'credits_100';

export type PaymentStatus = 'pending' | 'paid' | 'expired' | 'cancelled';

export interface SePayWebhookPayload {
  id?: number | string;
  gateway?: string;
  transactionDate?: string;
  accountNumber?: string;
  code?: string | null;
  content?: string;
  transferType?: 'in' | 'out';
  transferAmount?: number;
  referenceCode?: string;
  description?: string;
}

export interface AuthUser {
  id: string;
  email?: string;
}

export interface QuotaInfo {
  allowed?: boolean;
  plan: 'free' | 'pro';
  dailyUsed: number;
  dailyLimit: number;
  credits: number;
  usedCredit?: boolean;
}

export interface OcrRequestBody {
  base64: string;
  mimeType: string;
  docType?: DocType;
}
