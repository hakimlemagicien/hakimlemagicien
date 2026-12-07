import type { ExerciseMediaStatus } from "@/lib/platform/exercise-media";

export type EffortLevel = "easy" | "medium" | "hard";

export type WorkoutSessionMeta = {
  points: number;
  durationMin: number;
  calories: number;
  streakDays: number;
  totalExercises: number;
};

export type WorkoutSessionExercise = {
  id: string;
  external_id: string;
  name: string;
  muscle: string;
  sets: number;
  reps: string | null;
  durationSeconds: number | null;
  restSeconds: number;
  restLabel: string;
  suggestedWeightKg: number;
  thumbnailUrl: string | null;
  /** Template media preference — FEMALE for Glute contracts; default STANDARD. */
  preferredMediaVariant?: "FEMALE" | "STANDARD";
  /** exercises.metadata (media_variants) for FEMALE resolve. */
  mediaVariantsMetadata?: Record<string, unknown> | null;

  videoStatus: ExerciseMediaStatus;
  videoPath: string | null;
  instructionsStatus: ExerciseMediaStatus;
  instructionsVideoPath: string | null;
  coachNotes: string | null;
  assignmentId?: string;
  assignmentExerciseId?: string;
  assignmentDayId?: string;
  /** From program template / snapshot — used for Client role chips. */
  activityRole?: string | null;
  activityRoleLabel?: string | null;
  /** exercises.exercise_type (strength / warmup / cardio / mobility) — Training V2 kind. */
  exerciseType?: string | null;
};

export const EFFORT_LABELS: Record<EffortLevel, string> = {
  easy: "سهل",
  medium: "متوسط",
  hard: "صعب",
};

export function formatRestTime(totalSeconds: number) {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function formatRestLabel(totalSeconds: number) {
  if (totalSeconds >= 60) {
    const max = totalSeconds + 15;
    return `${totalSeconds - 15 > 0 ? totalSeconds - 15 : totalSeconds} - ${max} ثانية`;
  }
  return `${totalSeconds} ثانية`;
}

/** Template volume strings sometimes carry English units ("40 sec", "2 min") — show Arabic units. */
export function localizeVolumeUnits(value: string): string {
  return value
    .replace(/\b(?:seconds?|secs?|s)\b\.?/gi, "ث")
    .replace(/\b(?:minutes?|mins?)\b\.?/gi, "د")
    .replace(/\breps?\b/gi, "تكرار")
    .trim();
}

/** "مجموعة واحدة" / "مجموعتان" / "3 مجموعات" … */
export function formatSetsCountAr(sets: number): string {
  if (sets === 1) return "مجموعة واحدة";
  if (sets === 2) return "مجموعتان";
  if (sets >= 3 && sets <= 10) return `${sets} مجموعات`;
  return `${sets} مجموعة`;
}

export function formatExerciseVolume(exercise: Pick<WorkoutSessionExercise, "reps" | "durationSeconds">) {
  if (exercise.reps) return localizeVolumeUnits(exercise.reps);
  if (exercise.durationSeconds) return `${exercise.durationSeconds} ث`;
  return "—";
}

/**
 * Kept as a compatibility export for older consumers. Automatic percentage
 * loading is disabled: clients record the load they actually used.
 */
export const SET_WEIGHT_INCREMENT = 0;

export const SET_REP_RANGES = [
  { min: 15, max: 20 },
  { min: 12, max: 15 },
  { min: 10, max: 12 },
  { min: 8, max: 10 },
] as const;

export type SetProgression = {
  setNumber: number;
  weightKg: number;
  reps: number;
  repsMin: number;
  repsMax: number;
};

export function getSetRepRange(setNumber: number) {
  const index = Math.min(Math.max(setNumber, 1), SET_REP_RANGES.length) - 1;
  return SET_REP_RANGES[index];
}

export function formatRepRange(range: { min: number; max: number }) {
  return `${range.min}–${range.max}`;
}

export function roundWeightKg(kg: number, step = 0.5) {
  if (kg <= 0) return 0;
  return Math.round(kg / step) * step;
}

export function formatWeightKg(kg: number) {
  if (kg <= 0) return "—";
  const rounded = roundWeightKg(kg);
  return Number.isInteger(rounded) ? `${rounded}` : rounded.toFixed(1);
}

export function getSetProgression(input: {
  setNumber: number;
  baseWeightKg: number;
  lastWeightKg?: number | null;
}): SetProgression {
  const setNumber = Math.max(1, Math.floor(input.setNumber));
  // Template/suggested loads are never a safe substitute for the client's
  // actual first-session load. Reuse only a load the client really logged.
  const fromLast =
    input.lastWeightKg != null && input.lastWeightKg > 0
      ? input.lastWeightKg
      : 0;
  const range = getSetRepRange(setNumber);

  return {
    setNumber,
    weightKg: roundWeightKg(fromLast),
    reps: range.max,
    repsMin: range.min,
    repsMax: range.max,
  };
}
