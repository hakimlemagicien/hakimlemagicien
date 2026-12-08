/**
 * Session tools (owner request 2026-12-09): swap / skip an exercise inside the session,
 * the dynamic "sets left" count, the RTL progress bar and in-session hydration.
 * Pure helpers only — the player hook and the components call these.
 */

export type SlotProgress = {
  completedSets: number;
  status: "active" | "done" | "pending";
  /** The client skipped this exercise: finished for the flow, but not completed. */
  skipped?: boolean;
};

/** Finished for the flow = all sets done, or skipped. */
export function isSlotClosed(item: SlotProgress | undefined, sets: number): boolean {
  if (!item) return false;
  return item.skipped === true || item.status === "done" || item.completedSets >= sets;
}

/**
 * Next exercise that still has sets to do: first after `from`, then wrap to earlier ones
 * (an exercise the client jumped over). -1 when every exercise is done or skipped.
 */
export function nextOpenIndex(progress: SlotProgress[], sets: number[], from: number): number {
  const count = sets.length;
  for (let step = 1; step <= count; step += 1) {
    const index = (from + step) % count;
    if (index === from) break;
    if (!isSlotClosed(progress[index], sets[index] ?? 0)) return index;
  }
  return -1;
}

/** Sets still to do for the current exercise (4 → 3 → 2 → 1 → 0). */
export function remainingSets(totalSets: number, completedSets: number): number {
  return Math.max(0, Math.max(0, totalSets) - Math.max(0, completedSets));
}

export type ProgressSegment = {
  /** 0..1 of the segment filled in orange. */
  fill: number;
  state: "done" | "skipped" | "current" | "todo";
};

/**
 * One segment per exercise, in session order (the bar renders them right → left).
 * Done = full, current = share of its sets done, skipped = marked apart, upcoming = empty.
 */
export function progressSegments(
  progress: SlotProgress[],
  sets: number[],
  currentIndex: number,
): ProgressSegment[] {
  return sets.map((total, index) => {
    const item = progress[index];
    if (item?.skipped) return { fill: 0, state: "skipped" };
    const safeTotal = Math.max(1, total);
    const done = Math.min(item?.completedSets ?? 0, safeTotal);
    if (item?.status === "done" || done >= safeTotal) return { fill: 1, state: "done" };
    if (index === currentIndex) return { fill: done / safeTotal, state: "current" };
    return { fill: 0, state: "todo" };
  });
}

/** Set-log rows of one slot: by assignment exercise when the row has it, else by exercise. */
export function rowBelongsToSlot(
  row: { exercise_external_id: string; assignment_exercise_id?: string | null },
  slot: { external_id: string; assignmentExerciseId?: string },
): boolean {
  if (row.assignment_exercise_id && slot.assignmentExerciseId) {
    return row.assignment_exercise_id === slot.assignmentExerciseId;
  }
  return row.exercise_external_id === slot.external_id;
}

// ---------------------------------------------------------------------------------------
// Swap candidates
// ---------------------------------------------------------------------------------------

export type SwapCandidateRow = {
  id: string;
  external_id: string;
  name_ar: string;
  exercise_type: string | null;
  substitution_group: string | null;
  primary_movement_role: string | null;
  primary_muscle_canonical: string | null;
  muscle_group_id: string | null;
  location_compatibility: string[] | null;
  video_status: string | null;
  sort_order: number | null;
  /** FEMALE media variant ready (women's programs only show these). */
  hasFemaleVideo: boolean;
};

/**
 * Library exercises whose standard video shows a woman (visual check of the whole Production
 * library, 2026-12-09). Never offered to men; offered to women like a female variant.
 */
export const WOMAN_MEDIA_EXERCISES = new Set([
  "AB-021",
  "AB-031",
  "AB-033",
  "BA-005",
  "BA-014",
  "GL-001",
  "GL-002",
  "GL-003",
  "GL-007",
  "GL-009",
  "GL-010",
  "GL-014",
  "GL-021",
  "GL-026",
  "GL-027",
  "GL-028",
  "GL-029",
  "GL-030",
  "GL-031",
  "GL-032",
  "GL-033",
  "GL-034",
  "GL-035",
  "GL-036",
  "GL-037",
  "GL-038",
  "GL-039",
  "GL-040",
  "GL-041",
  "GL-042",
  "GL-043",
  "GL-044",
  "GL-045",
  "LE-006",
  "LE-016",
  "LE-049",
  "LE-059",
  "LE-060",
  "LE-061",
  "LE-062",
  "LE-063",
  "LE-064",
  "MO-005",
  "MO-016",
  "MO-017",
  "MO-018",
  "MO-029",
  "MO-030",
  "MO-031",
  "WU-008",
  "WU-009",
  "WU-017",
]);

export type SwapAudience = "male" | "female";

/** «ديدليفت تقليدي» → «ديدليفت» (half the library has no V2 grouping yet). */
export function nameStem(nameAr: string): string | null {
  const stem = nameAr.trim().split(/\s+/)[0] ?? "";
  return stem.length >= 3 ? stem : null;
}

function sameMuscle(a: SwapCandidateRow, b: SwapCandidateRow): boolean {
  if (a.primary_muscle_canonical && b.primary_muscle_canonical) {
    return a.primary_muscle_canonical === b.primary_muscle_canonical;
  }
  if (a.muscle_group_id && b.muscle_group_id) return a.muscle_group_id === b.muscle_group_id;
  return false;
}

/** Lower = closer. null = not a valid alternative. Same order as the admin quick edit. */
export function swapRank(current: SwapCandidateRow, candidate: SwapCandidateRow): number | null {
  const stem = nameStem(current.name_ar);
  if (current.substitution_group && candidate.substitution_group === current.substitution_group)
    return 0;
  if (stem && candidate.name_ar.startsWith(stem) && sameMuscle(current, candidate)) return 1;
  const role = current.primary_movement_role;
  if (role && candidate.primary_movement_role === role) {
    return candidate.primary_muscle_canonical === current.primary_muscle_canonical ? 2 : 3;
  }
  if (sameMuscle(current, candidate)) return 4;
  return null;
}

/** Where the client trains, read from the session itself: all home-compatible → HOME. */
export function sessionEnvironment(locations: (string[] | null)[]): "HOME" | "GYM" {
  const known = locations.filter(
    (value): value is string[] => Array.isArray(value) && value.length > 0,
  );
  if (
    known.length > 0 &&
    known.every((value) => value.includes("HOME") || value.includes("NO_EQUIPMENT"))
  ) {
    return "HOME";
  }
  return "GYM";
}

export function rankSwapCandidates(input: {
  current: SwapCandidateRow;
  candidates: SwapCandidateRow[];
  /** Exercises already in today's session (never offered twice). */
  sessionExternalIds: string[];
  environment: "HOME" | "GYM";
  audience: SwapAudience;
  limit?: number;
}): SwapCandidateRow[] {
  const { current, environment, audience } = input;
  const inSession = new Set(input.sessionExternalIds);
  const isStrength =
    (current.exercise_type ?? "strength") === "strength" &&
    !["MOBILITY", "WARMUP"].includes(current.primary_movement_role ?? "");
  return input.candidates
    .filter((row) => row.id !== current.id && !inSession.has(row.external_id))
    .filter((row) => row.video_status === "ready")
    .filter((row) => !current.exercise_type || row.exercise_type === current.exercise_type)
    .filter(
      (row) => !isStrength || !["MOBILITY", "WARMUP"].includes(row.primary_movement_role ?? ""),
    )
    .filter((row) => {
      const places = row.location_compatibility ?? [];
      if (environment === "HOME") return places.includes("HOME") || places.includes("NO_EQUIPMENT");
      return places.length === 0 || places.includes("GYM");
    })
    .filter((row) =>
      audience === "female"
        ? row.hasFemaleVideo || WOMAN_MEDIA_EXERCISES.has(row.external_id)
        : !WOMAN_MEDIA_EXERCISES.has(row.external_id),
    )
    .map((row) => ({ row, rank: swapRank(current, row) }))
    .filter((item): item is { row: SwapCandidateRow; rank: number } => item.rank !== null)
    .sort((a, b) => a.rank - b.rank || (a.row.sort_order ?? 0) - (b.row.sort_order ?? 0))
    .slice(0, input.limit ?? 6)
    .map((item) => item.row);
}

// ---------------------------------------------------------------------------------------
// Hydration during the session
// ---------------------------------------------------------------------------------------

export const SESSION_WATER_STEP_ML = 250;
const WORK_SECONDS_PER_SET = 40;

/** Planned length of the session from its own sets and rests (minutes, at least 15). */
export function plannedSessionMinutes(exercises: { sets: number; restSeconds: number }[]): number {
  const seconds = exercises.reduce(
    (sum, item) =>
      sum + Math.max(0, item.sets) * (WORK_SECONDS_PER_SET + Math.max(0, item.restSeconds)),
    0,
  );
  return Math.max(15, Math.round(seconds / 60));
}

/**
 * Water to drink during this session: about 0.7 L per hour of training, 400–1200 ml,
 * never more than what is left of the client's daily goal (at least one glass).
 */
export function sessionWaterTargetMl(input: {
  plannedMinutes: number;
  dailyGoalMl: number;
  dailyTotalMl: number;
  sessionMl: number;
}): number {
  const byTime = Math.round(((input.plannedMinutes / 60) * 700) / 50) * 50;
  const target = Math.min(1200, Math.max(400, byTime));
  const dailyLeft = input.dailyGoalMl - (input.dailyTotalMl - input.sessionMl);
  return Math.max(SESSION_WATER_STEP_ML, Math.min(target, dailyLeft > 0 ? dailyLeft : target));
}

export const HYDRATION_NUDGE_GAP_MS = 10 * 60 * 1000;
const HYDRATION_GRACE_MS = 8 * 60 * 1000;

export type HydrationNudge = {
  /** Behind the session's pace: the bottle shakes gently. */
  behind: boolean;
  /** Show the bottom notice this time (never more than once every 10 minutes). */
  showNotice: boolean;
  message: string | null;
};

export function hydrationNudge(input: {
  sessionMl: number;
  targetMl: number;
  elapsedMs: number;
  plannedMs: number;
  dailyGoalReached: boolean;
  lastNoticeAt: number | null;
  now: number;
}): HydrationNudge {
  const quiet = { behind: false, showNotice: false, message: null };
  if (input.dailyGoalReached || input.sessionMl >= input.targetMl) return quiet;
  if (input.elapsedMs < HYDRATION_GRACE_MS) return quiet;
  const share = input.plannedMs > 0 ? Math.min(1, input.elapsedMs / input.plannedMs) : 1;
  const deficit = input.targetMl * share - input.sessionMl;
  if (deficit < 200) return quiet;
  const showNotice =
    input.lastNoticeAt == null || input.now - input.lastNoticeAt >= HYDRATION_NUDGE_GAP_MS;
  const message =
    input.sessionMl === 0
      ? "حان وقت شرب بعض الماء 💧"
      : deficit >= 400
        ? "لم تسجل كمية كافية من الماء حتى الآن. إذا كنت قد شربت بالفعل، حدّث الكمية المسجلة."
        : "حافظ على ترطيب جسمك أثناء الحصة.";
  return { behind: true, showNotice, message };
}

// ---------------------------------------------------------------------------------------
// Skip reasons (2026-12-09)
// ---------------------------------------------------------------------------------------

export const SKIP_REASONS = [
  { key: "equipment", labelAr: "المعدات غير متوفرة" },
  { key: "pain", labelAr: "أشعر بألم أو انزعاج" },
  { key: "too_hard", labelAr: "التمرين صعب بالنسبة لي" },
  { key: "no_time", labelAr: "ليس لدي وقت كافٍ" },
  { key: "other", labelAr: "سبب آخر" },
] as const;

export type SkipReasonKey = (typeof SKIP_REASONS)[number]["key"];

/** Text saved in the skipped sets' notes (the session log): «تخطي: …». */
export function skipReasonNote(key: SkipReasonKey, otherText?: string): string {
  const label = SKIP_REASONS.find((item) => item.key === key)?.labelAr ?? "سبب آخر";
  const extra = key === "other" ? (otherText ?? "").trim().slice(0, 140) : "";
  return extra ? `تخطي: ${label} — ${extra}` : `تخطي: ${label}`;
}

// ---------------------------------------------------------------------------------------
// «أدائي السابق» (2026-12-09)
// ---------------------------------------------------------------------------------------

export type HistoryRow = {
  sessionDate: string;
  setNumber: number;
  setType: string | null;
  actualLoad: number | null;
  actualReps: number | null;
  actualDurationSeconds?: number | null;
  skipped: boolean;
  setCompleted: boolean | null;
};

export type HistoryMeasure = "load" | "reps" | "time";

export type HistorySession = {
  date: string;
  sets: { setNumber: number; load: number | null; reps: number | null; seconds: number | null }[];
  /** Best value of the session for the chart (load, reps or seconds). */
  top: number;
};

export type ExerciseHistorySummary = {
  measure: HistoryMeasure;
  last: HistorySession | null;
  best: { value: number; reps: number | null; date: string } | null;
  /** Oldest → newest, at most 8 sessions. */
  trend: { date: string; value: number }[];
  /** Last session's top minus the first one in the trend (same unit as the measure). */
  change: number | null;
};

/** Real logged working sets only, grouped by day; today's session is left out (it is the one running). */
export function summarizeExerciseHistory(
  rows: HistoryRow[],
  input: { today: string; timed: boolean },
): ExerciseHistorySummary {
  const working = rows.filter(
    (row) =>
      !row.skipped &&
      row.setCompleted !== false &&
      (row.setType == null || row.setType === "WORKING" || row.setType === "WARMUP") &&
      row.sessionDate &&
      row.sessionDate < input.today,
  );
  const hasLoad = !input.timed && working.some((row) => (row.actualLoad ?? 0) > 0);
  const measure: HistoryMeasure = input.timed ? "time" : hasLoad ? "load" : "reps";
  const valueOf = (row: HistoryRow) =>
    measure === "load"
      ? (row.actualLoad ?? 0)
      : measure === "time"
        ? (row.actualDurationSeconds ?? 0)
        : (row.actualReps ?? 0);

  const byDate = new Map<string, HistoryRow[]>();
  for (const row of working)
    byDate.set(row.sessionDate, [...(byDate.get(row.sessionDate) ?? []), row]);
  const sessions: HistorySession[] = [...byDate.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([date, list]) => ({
      date,
      sets: list
        .sort((a, b) => a.setNumber - b.setNumber)
        .map((row) => ({
          setNumber: row.setNumber,
          load: row.actualLoad,
          reps: row.actualReps,
          seconds: row.actualDurationSeconds ?? null,
        })),
      top: Math.max(0, ...list.map(valueOf)),
    }))
    .filter((session) => session.top > 0);

  let best: ExerciseHistorySummary["best"] = null;
  for (const row of working) {
    const value = valueOf(row);
    if (value <= 0) continue;
    if (
      !best ||
      value > best.value ||
      (value === best.value && (row.actualReps ?? 0) > (best.reps ?? 0))
    ) {
      best = { value, reps: row.actualReps, date: row.sessionDate };
    }
  }
  const trend = sessions.slice(-8).map((session) => ({ date: session.date, value: session.top }));
  const change = trend.length >= 2 ? trend[trend.length - 1]!.value - trend[0]!.value : null;
  return { measure, last: sessions.at(-1) ?? null, best, trend, change };
}
