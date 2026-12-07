import assert from "node:assert/strict";
import {
  formatClock,
  formatDurationAr,
  isTimedPrescription,
  parseTimedVolume,
  timedTargetSeconds,
} from "./timed-exercise";
import { workoutModeHidesNav } from "./workout-mode";
import { wordForSecond } from "./workout-voice";
import { fillMotivationName, fallbackMotivation, motivationGoalFamily } from "../coach-motivation";
import { reportCoachMessage, restRemainingAfterReport } from "./set-report-coach";

// Timed labels from the programs
assert.deepEqual(parseTimedVolume("5 min"), { minSeconds: 300, maxSeconds: 300 });
assert.deepEqual(parseTimedVolume("30-45 sec"), { minSeconds: 30, maxSeconds: 45 });
assert.deepEqual(parseTimedVolume("45 ث"), { minSeconds: 45, maxSeconds: 45 });
assert.deepEqual(parseTimedVolume("٣ د"), { minSeconds: 180, maxSeconds: 180 });
assert.equal(parseTimedVolume("8-12"), null);
assert.equal(parseTimedVolume("5-15"), null);
assert.equal(parseTimedVolume(null), null);

// Treadmill with no prescription mode is timed; reps exercises are not
assert.equal(isTimedPrescription({ prescriptionMode: null, reps: "5 min" }), true);
assert.equal(isTimedPrescription({ prescriptionMode: "DURATION", reps: "30-45 sec" }), true);
assert.equal(isTimedPrescription({ prescriptionMode: "REPS", reps: "8-12" }), false);
assert.equal(
  isTimedPrescription({ prescriptionMode: null, reps: null, durationSeconds: 40 }),
  true,
);
assert.equal(timedTargetSeconds({ reps: "5 min" }), 300);
assert.equal(timedTargetSeconds({ reps: "30-45 sec" }), 45);
assert.equal(timedTargetSeconds({ reps: null, durationSeconds: 40 }), 40);

assert.equal(formatClock(300), "5:00");
assert.equal(formatClock(45), "0:45");
assert.equal(formatDurationAr(300), "5 د");
assert.equal(formatDurationAr(30, 45), "30–45 ث");
assert.equal(formatDurationAr(90), "1:30 د");

// Workout mode hides the nav only while open and not minimized
assert.equal(workoutModeHidesNav({ active: true, minimized: false }), true);
assert.equal(workoutModeHidesNav({ active: true, minimized: true }), false);
assert.equal(workoutModeHidesNav({ active: false, minimized: false }), false);

assert.equal(wordForSecond(3), "three");
assert.equal(wordForSecond(1), "one");
assert.equal(wordForSecond(4), null);

// Motivation
assert.equal(motivationGoalFamily("muscle"), "muscle");
assert.equal(motivationGoalFamily("gain"), "muscle");
assert.equal(motivationGoalFamily("glutes"), "glutes");
assert.equal(motivationGoalFamily("waist"), "shape");
assert.equal(motivationGoalFamily("unknown"), null);
assert.equal(
  fillMotivationName("هل أنت مستعد يا {name}؟ لنبدأ!", "ياسين تجريبي"),
  "هل أنت مستعد يا ياسين؟ لنبدأ!",
);
assert.equal(fillMotivationName("هل أنت مستعد يا {name}؟ لنبدأ!", null), "هل أنت مستعد؟ لنبدأ!");
assert.equal(fillMotivationName("{name}، البداية هي أصعب خطوة.", ""), "البداية هي أصعب خطوة.");
assert.ok(fallbackMotivation("female", "سارة").includes("مستعدة"));

// Rest counts while the report is filled: 180 s rest, 20 s in the report → 160 s left
const restStart = Date.parse("2026-12-07T10:00:00Z");
assert.equal(restRemainingAfterReport(180, restStart, restStart + 20_000), 160);
assert.equal(restRemainingAfterReport(60, restStart, restStart + 90_000), 0);

// Coach bubble in the report: first report explains, skipped → reminder, better → congrats
const first = reportCoachMessage({
  name: "خالد",
  gender: "male",
  reportIndex: 0,
  previousSkipped: false,
  trend: "same",
});
assert.ok(first.text.includes("خالد"));
assert.equal(first.kind, "intro");
const reminder = reportCoachMessage({
  name: "خالد",
  gender: "male",
  reportIndex: 3,
  previousSkipped: true,
  trend: "same",
});
assert.equal(reminder.kind, "reminder");
const up = reportCoachMessage({
  name: "خالد",
  gender: "male",
  reportIndex: 2,
  previousSkipped: false,
  trend: "up",
});
assert.equal(up.kind, "congrats");
const down = reportCoachMessage({
  name: "سارة",
  gender: "female",
  reportIndex: 2,
  previousSkipped: false,
  trend: "down",
});
assert.equal(down.kind, "encourage");
const plain = reportCoachMessage({
  name: "خالد",
  gender: "male",
  reportIndex: 2,
  previousSkipped: false,
  trend: "same",
});
assert.equal(plain.kind, "none");

console.log("training-v2-session tests passed");

// ── Phase 3: exercise kind from the library's own fields ──
import { resolveExerciseKind } from "./exercise-kind";
import {
  evaluateSetPerformance,
  fillPerformanceMessage,
  pickPerformanceMessage,
  formatDurationWordsAr,
} from "./performance-feedback";

const treadmill = resolveExerciseKind({
  exerciseType: "cardio",
  activityRole: "GENERAL_WARM_UP",
  reps: "5 min",
});
assert.equal(treadmill.kind, "warmup");
assert.equal(treadmill.measure, "time");
assert.equal(treadmill.requiresLoad, false);
assert.equal(resolveExerciseKind({ exerciseType: "cardio", reps: "20 min" }).kind, "cardio");
const bench = resolveExerciseKind({
  exerciseType: "strength",
  prescriptionMode: "REPS",
  isBodyweight: false,
  loadingType: "SMITH_MACHINE",
  reps: "8-12",
});
assert.deepEqual([bench.kind, bench.measure, bench.requiresLoad], ["weighted", "reps", true]);
const pushup = resolveExerciseKind({
  exerciseType: "strength",
  prescriptionMode: "REPS",
  isBodyweight: true,
  loadingType: "BODYWEIGHT",
  reps: "5-15",
});
assert.deepEqual([pushup.kind, pushup.measure, pushup.requiresLoad], ["bodyweight", "reps", false]);
const plank = resolveExerciseKind({
  exerciseType: "strength",
  prescriptionMode: "DURATION",
  isBodyweight: true,
  reps: "30-45 sec",
});
assert.deepEqual([plank.kind, plank.measure], ["isometric", "time"]);
assert.equal(resolveExerciseKind({ exerciseType: "mobility", reps: "30 sec" }).kind, "mobility");
assert.equal(resolveExerciseKind({ exerciseType: "mobility", reps: "30 sec" }).measure, "time");
assert.equal(resolveExerciseKind({ exerciseType: "warmup", reps: "10" }).measure, "reps");

// ── Phase 5: evaluation never praises progress that did not happen ──
const weighted = { measure: "reps" as const, requiresLoad: true };
const base = {
  kind: weighted,
  repsMin: 8,
  repsMax: 12,
  durationMin: null,
  durationTarget: null,
  safetyFlag: false,
};
assert.equal(
  evaluateSetPerformance({
    ...base,
    current: { reps: 12, weightKg: 40, effortV2: "IDEAL" },
    previous: { reps: 10, weightKg: 40 },
  }).category,
  "improved_reps",
);
assert.equal(
  evaluateSetPerformance({
    ...base,
    current: { reps: 10, weightKg: 42, effortV2: "IDEAL" },
    previous: { reps: 10, weightKg: 40 },
  }).delta,
  "+2 كغ",
);
assert.equal(
  evaluateSetPerformance({
    ...base,
    current: { reps: 10, weightKg: 40, effortV2: "IDEAL" },
    previous: { reps: 12, weightKg: 40 },
  }).category,
  "good",
);
assert.equal(
  evaluateSetPerformance({
    ...base,
    current: { reps: 12, weightKg: 40, effortV2: "IDEAL" },
    previous: null,
  }).category,
  "top_range",
);
assert.equal(
  evaluateSetPerformance({
    ...base,
    current: { reps: 12, weightKg: 40, effortV2: "EASY" },
    previous: null,
  }).category,
  "too_easy",
);
assert.equal(
  evaluateSetPerformance({
    ...base,
    kind: { measure: "reps", requiresLoad: false },
    current: { reps: 15, effortV2: "EASY" },
    previous: null,
    repsMax: 15,
  }).category,
  "bodyweight_easy",
);
assert.equal(
  evaluateSetPerformance({
    ...base,
    current: { reps: 9, weightKg: 40, effortV2: "VERY_HARD" },
    previous: null,
  }).category,
  "hard_ok",
);
assert.equal(
  evaluateSetPerformance({
    ...base,
    current: { reps: 6, weightKg: 40, effortV2: "IDEAL" },
    previous: { reps: 10, weightKg: 40 },
  }).category,
  "low_reps",
);
assert.equal(
  evaluateSetPerformance({
    ...base,
    current: { reps: 6, weightKg: 40, effortV2: "FAILURE" },
    previous: null,
  }).category,
  "failed",
);
assert.equal(
  evaluateSetPerformance({
    ...base,
    safetyFlag: true,
    current: { reps: 12, weightKg: 50, effortV2: "IDEAL" },
    previous: { reps: 10, weightKg: 40 },
  }).category,
  "pain",
);
const timedBase = {
  kind: { measure: "time" as const, requiresLoad: false },
  repsMin: 0,
  repsMax: 0,
  durationMin: 30,
  durationTarget: 45,
  safetyFlag: false,
};
assert.equal(
  evaluateSetPerformance({ ...timedBase, current: { durationSeconds: 45 }, previous: null })
    .category,
  "timed_full",
);
assert.equal(
  evaluateSetPerformance({ ...timedBase, current: { durationSeconds: 60 }, previous: null })
    .category,
  "timed_more",
);
assert.equal(
  evaluateSetPerformance({ ...timedBase, current: { durationSeconds: 20 }, previous: null })
    .category,
  "timed_short",
);
assert.equal(
  evaluateSetPerformance({
    ...timedBase,
    current: { durationSeconds: 45 },
    previous: { durationSeconds: 40 },
  }).category,
  "improved_time",
);

assert.equal(formatDurationWordsAr(45), "45 ثانية");
assert.equal(formatDurationWordsAr(300), "5 دقائق");
assert.equal(
  fillPerformanceMessage("رائع يا {name}! {reps} تكراراً {weight_phrase} وبمجهود مناسب.", {
    name: "خالد",
    gender: "male",
    reps: 12,
    weightKg: 40,
    durationSeconds: null,
    requiresLoad: true,
    delta: null,
  }),
  "رائع يا خالد! 12 تكراراً بوزن 40 كغ وبمجهود مناسب.",
);
assert.equal(
  fillPerformanceMessage("{reps} تكراراً {weight_phrase}.", {
    name: null,
    gender: "female",
    reps: 15,
    weightKg: 0,
    durationSeconds: null,
    requiresLoad: false,
    delta: null,
  }),
  "15 تكراراً بوزن جسمكِ.",
);
const lib = [
  { id: "a", text: "x", audience: "male" as const, category: "good" as const, requiresLoad: false },
  { id: "b", text: "y", audience: "male" as const, category: "good" as const, requiresLoad: true },
  {
    id: "c",
    text: "z",
    audience: "female" as const,
    category: "good" as const,
    requiresLoad: false,
  },
];
assert.equal(
  pickPerformanceMessage(
    lib,
    { category: "good", delta: null },
    { gender: "male", requiresLoad: false, recentIds: [] },
  )?.id,
  "a",
);
assert.equal(
  pickPerformanceMessage(
    lib,
    { category: "good", delta: null },
    { gender: "male", requiresLoad: true, recentIds: ["a"] },
  )?.id,
  "b",
);
assert.equal(
  pickPerformanceMessage(
    lib,
    { category: "good", delta: null },
    { gender: "female", requiresLoad: true, recentIds: [] },
  )?.id,
  "c",
);
console.log("training-v2 phase 3-5 tests passed");

// Voice: temporary energetic English until coach Hakim records his own clips
import { COACH_VOICE_CLIPS, COUNTDOWN_WORDS, WORKOUT_VOICE_LOCALE } from "./workout-voice";
assert.equal(WORKOUT_VOICE_LOCALE, "en");
assert.equal(COUNTDOWN_WORDS.en.goNow, "Let's go!");
assert.equal(COUNTDOWN_WORDS.en.stop, "Stop!");
assert.equal(Object.keys(COACH_VOICE_CLIPS).length, 0);
console.log("voice tests passed");
