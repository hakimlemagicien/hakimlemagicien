/**
 * Owner rules (2026-12-08) for a session left open on a previous day:
 *  - ≥ 75% of the working sets done → the client trained it well: count it as COMPLETED, no reminder
 *    (covers "did everything but never pressed finish on the last exercise").
 *  - < 50% done → show a short informative note the next day.
 *  - 50%–75% → stay quiet.
 * In every case today's planned session stays exactly as planned: the previous session is never
 * offered to resume today (the client must not train two sessions back to back).
 */
export const SESSION_DONE_RATIO = 0.75;
export const SESSION_REMIND_RATIO = 0.5;
/** Reminders are only about the last couple of days, never about an old session. */
export const PREVIOUS_SESSION_LOOKBACK_DAYS = 2;

export type PreviousSessionVerdict = "auto_complete" | "remind" | "quiet";

export function sessionCompletionRatio(
  completedWorkingSets: number | null | undefined,
  prescribedWorkingSets: number | null | undefined,
): number | null {
  if (prescribedWorkingSets == null || prescribedWorkingSets <= 0) return null;
  const done = Math.max(0, completedWorkingSets ?? 0);
  return Math.min(1, done / prescribedWorkingSets);
}

export function previousSessionVerdict(ratio: number | null): PreviousSessionVerdict {
  if (ratio == null) return "quiet";
  if (ratio >= SESSION_DONE_RATIO) return "auto_complete";
  if (ratio < SESSION_REMIND_RATIO) return "remind";
  return "quiet";
}

/** Whole days between two YYYY-MM-DD keys (b − a). */
export function daysBetween(a: string, b: string): number {
  const t = (key: string) => Date.UTC(+key.slice(0, 4), +key.slice(5, 7) - 1, +key.slice(8, 10));
  return Math.round((t(b) - t(a)) / 86_400_000);
}

type SessionLike = {
  id: string;
  sessionDate: string;
  status: string;
  assignmentId: string | null;
  assignmentDayId?: string | null;
};

/** The latest earlier session of this program that was left open (not completed / cancelled). */
export function pickPreviousOpenSession<T extends SessionLike>(
  sessions: T[],
  input: { todayKey: string; assignmentId: string | null | undefined },
): T | null {
  const sameProgram = sessions.filter(
    (s) => !input.assignmentId || !s.assignmentId || s.assignmentId === input.assignmentId,
  );
  const earlier = sameProgram
    .filter((s) => s.sessionDate < input.todayKey)
    .filter((s) => daysBetween(s.sessionDate, input.todayKey) <= PREVIOUS_SESSION_LOOKBACK_DAYS)
    .sort((a, b) => (a.sessionDate < b.sessionDate ? 1 : -1));
  const latestDate = earlier[0]?.sessionDate;
  if (!latestDate) return null;
  const sameDay = earlier.filter((s) => s.sessionDate === latestDate);
  // That day already has a finished session → nothing to remind about.
  if (sameDay.some((s) => s.status === "COMPLETED")) return null;
  return (
    sameDay.find((s) => ["IN_PROGRESS", "PARTIALLY_COMPLETED", "INTERRUPTED", "READY"].includes(s.status)) ??
    null
  );
}

/**
 * Only today's own planned session may be resumed. A row dated today but belonging to another program
 * day (e.g. opened while an older build showed the wrong session) is never offered.
 */
export function isResumableToday(
  session: Pick<SessionLike, "sessionDate" | "assignmentDayId"> | null | undefined,
  input: { todayKey: string; todayProgramDayId: string | null | undefined },
): boolean {
  if (!session || session.sessionDate !== input.todayKey) return false;
  if (session.assignmentDayId && input.todayProgramDayId) {
    return session.assignmentDayId === input.todayProgramDayId;
  }
  return true;
}
