/**
 * Exercise kind (Training V2 phase 3, 2026-12-07). No new classification: the kind is read
 * from what the exercise library already stores (exercise_type, is_bodyweight,
 * prescription_mode, loading_type, conditioning_class) plus the exercise's role in the
 * program and its time label. The kind decides what the screen shows and what the
 * client logs (load, reps or time).
 */
import { parseTimedVolume } from "./timed-exercise";

export type ExerciseKind =
  | "weighted"
  | "bodyweight"
  | "warmup"
  | "cardio"
  | "isometric"
  | "mobility";
export type ExerciseMeasure = "reps" | "time";

export const EXERCISE_KIND_LABELS: Record<ExerciseKind, string> = {
  weighted: "مقاومة بالأوزان",
  bodyweight: "مقاومة بوزن الجسم",
  warmup: "إحماء",
  cardio: "كارديو",
  isometric: "ثبات عضلي",
  mobility: "إطالة ومرونة",
};

export type ExerciseKindInput = {
  exerciseType?: string | null;
  activityRole?: string | null;
  prescriptionMode?: string | null;
  isBodyweight?: boolean | null;
  loadingType?: string | null;
  conditioningClass?: string | null;
  reps?: string | null;
  durationSeconds?: number | null;
};

export type ExerciseKindProfile = {
  kind: ExerciseKind;
  label: string;
  measure: ExerciseMeasure;
  /** Ask for the load used (only weighted resistance). */
  requiresLoad: boolean;
};

const TIME_MODES = new Set(["DURATION", "INTERVAL", "DISTANCE"]);
const BODYWEIGHT_LOADING = new Set(["BODYWEIGHT", "NONE"]);

/**
 * What the client measures. The coach's program wins: a time label ("5 min") means time,
 * a number ("10", "8-12") means reps — even if the library row says DURATION. Only when
 * the program gives nothing do we fall back to the library's prescription mode.
 */
function resolveMeasure(input: ExerciseKindInput): ExerciseMeasure {
  if (parseTimedVolume(input.reps)) return "time";
  if (input.reps && /\d/.test(input.reps)) return "reps";
  if (input.prescriptionMode && TIME_MODES.has(input.prescriptionMode)) return "time";
  if (input.durationSeconds) return "time";
  return "reps";
}

export function resolveExerciseKind(input: ExerciseKindInput): ExerciseKindProfile {
  const type = (input.exerciseType ?? "").toLowerCase();
  const role = (input.activityRole ?? "").toUpperCase();
  const measure = resolveMeasure(input);
  const loadFree =
    input.isBodyweight === true ||
    (input.loadingType != null && BODYWEIGHT_LOADING.has(input.loadingType.toUpperCase()));

  let kind: ExerciseKind;
  if (type === "warmup" || role.includes("WARM_UP") || role.includes("WARMUP")) kind = "warmup";
  else if (type === "cardio" || Boolean(input.conditioningClass)) kind = "cardio";
  else if (type === "mobility" || role.includes("COOL_DOWN") || role.includes("MOBILITY")) {
    kind = "mobility";
  } else if (measure === "time") kind = "isometric";
  else if (loadFree) kind = "bodyweight";
  else kind = "weighted";

  return {
    kind,
    label: EXERCISE_KIND_LABELS[kind],
    measure,
    requiresLoad: kind === "weighted",
  };
}
