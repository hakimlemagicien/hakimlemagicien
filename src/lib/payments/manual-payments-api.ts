import { supabase } from "@/integrations/supabase/client";
import {
  buildProofPath,
  mapCheckoutConfig,
  mapPaymentRequest,
  validateProofFile,
  type ManualTermMonths,
  type ManualTierId,
  type PaymentCheckoutConfig,
  type PaymentRequest,
} from "./manual-payments";

const PAYMENT_PROOFS_BUCKET = "payment-proofs";

type RpcClient = {
  rpc: (name: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>;
};

/** The generated DB types predate these RPCs; keep the cast in one place. */
async function rpc<T = unknown>(name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await (supabase as unknown as RpcClient).rpc(name, args);
  if (error) throw error;
  return data as T;
}

export const PAYMENT_CHECKOUT_CONFIG_KEY = ["payments", "checkout-config"] as const;
export const MY_PAYMENT_REQUESTS_KEY = ["payments", "my-requests"] as const;
export const ADMIN_PAYMENT_REQUESTS_KEY = ["admin", "payment-requests"] as const;
export const ADMIN_PAYMENT_SETTINGS_KEY = ["admin", "payment-settings"] as const;

/* ───────── Client ───────── */

export async function fetchPaymentCheckoutConfig(): Promise<PaymentCheckoutConfig> {
  return mapCheckoutConfig(await rpc<Record<string, unknown>>("get_payment_checkout_config"));
}

export type PaymentQuote = {
  amount: number;
  regularAmount: number;
  welcomeOffer: boolean;
  currency: string;
};

export async function fetchPaymentQuote(
  tier: ManualTierId,
  termMonths: ManualTermMonths,
): Promise<PaymentQuote> {
  const raw = await rpc<Record<string, unknown>>("get_payment_quote", {
    p_tier: tier,
    p_term_months: termMonths,
  });
  return {
    amount: Number(raw.amount),
    regularAmount: Number(raw.regular_amount),
    welcomeOffer: Boolean(raw.welcome_offer),
    currency: String(raw.currency ?? "USD"),
  };
}

export async function fetchMyPaymentRequests(): Promise<PaymentRequest[]> {
  const raw = await rpc<Record<string, unknown>[]>("get_my_payment_requests", { p_limit: 50 });
  return (raw ?? []).map(mapPaymentRequest);
}

export async function createPaymentRequest(input: {
  tier: ManualTierId;
  termMonths: ManualTermMonths;
  methodKey: string;
  bankAccountId?: string | null;
  promoCode?: string | null;
}): Promise<PaymentRequest> {
  const raw = await rpc<Record<string, unknown>>("create_payment_request", {
    p_tier: input.tier,
    p_term_months: input.termMonths,
    p_method_key: input.methodKey,
    p_bank_account_id: input.bankAccountId ?? null,
    p_promo_code: input.promoCode?.trim() || null,
  });
  return mapPaymentRequest(raw);
}

export async function uploadPaymentProof(paymentId: string, file: File): Promise<string> {
  const invalid = validateProofFile(file);
  if (invalid) throw new Error(invalid);
  const { data } = await supabase.auth.getSession();
  const userId = data.session?.user?.id;
  if (!userId) throw new Error("authentication_required");
  const path = buildProofPath(userId, paymentId, file.type);
  const { error } = await supabase.storage
    .from(PAYMENT_PROOFS_BUCKET)
    .upload(path, file, { contentType: file.type, upsert: false });
  if (error) throw error;
  return path;
}

export async function submitPaymentRequest(
  paymentId: string,
  proofPath?: string | null,
): Promise<PaymentRequest> {
  const raw = await rpc<Record<string, unknown>>("submit_payment_request", {
    p_payment_id: paymentId,
    p_proof_path: proofPath ?? null,
  });
  return mapPaymentRequest(raw);
}

export async function cancelMyPaymentRequest(paymentId: string): Promise<PaymentRequest> {
  return mapPaymentRequest(
    await rpc<Record<string, unknown>>("cancel_my_payment_request", { p_payment_id: paymentId }),
  );
}

/* ───────── Admin ───────── */

export type AdminPaymentRequest = PaymentRequest & {
  userId: string;
  clientName: string | null;
  clientEmail: string | null;
  clientPhone: string | null;
  clientCountry: string | null;
  proofPath: string | null;
  bankName: string | null;
  bankCurrency: string | null;
};

export type AdminPaymentStats = {
  totalRevenue: number;
  monthRevenue: number;
  refundedTotal: number;
  newCount: number;
  reviewCount: number;
  confirmedCount: number;
  rejectedCount: number;
  cancelledCount: number;
  refundedCount: number;
};

export type AdminPaymentRequestsResult = {
  stats: AdminPaymentStats;
  revenueByMonth: { month: string; amount: number; count: number }[];
  items: AdminPaymentRequest[];
};

export type AdminPaymentFilters = {
  status?: string;
  method?: string;
  search?: string;
  from?: string;
  to?: string;
};

export async function fetchAdminPaymentRequests(
  filters: AdminPaymentFilters,
): Promise<AdminPaymentRequestsResult> {
  const raw = await rpc<Record<string, unknown>>("admin_list_payment_requests", {
    p_filters: Object.fromEntries(Object.entries(filters).filter(([, v]) => v)),
  });
  const s = (raw.stats ?? {}) as Record<string, unknown>;
  const n = (v: unknown) => Number(v ?? 0) || 0;
  return {
    stats: {
      totalRevenue: n(s.total_revenue),
      monthRevenue: n(s.month_revenue),
      refundedTotal: n(s.refunded_total),
      newCount: n(s.new_count),
      reviewCount: n(s.review_count),
      confirmedCount: n(s.confirmed_count),
      rejectedCount: n(s.rejected_count),
      cancelledCount: n(s.cancelled_count),
      refundedCount: n(s.refunded_count),
    },
    revenueByMonth: ((raw.revenue_by_month ?? []) as Record<string, unknown>[]).map((r) => ({
      month: String(r.month),
      amount: n(r.amount),
      count: n(r.count),
    })),
    items: ((raw.items ?? []) as Record<string, unknown>[]).map((r) => ({
      ...mapPaymentRequest(r),
      adminNote: (r.admin_note as string) ?? null,
      userId: String(r.user_id),
      clientName: (r.client_name as string) ?? null,
      clientEmail: (r.client_email as string) ?? null,
      clientPhone: (r.client_phone as string) ?? null,
      clientCountry: (r.client_country as string) ?? null,
      proofPath: (r.proof_path as string) ?? null,
      bankName: (r.bank_name as string) ?? null,
      bankCurrency: (r.bank_currency as string) ?? null,
    })),
  };
}

export type PaymentPulse = {
  reviewCount: number;
  newCount: number;
  latestSubmittedAt: string | null;
  latestReference: string | null;
};

export async function fetchAdminPaymentPulse(): Promise<PaymentPulse> {
  const raw = await rpc<Record<string, unknown>>("admin_payment_requests_pulse");
  return {
    reviewCount: Number(raw?.review_count ?? 0),
    newCount: Number(raw?.new_count ?? 0),
    latestSubmittedAt: (raw?.latest_submitted_at as string) ?? null,
    latestReference: (raw?.latest_reference as string) ?? null,
  };
}

export async function reviewPaymentRequest(
  paymentId: string,
  decision: "approve" | "reject",
  note?: string,
) {
  return rpc<Record<string, unknown>>("admin_review_payment_request", {
    p_payment_id: paymentId,
    p_decision: decision,
    p_note: note ?? null,
  });
}

export async function adminCancelPaymentRequest(paymentId: string, note: string) {
  return rpc("admin_cancel_payment_request", { p_payment_id: paymentId, p_note: note });
}

export async function adminRefundPayment(
  paymentId: string,
  note: string,
  revokeMembership: boolean,
) {
  return rpc("admin_refund_payment", {
    p_payment_id: paymentId,
    p_note: note,
    p_revoke_membership: revokeMembership,
  });
}

export async function adminExpireDueMemberships(): Promise<number> {
  return Number(await rpc("admin_expire_due_memberships")) || 0;
}

/* ───────── Admin settings ───────── */

export type AdminPaymentMethodRow = {
  key: string;
  kind: "manual" | "provider";
  label_ar: string;
  description_ar: string | null;
  status: "available" | "coming_soon" | "unavailable";
  enabled: boolean;
  sort_order: number;
  instructions_ar: string | null;
  config: { phone?: string; message_template?: string; integration_ready?: boolean } & Record<
    string,
    unknown
  >;
  updated_at: string;
};

export type AdminBankAccountRow = {
  id: string;
  country: string;
  currency: string;
  beneficiary_name: string;
  bank_name: string;
  account_number: string | null;
  iban: string | null;
  swift: string | null;
  instructions_ar: string | null;
  is_active: boolean;
  sort_order: number;
  updated_at: string;
};

export type AdminPaymentSettings = {
  settings: { accepting_payments: boolean; coming_soon_note: string; updated_at: string };
  methods: AdminPaymentMethodRow[];
  bankAccounts: AdminBankAccountRow[];
  canEdit: boolean;
};

export async function fetchAdminPaymentSettings(): Promise<AdminPaymentSettings> {
  const raw = await rpc<Record<string, unknown>>("admin_get_payment_settings");
  return {
    settings: raw.settings as AdminPaymentSettings["settings"],
    methods: (raw.methods ?? []) as AdminPaymentMethodRow[],
    bankAccounts: (raw.bank_accounts ?? []) as AdminBankAccountRow[],
    canEdit: Boolean(raw.can_edit),
  };
}

export async function saveAdminPaymentSettings(payload: {
  accepting_payments?: boolean;
  coming_soon_note?: string;
}) {
  return rpc("admin_save_payment_settings", { p_payload: payload });
}

export async function saveAdminPaymentMethod(payload: Record<string, unknown>) {
  return rpc("admin_save_payment_method", { p_payload: payload });
}

export async function saveAdminBankAccount(payload: Record<string, unknown>) {
  return rpc("admin_save_bank_account", { p_payload: payload });
}

export async function deleteAdminBankAccount(id: string) {
  return rpc<{ deleted: boolean; deactivated: boolean }>("admin_delete_bank_account", { p_id: id });
}
