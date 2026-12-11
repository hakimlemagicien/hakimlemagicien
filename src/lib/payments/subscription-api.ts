/**
 * MAAKFIT PRO subscription (owner decision 2026-12-10): one membership, three durations.
 * Every price, discount and the membership on sale come from the server (get_subscription_paywall);
 * nothing here hard-codes an amount.
 */
import { supabase } from "@/integrations/supabase/client";

type RpcClient = {
  rpc: (name: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>;
};

async function rpc<T = unknown>(name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await (supabase as unknown as RpcClient).rpc(name, args);
  if (error) throw error;
  return data as T;
}

export type SubscriptionTermMonths = 1 | 3 | 6;

export type SubscriptionTermQuote = {
  termMonths: SubscriptionTermMonths;
  currency: string;
  baseAmount: number;
  /** After an active promotion (welcome offer…), before the promo code. */
  promoAmount: number;
  finalAmount: number;
  discountAmount: number;
  monthlyAmount: number;
  /** Real saving vs paying the monthly price every month; null without a monthly price. */
  savePct: number | null;
  recommended: boolean;
  bestValue: boolean;
  promotionName: string | null;
  promoCode: string | null;
};

export type PaywallStory = {
  id: string;
  firstName: string | null;
  beforeUrl: string;
  afterUrl: string;
  resultAr: string;
  durationAr: string | null;
};

export type PaywallFeature = { icon: string; label: string };

export type PromoCodeStatus =
  | "applied"
  | "invalid"
  | "expired"
  | "not_applicable"
  | "limit_reached"
  | "already_used"
  | "new_clients_only";

export type SubscriptionPaywall = {
  available: boolean;
  acceptingPayments: boolean;
  tier: string;
  displayName: string;
  taglineAr: string;
  ctaNoteAr: string;
  topFeatures: PaywallFeature[];
  allFeatures: string[];
  recommendedTerm: SubscriptionTermMonths | null;
  /** Ordered 6 → 3 → 1 months, as shown. */
  terms: SubscriptionTermQuote[];
  codeStatus: PromoCodeStatus | null;
  /** Real end of a personal offer (welcome offer: 48h after signup), for the countdown. */
  offerExpiresAt: string | null;
  offerName: string | null;
  stories: PaywallStory[];
};

export const STORIES_BUCKET = "paywall-stories";

export function storyImageUrl(path: string): string {
  if (/^https?:\/\//.test(path)) return path;
  return supabase.storage.from(STORIES_BUCKET).getPublicUrl(path).data.publicUrl;
}

const num = (v: unknown, fallback = 0) => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : fallback;
};

function mapTerm(raw: Record<string, unknown>): SubscriptionTermQuote {
  const promotion = raw.promotion as Record<string, unknown> | null;
  const code = raw.promo_code as Record<string, unknown> | null;
  return {
    termMonths: num(raw.term_months, 3) as SubscriptionTermMonths,
    currency: String(raw.currency ?? "USD"),
    baseAmount: num(raw.base_amount),
    promoAmount: num(raw.promo_amount),
    finalAmount: num(raw.final_amount),
    discountAmount: num(raw.discount_amount),
    monthlyAmount: num(raw.monthly_amount),
    savePct: raw.save_pct == null ? null : num(raw.save_pct),
    recommended: Boolean(raw.recommended),
    bestValue: Boolean(raw.best_value),
    promotionName: promotion ? String(promotion.name ?? "") : null,
    promoCode: code ? String(code.code ?? "") : null,
  };
}

export function mapPaywall(raw: Record<string, unknown> | null): SubscriptionPaywall {
  const r = raw ?? {};
  return {
    available: Boolean(r.available),
    acceptingPayments: Boolean(r.accepting_payments),
    tier: String(r.tier ?? "premium"),
    displayName: String(r.display_name ?? "PRO"),
    taglineAr: String(r.tagline_ar ?? "كل ما تحتاجه لتحقيق هدفك"),
    ctaNoteAr: String(r.cta_note_ar ?? "عضوية واحدة · جميع المميزات"),
    topFeatures: Array.isArray(r.top_features)
      ? (r.top_features as Record<string, unknown>[]).map((f) => ({
          icon: String(f.icon ?? ""),
          label: String(f.label ?? ""),
        }))
      : [],
    allFeatures: Array.isArray(r.all_features) ? (r.all_features as unknown[]).map(String) : [],
    recommendedTerm: r.recommended_term
      ? (num(r.recommended_term) as SubscriptionTermMonths)
      : null,
    terms: Array.isArray(r.terms) ? (r.terms as Record<string, unknown>[]).map(mapTerm) : [],
    codeStatus: (r.code_status as PromoCodeStatus | null) ?? null,
    offerExpiresAt: typeof r.offer_expires_at === "string" ? r.offer_expires_at : null,
    offerName: typeof r.offer_name === "string" ? r.offer_name : null,
    stories: Array.isArray(r.stories)
      ? (r.stories as Record<string, unknown>[]).map((s) => ({
          id: String(s.id),
          firstName: s.first_name ? String(s.first_name) : null,
          beforeUrl: storyImageUrl(String(s.before_path ?? "")),
          afterUrl: storyImageUrl(String(s.after_path ?? "")),
          resultAr: String(s.result_ar ?? ""),
          durationAr: s.duration_ar ? String(s.duration_ar) : null,
        }))
      : [],
  };
}

export const SUBSCRIPTION_PAYWALL_KEY = ["subscription", "paywall"] as const;

export async function fetchSubscriptionPaywall(input: {
  code?: string | null;
  gender?: "male" | "female" | null;
}): Promise<SubscriptionPaywall> {
  return mapPaywall(
    await rpc<Record<string, unknown>>("get_subscription_paywall", {
      p_code: input.code?.trim() || null,
      p_gender: input.gender ?? null,
    }),
  );
}

export const PROMO_STATUS_MESSAGE: Record<PromoCodeStatus, string> = {
  applied: "تم تطبيق الخصم",
  invalid: "الكود غير صحيح",
  expired: "انتهت صلاحية هذا الكود",
  not_applicable: "الكود لا ينطبق على هذا الاشتراك",
  limit_reached: "تم استخدام هذا الكود بالكامل",
  already_used: "استخدمت هذا الكود من قبل",
  new_clients_only: "هذا الكود للعملاء الجدد فقط",
};

export function termTitle(term: number): string {
  if (term === 1) return "شهر واحد";
  if (term === 3) return "3 أشهر";
  if (term === 6) return "6 أشهر";
  return `${term} أشهر`;
}

export function formatMoney(amount: number, currency = "USD"): string {
  const rounded = Math.round(amount * 100) / 100;
  const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2);
  return currency === "USD" ? `$${text}` : `${text} ${currency}`;
}

// ---------------------------------------------------------------------------------------
// Funnel tracking — event names, duration and method only (never personal or payment data)
// ---------------------------------------------------------------------------------------

export type SubscriptionFunnelEvent =
  | "paywall_viewed"
  | "term_selected"
  | "features_expanded"
  | "promo_applied"
  | "promo_rejected"
  | "subscribe_clicked"
  | "checkout_viewed"
  | "method_selected"
  | "payment_started"
  | "proof_submitted"
  | "whatsapp_opened"
  | "success_viewed";

export function trackSubscriptionEvent(
  event: SubscriptionFunnelEvent,
  props: { termMonths?: number | null; methodKey?: string | null; surface?: string | null } = {},
): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("hakim:analytics", {
        detail: {
          event: `subscription_${event}`,
          term_months: props.termMonths ?? undefined,
          method: props.methodKey ?? undefined,
        },
      }),
    );
  }
  void rpc("track_subscription_event", {
    p_event: event,
    p_term_months: props.termMonths ?? null,
    p_method_key: props.methodKey ?? null,
    p_surface: props.surface ?? null,
  }).catch(() => {
    /* analytics never blocks the subscription */
  });
}

// ---------------------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------------------

export type AdminTierSale = {
  tier: string;
  displayName: string;
  nameAr: string;
  forSale: boolean;
  visible: boolean;
  saleTerms: number[];
  recommendedTerm: number | null;
  bestValueTerm: number | null;
  features: Record<string, unknown>;
  activeMembers: number;
};

export type AdminPaywallSettings = {
  tagline_ar: string;
  cta_note_ar: string;
  top_features: PaywallFeature[];
  all_features: string[];
};

export type AdminStory = {
  id: string;
  audience_gender: "male" | "female";
  first_name: string | null;
  before_path: string;
  after_path: string;
  result_ar: string;
  duration_ar: string | null;
  consent_confirmed: boolean;
  is_active: boolean;
  sort_order: number;
};

export type AdminSubscriptionCatalog = {
  tiers: AdminTierSale[];
  paywall: AdminPaywallSettings;
  stories: AdminStory[];
};

export const ADMIN_SUBSCRIPTION_CATALOG_KEY = ["admin", "subscription-catalog"] as const;

export async function fetchAdminSubscriptionCatalog(): Promise<AdminSubscriptionCatalog> {
  const raw = await rpc<Record<string, unknown>>("admin_get_subscription_catalog");
  return {
    tiers: ((raw.tiers as Record<string, unknown>[]) ?? []).map((t) => ({
      tier: String(t.tier),
      displayName: String(t.display_name ?? t.tier),
      nameAr: String(t.name_ar ?? ""),
      forSale: Boolean(t.for_sale),
      visible: Boolean(t.visible),
      saleTerms: Array.isArray(t.sale_terms) ? (t.sale_terms as unknown[]).map(Number) : [],
      recommendedTerm: t.recommended_term == null ? null : Number(t.recommended_term),
      bestValueTerm: t.best_value_term == null ? null : Number(t.best_value_term),
      features: (t.features as Record<string, unknown>) ?? {},
      activeMembers: Number(t.active_members ?? 0),
    })),
    paywall: raw.paywall as AdminPaywallSettings,
    stories: (raw.stories as AdminStory[]) ?? [],
  };
}

export async function saveAdminTierSale(payload: Record<string, unknown>) {
  return rpc("admin_save_tier_sale", { p_payload: payload });
}

export async function saveAdminPaywallSettings(payload: Partial<AdminPaywallSettings>) {
  return rpc("admin_save_paywall_settings", { p_payload: payload });
}

export async function saveAdminStory(payload: Partial<AdminStory>) {
  return rpc("admin_save_success_story", { p_payload: payload });
}

export async function deleteAdminStory(id: string) {
  return rpc("admin_delete_success_story", { p_id: id });
}

export async function uploadStoryImage(file: File): Promise<string> {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type))
    throw new Error("صيغة الصورة غير مدعومة");
  if (file.size > 5 * 1024 * 1024) throw new Error("الصورة أكبر من 5MB");
  const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
  const path = `stories/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage
    .from(STORIES_BUCKET)
    .upload(path, file, { contentType: file.type });
  if (error) throw error;
  return path;
}

export type SubscriptionFunnel = {
  steps: { key: string; label: string; users: number }[];
  topTerm: number | null;
  topMethod: string | null;
  termChoices: Record<string, number>;
  events: Record<string, number>;
};

export async function fetchSubscriptionFunnel(days: number): Promise<SubscriptionFunnel> {
  const raw = await rpc<Record<string, unknown>>("admin_subscription_funnel", { p_days: days });
  return {
    steps: ((raw.steps as Record<string, unknown>[]) ?? []).map((s) => ({
      key: String(s.key),
      label: String(s.label),
      users: Number(s.users ?? 0),
    })),
    topTerm: raw.top_term == null ? null : Number(raw.top_term),
    topMethod: raw.top_method == null ? null : String(raw.top_method),
    termChoices: (raw.term_choices as Record<string, number>) ?? {},
    events: (raw.events as Record<string, number>) ?? {},
  };
}
