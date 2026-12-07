/**
 * Smart rest (Training V2 phase 06, 2026-12-07): what to do in the next set of the same
 * exercise, from what the client really logged in the set just done. Recommendations
 * only — the client decides. Load steps follow the report stepper (2 kg).
 */
import type { ExerciseKindProfile } from "./exercise-kind";
import type { LoggedSet } from "./performance-feedback";

export const LOAD_STEP_KG = 2;

export type NextSetSuggestion = {
  /** Suggested load, null when the exercise uses no load or none was logged. */
  weightKg: number | null;
  weightChange: "up" | "same" | "down" | null;
  reps: number | null;
  durationSeconds: number | null;
};

function roundLoad(value: number) {
  return Math.max(0, Math.round(value / LOAD_STEP_KG) * LOAD_STEP_KG);
}

export function suggestNextSet(input: {
  kind: Pick<ExerciseKindProfile, "measure" | "requiresLoad">;
  last: LoggedSet | null;
  repsMin: number;
  repsMax: number;
  durationTarget: number | null;
  safetyFlag?: boolean;
}): NextSetSuggestion {
  const { kind, last } = input;

  if (kind.measure === "time") {
    const done = last?.durationSeconds ?? 0;
    const target = input.durationTarget ?? done;
    // Short last time or hard effort: keep the programmed time as the goal, never push past it.
    return { weightKg: null, weightChange: null, reps: null, durationSeconds: target || null };
  }

  const reps = last?.reps ?? null;
  const effort = last?.effortV2 ?? null;
  const loadKg = kind.requiresLoad ? (last?.weightKg ?? 0) : 0;

  let change: NextSetSuggestion["weightChange"] = null;
  let weight: number | null = null;
  let nextReps = input.repsMax;

  if (!last || last.skipped || reps == null) {
    return {
      weightKg: kind.requiresLoad && loadKg > 0 ? loadKg : null,
      weightChange: kind.requiresLoad && loadKg > 0 ? "same" : null,
      reps: input.repsMax,
      durationSeconds: null,
    };
  }

  const struggled = input.safetyFlag || effort === "FAILURE" || reps < input.repsMin;
  const easyTop = effort === "EASY" && reps >= input.repsMax;

  if (kind.requiresLoad && loadKg > 0) {
    if (struggled) {
      change = "down";
      weight = roundLoad(loadKg - LOAD_STEP_KG);
      nextReps = input.repsMin;
    } else if (easyTop) {
      change = "up";
      weight = roundLoad(loadKg + LOAD_STEP_KG);
      nextReps = input.repsMin;
    } else {
      change = "same";
      weight = loadKg;
      // Same load: aim for one more rep, inside the range.
      nextReps = Math.min(
        input.repsMax,
        Math.max(input.repsMin, reps + (effort === "VERY_HARD" ? 0 : 1)),
      );
    }
  } else {
    // Bodyweight: no load; reps from the last set.
    nextReps = struggled
      ? Math.max(input.repsMin, Math.min(reps, input.repsMax))
      : Math.min(input.repsMax, Math.max(input.repsMin, reps + (effort === "VERY_HARD" ? 0 : 1)));
  }

  return { weightKg: weight, weightChange: change, reps: nextReps, durationSeconds: null };
}

/** «الجولة الثانية» … for 1–10, else «الجولة 11». */
export function ordinalRoundAr(n: number): string {
  const words = [
    "",
    "الأولى",
    "الثانية",
    "الثالثة",
    "الرابعة",
    "الخامسة",
    "السادسة",
    "السابعة",
    "الثامنة",
    "التاسعة",
    "العاشرة",
  ];
  return words[n] ? `الجولة ${words[n]}` : `الجولة ${n}`;
}
