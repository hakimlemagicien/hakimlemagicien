/**
 * Multi-method payments V1 — shared, framework-free logic (client + admin).
 *
 * Truth lives on the server (migration 20261208120000_payments_multi_method_v1.sql):
 * prices, reference codes, status transitions and membership activation are never
 * decided in the browser. This module only formats and labels.
 */

export type ManualTierId = "essential" | "premium" | "vip";
export type ManualTermMonths = 1 | 3 | 6;

export type PaymentMethodKey =
  | "bank_transfer"
  | "whatsapp"
  | "visa"
  | "mastercard"
  | "apple_pay"
  | "google_pay"
  | (string & {});

export type PaymentMethodStatus = "available" | "coming_soon" | "unavailable";

export type PaymentRequestDisplayStatus =
  | "awaiting_payment"
  | "under_review"
  | "confirmed"
  | "activated"
  | "rejected"
  | "cancelled"
  | "refunded"
  | "expired";

export type CheckoutPaymentMethod = {
  key: PaymentMethodKey;
  kind: "manual" | "provider";
  labelAr: string;
  descriptionAr: string | null;
  status: PaymentMethodStatus;
  sortOrder: number;
  instructionsAr: string | null;
  whatsappPhone: string | null;
  whatsappTemplate: string | null;
};

export type CheckoutBankAccount = {
  id: string;
  country: string;
  currency: string;
  beneficiaryName: string;
  bankName: string;
  accountNumber: string | null;
  iban: string | null;
  swift: string | null;
  instructionsAr: string | null;
};

export type PaymentCheckoutConfig = {
  acceptingPayments: boolean;
  comingSoonNote: string;
  methods: CheckoutPaymentMethod[];
  bankAccounts: CheckoutBankAccount[];
};

export type PaymentRequest = {
  id: string;
  referenceCode: string;
  tier: ManualTierId;
  termMonths: ManualTermMonths;
  amount: number;
  regularAmount: number | null;
  currency: string;
  welcomeOffer: boolean;
  discountAmount: number | null;
  promoCode: string | null;
  methodKey: PaymentMethodKey;
  status: string;
  displayStatus: PaymentRequestDisplayStatus;
  hasProof: boolean;
  bankAccountId: string | null;
  adminNote: string | null;
  createdAt: string;
  submittedAt: string | null;
  reviewedAt: string | null;
  activatedAt: string | null;
  paidAt: string | null;
  cancelledAt: string | null;
  refundedAt: string | null;
  membershipStartsAt: string | null;
  membershipEndsAt: string | null;
};

export const COMING_SOON_NOTE_DEFAULT =
  "قريباً، ستتمكن من إتمام اشتراكك بسهولة وأمان باستخدام البطاقات البنكية وApple Pay وGoogle Pay.";

export const MANUAL_METHOD_KEYS = ["bank_transfer", "whatsapp"] as const;
export const CARD_METHOD_KEYS = ["visa", "mastercard", "apple_pay", "google_pay"] as const;

export const TIER_DISPLAY_NAME: Record<ManualTierId, string> = {
  essential: "PLUS",
  premium: "PRO",
  vip: "VIP",
};

export function tierDisplayName(tier: string | null | undefined): string {
  if (tier === "essential" || tier === "premium" || tier === "vip") return TIER_DISPLAY_NAME[tier];
  return tier ? tier.toUpperCase() : "—";
}

export function termLabel(months: number | null | undefined): string {
  if (months === 1) return "شهر واحد";
  if (months === 3) return "3 أشهر";
  if (months === 6) return "6 أشهر";
  return months ? `${months} أشهر` : "—";
}

export function formatPaymentAmount(
  amount: number | string | null | undefined,
  currency = "USD",
): string {
  const n = typeof amount === "string" ? Number(amount) : amount;
  if (n == null || !Number.isFinite(n)) return "—";
  const rounded = Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.00$/, "");
  return currency === "USD" ? `$${rounded}` : `${rounded} ${currency}`;
}

export const PAYMENT_STATUS_LABELS: Record<PaymentRequestDisplayStatus, string> = {
  awaiting_payment: "في انتظار الدفع",
  under_review: "في انتظار المراجعة",
  confirmed: "تم تأكيد الدفع",
  activated: "تم تفعيل العضوية",
  rejected: "تم رفض الطلب",
  cancelled: "تم إلغاء الطلب",
  refunded: "تم الاسترداد",
  expired: "عضوية منتهية",
};

export type StatusTone = "warning" | "info" | "success" | "danger" | "neutral";

export const PAYMENT_STATUS_TONE: Record<PaymentRequestDisplayStatus, StatusTone> = {
  awaiting_payment: "warning",
  under_review: "info",
  confirmed: "success",
  activated: "success",
  rejected: "danger",
  cancelled: "neutral",
  refunded: "neutral",
  expired: "neutral",
};

export function paymentStatusLabel(status: string | null | undefined): string {
  return (status && PAYMENT_STATUS_LABELS[status as PaymentRequestDisplayStatus]) || "—";
}

export function isOpenPaymentRequest(request: Pick<PaymentRequest, "displayStatus">): boolean {
  return request.displayStatus === "awaiting_payment" || request.displayStatus === "under_review";
}

/** Client journey steps, in order — used for the progress timeline. */
export const PAYMENT_JOURNEY_STEPS = [
  { key: "created", label: "تم إنشاء الطلب" },
  { key: "submitted", label: "أُرسل للمراجعة" },
  { key: "confirmed", label: "تم تأكيد الدفع" },
  { key: "activated", label: "تم تفعيل العضوية" },
] as const;

/** Index of the last completed journey step (0-based), or -1 when the request ended unsuccessfully. */
export function journeyProgress(status: PaymentRequestDisplayStatus): number {
  switch (status) {
    case "awaiting_payment":
      return 0;
    case "under_review":
      return 1;
    case "confirmed":
      return 2;
    case "activated":
      return 3;
    default:
      return -1;
  }
}

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  bank_transfer: "تحويل بنكي",
  whatsapp: "واتساب",
  visa: "Visa",
  mastercard: "Mastercard",
  apple_pay: "Apple Pay",
  google_pay: "Google Pay",
};

export function paymentMethodLabel(key: string | null | undefined): string {
  return (key && PAYMENT_METHOD_LABELS[key]) || key || "—";
}

export const DEFAULT_WHATSAPP_TEMPLATE =
  "مرحباً، أرغب في الاشتراك في عضوية MAAKFIT {plan}.\n\nمدة الاشتراك: {term}\nالمبلغ المستحق: {amount}\nالرقم المرجعي: {reference}\n\nأرغب في إتمام عملية الدفع.";

export type WhatsAppMessageInput = {
  template?: string | null;
  name?: string | null;
  tier: string;
  termMonths: number;
  amount: number;
  currency?: string;
  reference: string;
};

/** Fills the admin-editable template. Unknown placeholders are left untouched. */
export function buildWhatsAppPaymentMessage(input: WhatsAppMessageInput): string {
  const template = input.template?.trim() ? input.template : DEFAULT_WHATSAPP_TEMPLATE;
  const values: Record<string, string> = {
    name: input.name?.trim() || "—",
    plan: tierDisplayName(input.tier),
    term: termLabel(input.termMonths),
    amount: formatPaymentAmount(input.amount, input.currency ?? "USD"),
    reference: input.reference,
  };
  return template.replace(
    /\{(name|plan|term|amount|reference)\}/g,
    (_, key: string) => values[key],
  );
}

/** wa.me only accepts digits; returns null when no usable number is configured. */
export function buildWhatsAppUrl(phone: string | null | undefined, message: string): string | null {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (digits.length < 8 || digits.length > 15) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

/** Groups an IBAN in blocks of 4 for reading; copying always uses the raw value. */
export function formatIban(iban: string | null | undefined): string {
  return (iban ?? "")
    .replace(/\s+/g, "")
    .replace(/(.{4})/g, "$1 ")
    .trim();
}

const PROOF_EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "application/pdf": "pdf",
};

export const PROOF_MAX_BYTES = 10 * 1024 * 1024;

export function validateProofFile(file: { type: string; size: number }): string | null {
  if (!PROOF_EXTENSIONS[file.type])
    return "الصيغة غير مدعومة. استخدم صورة (JPG، PNG، WEBP، HEIC) أو PDF.";
  if (file.size > PROOF_MAX_BYTES) return "حجم الملف أكبر من 10 ميغابايت.";
  return null;
}

/** Storage path the server accepts: <uid>/payments/<payment id>/<timestamp>.<ext> */
export function buildProofPath(
  userId: string,
  paymentId: string,
  mimeType: string,
  now = Date.now(),
): string {
  const ext = PROOF_EXTENSIONS[mimeType] ?? "bin";
  return `${userId}/payments/${paymentId}/${now}.${ext}`;
}

const ERROR_MESSAGES: Record<string, string> = {
  payments_not_accepting: "استقبال المدفوعات غير مفعّل حالياً. تواصل معنا وسنساعدك.",
  payment_method_unavailable: "وسيلة الدفع هذه غير متاحة حالياً.",
  bank_account_required: "اختر الحساب البنكي الذي ستحوّل إليه.",
  downgrade_not_supported: "لا يمكن الانتقال إلى باقة أقل قبل انتهاء باقتك الحالية.",
  request_under_review: "لديك طلب دفع قيد المراجعة. انتظر نتيجته قبل إنشاء طلب جديد.",
  price_not_configured: "السعر غير متوفر حالياً لهذه الباقة.",
  invalid_billing_period: "مدة الاشتراك غير متاحة لهذه الباقة.",
  invalid_membership_tier: "الباقة غير صالحة.",
  proof_required: "ارفع إثبات التحويل أولاً.",
  invalid_proof_path: "تعذر ربط إثبات التحويل بالطلب. أعد رفع الملف.",
  payment_not_found: "طلب الدفع غير موجود.",
  payment_not_open: "هذا الطلب لم يعد مفتوحاً.",
  payment_already_activated: "تم تفعيل هذا الطلب مسبقاً.",
  payment_not_refundable: "لا يمكن استرداد هذا الطلب.",
  reason_required: "اكتب سبباً واضحاً (3 أحرف على الأقل).",
  active_psp_subscription: "لدى العميل اشتراك إلكتروني نشط. عالجه من مزود الدفع أولاً.",
  provider_history_conflict: "تعارض مع سجل مزود الدفع لهذه الباقة.",
  provider_not_integrated: "لا يمكن إتاحة هذه الوسيلة قبل ربطها تقنياً بمزود الدفع.",
  invalid_iban: "رقم IBAN غير صالح.",
  invalid_swift: "رمز SWIFT غير صالح (8 أو 11 حرفاً).",
  invalid_bank_account: "أكمل الدولة والعملة واسم المستفيد واسم البنك.",
  account_number_or_iban_required: "أدخل رقم الحساب أو IBAN.",
  invalid_whatsapp_phone: "رقم واتساب غير صالح. أدخله بالصيغة الدولية.",
  forbidden: "ليست لديك صلاحية لهذا الإجراء.",
  authentication_required: "سجّل الدخول للمتابعة.",
};

export function paymentErrorMessage(error: unknown): string {
  const raw =
    error && typeof error === "object" && "message" in error
      ? String((error as { message: unknown }).message)
      : String(error ?? "");
  const code = Object.keys(ERROR_MESSAGES).find((key) => raw.includes(key));
  if (code) return ERROR_MESSAGES[code];
  // Our own client-side validation messages are already Arabic.
  if (/[؀-ۿ]/.test(raw)) return raw;
  return "حدث خطأ غير متوقع. حاول مرة أخرى.";
}

type RawRecord = Record<string, unknown>;

const str = (v: unknown): string | null => (typeof v === "string" && v.length > 0 ? v : null);
const num = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};

export function mapPaymentRequest(raw: RawRecord): PaymentRequest {
  return {
    id: String(raw.id),
    referenceCode: String(raw.reference_code ?? ""),
    tier: (raw.tier as ManualTierId) ?? "essential",
    termMonths: (num(raw.term_months) ?? 3) as ManualTermMonths,
    amount: num(raw.amount) ?? 0,
    regularAmount: num(raw.regular_amount),
    currency: str(raw.currency) ?? "USD",
    welcomeOffer: Boolean(raw.welcome_offer),
    discountAmount: num(raw.discount_amount),
    promoCode: str(raw.promo_code),
    methodKey: String(raw.method_key ?? ""),
    status: String(raw.status ?? ""),
    displayStatus: (raw.display_status as PaymentRequestDisplayStatus) ?? "awaiting_payment",
    hasProof: Boolean(raw.has_proof),
    bankAccountId: str(raw.bank_account_id),
    adminNote: str(raw.admin_note),
    createdAt: String(raw.created_at ?? ""),
    submittedAt: str(raw.submitted_at),
    reviewedAt: str(raw.reviewed_at),
    activatedAt: str(raw.activated_at),
    paidAt: str(raw.paid_at),
    cancelledAt: str(raw.cancelled_at),
    refundedAt: str(raw.refunded_at),
    membershipStartsAt: str(raw.membership_starts_at),
    membershipEndsAt: str(raw.membership_ends_at),
  };
}

export function mapCheckoutConfig(raw: RawRecord | null | undefined): PaymentCheckoutConfig {
  const methods = Array.isArray(raw?.methods) ? (raw!.methods as RawRecord[]) : [];
  const banks = Array.isArray(raw?.bank_accounts) ? (raw!.bank_accounts as RawRecord[]) : [];
  return {
    acceptingPayments: Boolean(raw?.accepting_payments),
    comingSoonNote: str(raw?.coming_soon_note) ?? COMING_SOON_NOTE_DEFAULT,
    methods: methods
      .map((m) => ({
        key: String(m.key),
        kind: m.kind === "provider" ? ("provider" as const) : ("manual" as const),
        labelAr: String(m.label_ar ?? m.key),
        descriptionAr: str(m.description_ar),
        status: (m.status as PaymentMethodStatus) ?? "unavailable",
        sortOrder: num(m.sort_order) ?? 100,
        instructionsAr: str(m.instructions_ar),
        whatsappPhone: str(m.whatsapp_phone),
        whatsappTemplate: str(m.whatsapp_template),
      }))
      .sort((a, b) => a.sortOrder - b.sortOrder),
    bankAccounts: banks.map((b) => ({
      id: String(b.id),
      country: String(b.country ?? ""),
      currency: String(b.currency ?? ""),
      beneficiaryName: String(b.beneficiary_name ?? ""),
      bankName: String(b.bank_name ?? ""),
      accountNumber: str(b.account_number),
      iban: str(b.iban),
      swift: str(b.swift),
      instructionsAr: str(b.instructions_ar),
    })),
  };
}
