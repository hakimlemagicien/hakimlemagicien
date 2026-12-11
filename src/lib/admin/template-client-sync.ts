/**
 * Push a template session edit to clients who already have the program (owner request 2026-12-11).
 * Pure helpers (no Supabase import) so the rules can be unit-tested; the RPC calls live in
 * template-client-sync-api.ts. The server (admin_program_sync_clients) re-checks every rule.
 */

export type SyncBlockedReason = "gender_mismatch" | "structure_mismatch" | "training_now";

export type SyncCandidate = {
  assignment_id: string;
  client_id: string;
  client_name: string;
  gender: string | null;
  goal: string | null;
  assignment_status: "active" | "scheduled" | string;
  assigned_at: string | null;
  starts_on: string | null;
  /** 0 = not started yet (scheduled). */
  current_week: number;
  duration_weeks: number | null;
  sessions_done: number;
  account_status: string;
  membership_active: boolean;
  /** The coach edited THIS session for this client (or an edit we cannot place). */
  custom_this_session: boolean;
  custom_other_sessions: boolean;
  safety_alternative: boolean;
  training_now: boolean;
  blocked_reason: SyncBlockedReason | null;
};

export type SyncCandidates = {
  template: { id: string; name_ar: string; version: number; updated_at: string; gender: string | null };
  day_number: number;
  clients: SyncCandidate[];
};

/** Paused account or no active membership: shown, but not ticked by default. */
export function isInactiveClient(c: SyncCandidate): boolean {
  return c.account_status !== "active" || !c.membership_active;
}

export function canSelect(c: SyncCandidate): boolean {
  return c.blocked_reason == null;
}

/**
 * Ticked by default: every client that can be updated, except those the coach edited on this session
 * (their exception is kept unless the owner ticks them) and paused / expired clients.
 */
export function defaultSelection(clients: SyncCandidate[]): Set<string> {
  return new Set(
    clients
      .filter((c) => canSelect(c) && !c.custom_this_session && !isInactiveClient(c))
      .map((c) => c.assignment_id),
  );
}

/** Ticked clients whose own edit on this session would be replaced — the owner must confirm them. */
export function customOverwrites(clients: SyncCandidate[], selected: Set<string>): SyncCandidate[] {
  return clients.filter((c) => selected.has(c.assignment_id) && c.custom_this_session);
}

export function splitSelection(clients: SyncCandidate[], selected: Set<string>) {
  const update = clients.filter((c) => selected.has(c.assignment_id) && canSelect(c));
  const keep = clients.filter((c) => !update.includes(c));
  return { update, keep };
}

export const GENDER_AR: Record<string, string> = { male: "رجل", female: "امرأة" };

export function blockedReasonAr(reason: SyncBlockedReason | null): string | null {
  switch (reason) {
    case "gender_mismatch":
      return "قالب نسائي — لا يُحدَّث إلا لامرأة";
    case "structure_mismatch":
      return "برنامجه بأيام مختلفة عن القالب — غير متوافق";
    case "training_now":
      return "يتمرّن هذه الحصة الآن — حدّثه بعد أن ينهيها";
    default:
      return null;
  }
}

export function progressAr(c: SyncCandidate): string {
  if (c.current_week <= 0) return "لم يبدأ بعد";
  const weeks = c.duration_weeks ? ` من ${c.duration_weeks}` : "";
  return `الأسبوع ${c.current_week}${weeks} · ${c.sessions_done} حصة منجزة`;
}

export function syncErrorAr(message: string): string {
  const [key, detail] = message.split(":");
  const who = detail ? ` (${detail})` : "";
  switch (key) {
    case "custom_edit_confirmation_required":
      return `أكّد أولاً استبدال التعديل الخاص${who}.`;
    case "training_now":
      return `عميل يتمرّن هذه الحصة الآن${who}. أعد المحاولة بعد أن ينهيها.`;
    case "gender_mismatch":
      return `قالب أو فيديوهات نسائية لا تُعطى لرجل${who}.`;
    case "structure_mismatch":
      return `برنامج العميل غير متوافق مع القالب${who}.`;
    case "client_not_on_template":
      return "أحد العملاء لم يعد على هذا القالب. أغلق النافذة وافتحها من جديد.";
    case "no_clients_selected":
      return "اختر عميلاً واحداً على الأقل.";
    case "program_changed_elsewhere":
      return "تغيّر القالب من مكان آخر. أغلق النافذة وافتحها من جديد.";
    case "forbidden":
    case "staff_permission_required":
      return "ليست لديك صلاحية تعديل البرامج.";
    default:
      return "تعذر تحديث العملاء. لم يتغيّر أي برنامج.";
  }
}
