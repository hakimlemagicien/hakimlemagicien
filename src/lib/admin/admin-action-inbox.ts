/**
 * Admin action inbox — everything that needs the coach, one list, ordered by urgency.
 * Sources: admin_get_action_inbox() (activation requests, new members, paid without program,
 * expiring memberships, program reviews) + coaching inbox + support + payment exceptions.
 */
import { supabase } from "@/integrations/supabase/client";
import type { CoachingInboxRow } from "@/lib/platform/coaching-messaging";
import type { AdminSupportTicketListItem } from "@/lib/admin/admin-ops-api";
import type { AdminPaymentExceptionRow } from "@/lib/admin/admin-billing-ops-api";

export type InboxBand = "urgent" | "today" | "week";

export type ActionInboxPayload = {
  upgrade_requests: Array<{
    id: string;
    user_id: string;
    tier: "essential" | "premium" | "vip";
    months: 1 | 3 | 6;
    price_usd: number | null;
    welcome_offer: boolean;
    source: string | null;
    created_at: string;
    full_name: string | null;
    phone: string | null;
    email: string | null;
    current_tier: string | null;
  }>;
  new_members: Array<{
    user_id: string;
    full_name: string | null;
    phone: string | null;
    email: string | null;
    created_at: string;
    goal: string | null;
  }>;
  paid_without_program: Array<{
    user_id: string;
    tier: string;
    since: string;
    full_name: string | null;
    phone: string | null;
    email: string | null;
    journey_status: string | null;
    failure_code: string | null;
  }>;
  expiring_soon: Array<{
    user_id: string;
    tier: string;
    ends_at: string;
    billing_period_months: number | null;
    full_name: string | null;
    phone: string | null;
    email: string | null;
  }>;
  safety_changes?: Array<{
    assignment_id: string;
    user_id: string;
    full_name: string | null;
    program_name: string | null;
    changes: number;
    removed: number;
    injuries: string[] | null;
    created_at: string;
  }>;
  awaiting_template?: Array<{
    user_id: string;
    full_name: string | null;
    updated_at: string;
    gender: string | null;
    goal_id: string | null;
    environment: string | null;
    level: string | null;
  }>;
  program_reviews: Array<{
    id: string;
    user_id: string;
    decision_state: string;
    reason_summary: string | null;
    created_at: string;
    full_name: string | null;
  }>;
};

export const EMPTY_ACTION_INBOX: ActionInboxPayload = {
  upgrade_requests: [],
  new_members: [],
  paid_without_program: [],
  expiring_soon: [],
  program_reviews: [],
};

type Rpc = {
  rpc: (
    name: string,
    args?: Record<string, unknown>,
  ) => Promise<{ data: unknown; error: { message?: string } | null }>;
};
const db = supabase as unknown as Rpc;

export async function fetchActionInbox(): Promise<ActionInboxPayload> {
  const { data, error } = await db.rpc("admin_get_action_inbox");
  if (error) throw new Error(error.message || "action_inbox_failed");
  return { ...EMPTY_ACTION_INBOX, ...((data ?? {}) as Partial<ActionInboxPayload>) };
}

export async function resolveUpgradeRequest(id: string, status: "activated" | "dismissed") {
  const { error } = await db.rpc("admin_resolve_upgrade_request", { p_id: id, p_status: status });
  if (error) throw new Error(error.message || "resolve_failed");
}

export async function restoreInboxItem(key: string) {
  const { error } = await db.rpc("admin_restore_inbox_item", { p_key: key });
  if (error) throw new Error(error.message || "restore_failed");
}

export async function dismissInboxItem(key: string) {
  const { error } = await db.rpc("admin_dismiss_inbox_item", { p_key: key });
  if (error) throw new Error(error.message || "dismiss_failed");
}

/* ───────── presentation ───────── */

export const TIER_LABEL: Record<string, string> = {
  free: "FREE",
  essential: "PLUS",
  premium: "PRO",
  vip: "VIP",
};

export type ActionKind =
  | "activation"
  | "message"
  | "no_program"
  | "new_member"
  | "support"
  | "payment"
  | "renewal"
  | "reviews"
  | "safety"
  | "awaiting_template";

export type ActionItem = {
  id: string;
  kind: ActionKind;
  band: InboxBand;
  /** Lower = more important inside the band. */
  weight: number;
  title: string;
  reason: string;
  tier: string | null;
  at: string | null;
  clientId: string | null;
  href: string | null;
  primaryLabel: string;
  whatsapp: string | null;
  dismissKey: string | null;
  /** Only for kind = activation. */
  activation?: ActionInboxPayload["upgrade_requests"][number];
};

const TIER_WEIGHT: Record<string, number> = { vip: 0, premium: 1, essential: 2, free: 3 };

function digits(phone: string | null | undefined): string | null {
  const d = (phone ?? "").replace(/\D/g, "");
  return d.length >= 8 ? d : null;
}

export function waLink(phone: string | null | undefined, text: string): string | null {
  const d = digits(phone);
  return d ? `https://wa.me/${d}?text=${encodeURIComponent(text)}` : null;
}

function firstName(name: string | null | undefined, fallback: string) {
  return (name ?? "").trim().split(/\s+/)[0] || fallback;
}

export function buildActionItems(input: {
  inbox: ActionInboxPayload;
  messages: CoachingInboxRow[];
  support: AdminSupportTicketListItem[];
  paymentExceptions: AdminPaymentExceptionRow[];
}): ActionItem[] {
  const items: ActionItem[] = [];

  for (const r of input.inbox.upgrade_requests) {
    items.push({
      id: `act:${r.id}`,
      kind: "activation",
      band: "urgent",
      weight: TIER_WEIGHT[r.tier] ?? 3,
      title: r.full_name || r.email || "عميل",
      reason: `طلب تفعيل ${TIER_LABEL[r.tier]} · ${r.months === 1 ? "شهر واحد" : `${r.months} أشهر`}${
        r.price_usd ? ` · $${Number(r.price_usd)}` : ""
      }${r.welcome_offer ? " · عرض الترحيب" : ""}`,
      tier: r.tier,
      at: r.created_at,
      clientId: r.user_id,
      href: `/admin/clients/${r.user_id}`,
      primaryLabel: "فعّل الآن",
      whatsapp: waLink(
        r.phone,
        `مرحباً ${firstName(r.full_name, "")} 👋 وصلنا طلب تفعيل باقة ${TIER_LABEL[r.tier]}.`,
      ),
      dismissKey: null,
      activation: r,
    });
  }

  for (const m of input.messages) {
    const waiting = m.status === "waiting_for_reply" || m.unreadCount > 0;
    if (!waiting) continue;
    const tier = (m.membershipTier ?? "").toLowerCase();
    items.push({
      id: `msg:${m.id}`,
      kind: "message",
      band: tier === "vip" ? "urgent" : "today",
      weight: TIER_WEIGHT[tier] ?? 3,
      title: m.memberName,
      reason: m.unreadCount > 0 ? `${m.unreadCount} رسالة غير مقروءة` : "بانتظار ردك",
      tier: tier || null,
      at: m.lastMessageAt,
      clientId: m.memberId,
      href: `/admin/messages/${m.id}`,
      primaryLabel: "ردّ",
      whatsapp: null,
      dismissKey: null,
    });
  }

  const INJURY_AR: Record<string, string> = {
    knee: "الركبة",
    shoulder: "الكتف",
    lower_back: "أسفل الظهر",
    ankle: "الكاحل",
    elbow: "المرفق",
  };
  for (const w of input.inbox.awaiting_template ?? []) {
    items.push({
      id: `await:${w.user_id}`,
      kind: "awaiting_template",
      band: "urgent",
      weight: 0,
      title: w.full_name || "عميل",
      reason: "ينتظر قالباً — لم تحدد قالباً لهدفه بعد",
      tier: null,
      at: w.updated_at,
      clientId: w.user_id,
      href: "/admin/templates",
      primaryLabel: "حدّد القالب",
      whatsapp: null,
      dismissKey: null,
    });
  }

  for (const c of input.inbox.safety_changes ?? []) {
    const injuries = (c.injuries ?? []).map((i) => INJURY_AR[i] ?? i).join("، ");
    items.push({
      id: `safety:${c.assignment_id}`,
      kind: "safety",
      band: c.removed > 0 ? "urgent" : "today",
      weight: 1,
      title: c.full_name || "عميل",
      reason:
        `${c.changes} ${c.changes === 1 ? "تمرين استُبدل" : "تمارين استُبدلت"}` +
        (c.removed ? ` · ${c.removed} حُذف بلا بديل` : "") +
        (injuries ? ` بسبب ${injuries}` : " حسب مكان التدريب"),
      tier: null,
      at: c.created_at,
      clientId: c.user_id,
      href: `/admin/clients/${c.user_id}`,
      primaryLabel: "راجع البرنامج",
      whatsapp: null,
      dismissKey: `safety:${c.assignment_id}`,
    });
  }

  for (const p of input.paymentExceptions) {
    items.push({
      id: `pay:${p.exceptionId}`,
      kind: "payment",
      band: "urgent",
      weight: 1,
      title: p.subjectLabel || "دفعة",
      reason: p.detail || "مشكلة في دفعة تحتاج مراجعة",
      tier: null,
      at: p.occurredAt ?? null,
      clientId: null,
      href: p.href || "/admin/payments",
      primaryLabel: "مراجعة",
      whatsapp: null,
      dismissKey: null,
    });
  }

  for (const c of input.inbox.paid_without_program) {
    items.push({
      id: `noprog:${c.user_id}`,
      kind: "no_program",
      band: "today",
      weight: TIER_WEIGHT[c.tier] ?? 3,
      title: c.full_name || c.email || "عميل",
      reason:
        c.journey_status === "failed"
          ? "مشترك بلا برنامج — لم يجد النظام قالباً مناسباً"
          : "مشترك بلا برنامج تدريب نشط",
      tier: c.tier,
      at: c.since,
      clientId: c.user_id,
      href: `/admin/clients/${c.user_id}`,
      primaryLabel: "عيّن برنامجاً",
      whatsapp: waLink(
        c.phone,
        `أهلاً ${firstName(c.full_name, "")} 👋 أجهّز لك برنامجك الآن في MAAKFIT، سيكون جاهزاً خلال وقت قصير 💪`,
      ),
      dismissKey: null,
    });
  }

  for (const t of input.support) {
    if (t.status !== "received" && t.status !== "in_review") continue;
    const privacy = t.category === "privacy";
    items.push({
      id: `sup:${t.id}`,
      kind: "support",
      band: privacy ? "urgent" : "today",
      weight: 2,
      title: t.displayName || t.email || t.ticketCode,
      reason: privacy ? "طلب خصوصية" : "تذكرة دعم مفتوحة",
      tier: null,
      at: t.createdAt,
      clientId: t.userId ?? null,
      href: "/admin/support",
      primaryLabel: "فتح",
      whatsapp: null,
      dismissKey: null,
    });
  }

  for (const n of input.inbox.new_members) {
    items.push({
      id: `new:${n.user_id}`,
      kind: "new_member",
      band: "today",
      weight: 3,
      title: n.full_name || n.email || "عضو جديد",
      reason: "عضو جديد — رحّب به",
      tier: "free",
      at: n.created_at,
      clientId: n.user_id,
      href: `/admin/clients/${n.user_id}`,
      primaryLabel: "رحّب عبر واتساب",
      whatsapp: waLink(
        n.phone,
        `أهلاً ${firstName(n.full_name, "")} 👋 أنا الكوتش حكيم. برنامجك جاهز في MAAKFIT، وأنا معك خطوة بخطوة. إذا عندك أي سؤال اكتب لي هنا 💪`,
      ),
      dismissKey: `welcome:${n.user_id}`,
    });
  }

  for (const e of input.inbox.expiring_soon) {
    items.push({
      id: `ren:${e.user_id}:${e.ends_at.slice(0, 10)}`,
      kind: "renewal",
      band: "week",
      weight: TIER_WEIGHT[e.tier] ?? 3,
      title: e.full_name || e.email || "عميل",
      reason: `ينتهي اشتراك ${TIER_LABEL[e.tier] ?? e.tier} قريباً`,
      tier: e.tier,
      at: e.ends_at,
      clientId: e.user_id,
      href: `/admin/clients/${e.user_id}`,
      primaryLabel: "ذكّره بالتجديد",
      whatsapp: waLink(
        e.phone,
        `أهلاً ${firstName(e.full_name, "")} 👋 اشتراكك في MAAKFIT ينتهي قريباً. نكمل المرحلة التالية من برنامجك معاً؟`,
      ),
      dismissKey: `renewal:${e.user_id}:${e.ends_at.slice(0, 10)}`,
    });
  }

  if (input.inbox.program_reviews.length) {
    const n = input.inbox.program_reviews.length;
    items.push({
      id: "reviews",
      kind: "reviews",
      band: "week",
      weight: 5,
      title: `${n} ${n === 1 ? "برنامج يحتاج" : "برامج تحتاج"} مراجعتك`,
      reason: "اختيار تلقائي لم يجد تطابقاً كاملاً",
      tier: null,
      at: input.inbox.program_reviews[0]?.created_at ?? null,
      clientId: null,
      href: "/admin/training/reviews",
      primaryLabel: "مراجعة",
      whatsapp: null,
      dismissKey: null,
    });
  }

  const bandOrder: Record<InboxBand, number> = { urgent: 0, today: 1, week: 2 };
  return items.sort(
    (a, b) =>
      bandOrder[a.band] - bandOrder[b.band] ||
      a.weight - b.weight ||
      Date.parse(a.at ?? "") - Date.parse(b.at ?? ""),
  );
}
