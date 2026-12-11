/**
 * Client page activity timeline: turns audit events into short human Arabic sentences.
 * Never shows raw codes (event types, `admin_override`, ids). Unknown events fall back to the
 * shared audit label, then to a neutral sentence.
 */
import type { AdminAuditEvent } from "@/lib/admin/admin-audit-api";
import { formatAuditEventLabel } from "@/lib/admin/admin-dashboard-present";
import { adminTrainingGoalLabel } from "@/lib/admin/admin-client-goal";
import { formatAdminDate } from "@/lib/admin/admin-status";
import { INTAKE_ENVIRONMENT_LABELS_AR, INTAKE_INJURY_LABELS_AR } from "@/lib/admin/client-intake";

export type ClientActivityKind = "membership" | "payment" | "training" | "nutrition" | "profile" | "other";

export type ClientActivityView = {
  title: string;
  detail: string | null;
  actor: string;
  kind: ClientActivityKind;
};

function s(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function n(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function planAr(tier: unknown): string {
  const t = String(tier ?? "").toLowerCase();
  if (t === "premium") return "PRO";
  if (t === "essential") return "PLUS";
  if (t === "vip") return "VIP";
  if (t === "free") return "المجانية";
  return "العضوية";
}

function months(value: unknown): string | null {
  const m = n(value);
  if (m == null) return null;
  return m === 1 ? "شهر واحد" : `${m} أشهر`;
}

function money(amount: unknown): string | null {
  const a = n(amount);
  return a == null ? null : `$${Number(a.toFixed(2))}`;
}

const SIMPLE: Record<string, { title: string; kind: ClientActivityKind }> = {
  client_program_assigned: { title: "تم تعيين برنامج تدريب", kind: "training" },
  client_program_replaced: { title: "تم استبدال برنامج التدريب", kind: "training" },
  client_program_ended: { title: "تم إنهاء برنامج التدريب", kind: "training" },
  client_program_template_synced: { title: "تم تحديث البرنامج من القالب", kind: "training" },
  client_program_exercise_quick_replaced: { title: "تم تبديل تمرين في البرنامج", kind: "training" },
  client_progression_strategy_updated: { title: "تم تغيير طريقة تطوّر البرنامج", kind: "training" },
  client_nutrition_assigned: { title: "تم تعيين خطة تغذية", kind: "nutrition" },
  client_nutrition_auto_assigned: { title: "تم تعيين خطة تغذية تلقائياً", kind: "nutrition" },
  client_nutrition_profile_inputs_updated: { title: "تم تعديل بيانات الجسم والنشاط", kind: "profile" },
  client_nutrition_allergy_updated: { title: "تم تعديل الحساسية الغذائية", kind: "nutrition" },
  payment_request_created: { title: "أنشأ العميل طلب دفع", kind: "payment" },
  payment_request_submitted: { title: "أرسل العميل إثبات الدفع", kind: "payment" },
  payment_request_approved: { title: "تم قبول الدفع", kind: "payment" },
  payment_request_rejected: { title: "تم رفض طلب الدفع", kind: "payment" },
  payment_request_cancelled_by_client: { title: "ألغى العميل طلب الدفع", kind: "payment" },
  checkout_consent: { title: "وافق العميل على شروط الاشتراك", kind: "payment" },
  subscription_activated: { title: "تم تفعيل الاشتراك", kind: "membership" },
  subscription_cancel_requested: { title: "طلب العميل إلغاء التجديد", kind: "membership" },
  client_account_status_changed: { title: "تم تغيير حالة الحساب", kind: "profile" },
};

export function describeClientActivity(event: AdminAuditEvent): ClientActivityView {
  const m = event.metadata ?? {};
  const isSelf = event.actorId != null && event.actorId === event.subjectUserId;
  const actor = !event.actorId ? "النظام" : isSelf ? "العميل" : "المدرب";
  const type = event.eventType;

  if (type === "membership_admin_override") {
    const ends = s(m.after_ends_at);
    return {
      title: `تم تفعيل عضوية ${planAr(m.after_tier)}`,
      detail: [ends ? `حتى ${formatAdminDate(ends)}` : null, s(m.reason)].filter(Boolean).join(" · ") || null,
      actor: "المدرب",
      kind: "membership",
    };
  }
  if (type === "membership_activated_from_payment") {
    const ends = s(m.ends_at);
    return {
      title: m.renewal ? `تم تجديد عضوية ${planAr(m.after_tier)}` : `تم تفعيل عضوية ${planAr(m.after_tier)} بعد الدفع`,
      detail: ends ? `حتى ${formatAdminDate(ends)}` : null,
      actor,
      kind: "membership",
    };
  }
  if (type === "client_training_goal_updated") {
    return {
      title: "تم تغيير الهدف",
      detail: [
        `${adminTrainingGoalLabel(s(m.before))} ← ${adminTrainingGoalLabel(s(m.after))}`,
        s(m.reason),
      ]
        .filter(Boolean)
        .join(" · "),
      actor,
      kind: "profile",
    };
  }
  if (type === "client_intake_updated") {
    const after = (m.after ?? {}) as Record<string, unknown>;
    const parts: string[] = [];
    const env = s(after.trainingEnvironment) as keyof typeof INTAKE_ENVIRONMENT_LABELS_AR | null;
    if (env && INTAKE_ENVIRONMENT_LABELS_AR[env]) parts.push(`المكان: ${INTAKE_ENVIRONMENT_LABELS_AR[env]}`);
    if (n(after.trainingDaysPerWeek) != null) parts.push(`${after.trainingDaysPerWeek} أيام`);
    if (Array.isArray(after.injuryIds)) {
      const list = (after.injuryIds as string[]).filter((id) => id !== "none");
      parts.push(list.length ? `إصابات: ${list.map((id) => INTAKE_INJURY_LABELS_AR[id] ?? id).join("، ")}` : "بدون إصابات");
    }
    if ("targetWeightKg" in after) parts.push(after.targetWeightKg == null ? "حُذف الوزن المستهدف" : `الوزن المستهدف ${after.targetWeightKg} كجم`);
    if ("challengeId" in after) parts.push("تعديل التحدي");
    if (s(m.reason)) parts.push(s(m.reason) as string);
    return { title: "تم تعديل بيانات التدريب", detail: parts.join(" · ") || null, actor, kind: "profile" };
  }

  const simple = SIMPLE[type];
  if (simple) {
    let detail: string | null = null;
    if (type.startsWith("payment_request_") || type === "checkout_consent") {
      detail =
        [planAr(m.tier ?? m.plan), months(m.term_months ?? m.period), money(m.amount)]
          .filter((x) => x && x !== "العضوية")
          .join(" · ") || null;
      if (type === "payment_request_rejected" && s(m.note)) detail = [detail, s(m.note)].filter(Boolean).join(" · ");
    } else if (type === "subscription_activated") {
      detail = [planAr(m.tier), months(m.term_months)].filter(Boolean).join(" · ");
    } else if (s(m.reason)) {
      detail = s(m.reason);
    }
    return { title: simple.title, detail, actor, kind: simple.kind };
  }

  const fallback = formatAuditEventLabel(event);
  return { title: fallback === "حدث تشغيلي مسجّل" ? "تحديث على حساب العميل" : fallback, detail: null, actor, kind: "other" };
}
