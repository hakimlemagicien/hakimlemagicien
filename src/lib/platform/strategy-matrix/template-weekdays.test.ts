import assert from "node:assert/strict";
import type { ClientTrainingRuntime } from "@/lib/platform/assigned-program-api";
import { buildWeekdayPlansForAssignedRuntime } from "./calendar-runtime";
import type { ResolvedTrainingStrategy } from "./types";

// Template weekdays (owner choice 2026-12-01): sessions stay on the weekdays the coach set in the template.
const day = (n: number, title: string) => ({
  day_id: `d${n}`,
  day_number: n,
  day_type: "workout",
  title_ar: title,
  muscle_focus: null,
  estimated_minutes: 45,
  estimated_calories: null,
  exercises: [
    { id: `x${n}`, exercise_id: `e${n}`, external_id: "LE-003", name_ar: "جوبلت سكوات", sets: 3, reps_min: 8, reps_max: 12, reps_label: "8-12", rest_seconds: 90, suggested_weight_kg: null, notes_ar: null, sort_order: 0, activity_role: "MAIN_RESISTANCE" },
  ],
});

const runtime = (templateWeekdays: boolean): ClientTrainingRuntime =>
  ({
    reason: "ok",
    snapshotComplete: true,
    currentWeekNumber: 1,
    assignment: { id: "a", status: "active", name_ar: "t", starts_on: null, template_version: 1, duration_weeks: 8, days_per_week: 3, template_weekdays: templateWeekdays },
    // Coach put the sessions on Monday, Wednesday and Saturday.
    days: [day(1, "أ"), day(3, "ب"), day(6, "ج")],
  }) as unknown as ClientTrainingRuntime;

const strategy = (preferred: string[]) =>
  ({ trainingDaysPerWeek: 3, preferredTrainingDays: preferred, trainingLocation: "GYM" }) as unknown as ResolvedTrainingStrategy;

const workoutDays = (plans: Record<string, { isRestDay: boolean; muscleTitle: string }>) =>
  Object.entries(plans).filter(([, p]) => !p.isRestDay).map(([id]) => id).sort();

// 1) Coach weekdays + no client preference → Monday, Wednesday, Saturday.
assert.deepEqual(workoutDays(buildWeekdayPlansForAssignedRuntime(runtime(true), strategy([]))), ["mon", "sat", "wed"]);

// 2) The client's own days still win (coach override / preference).
assert.deepEqual(workoutDays(buildWeekdayPlansForAssignedRuntime(runtime(true), strategy(["tue", "thu", "sun"]))), ["sun", "thu", "tue"]);

// 3) Older assignments (flag off) keep the automatic days: 3 days = Monday, Wednesday, Friday.
assert.deepEqual(workoutDays(buildWeekdayPlansForAssignedRuntime(runtime(false), strategy([]))), ["fri", "mon", "wed"]);

console.log("template-weekdays.test.ts passed");
