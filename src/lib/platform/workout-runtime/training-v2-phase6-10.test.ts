import assert from "node:assert/strict";
import { ordinalRoundAr, suggestNextSet } from "./next-set-suggestion";
import { computeSessionSummary, finishCoachMessage, milestonesForSession } from "./session-summary";
import {
  nutritionCondition,
  pickCoachMoment,
  progressCondition,
  waterCondition,
} from "../coach-moments";

const weighted = { measure: "reps" as const, requiresLoad: true };
const bw = { measure: "reps" as const, requiresLoad: false };
const timed = { measure: "time" as const, requiresLoad: false };

// Phase 06 — next set suggestion from the real last set
assert.deepEqual(
  suggestNextSet({
    kind: weighted,
    last: { reps: 12, weightKg: 40, effortV2: "EASY" },
    repsMin: 8,
    repsMax: 12,
    durationTarget: null,
  }),
  { weightKg: 42, weightChange: "up", reps: 8, durationSeconds: null },
);
assert.deepEqual(
  suggestNextSet({
    kind: weighted,
    last: { reps: 10, weightKg: 40, effortV2: "IDEAL" },
    repsMin: 8,
    repsMax: 12,
    durationTarget: null,
  }),
  { weightKg: 40, weightChange: "same", reps: 11, durationSeconds: null },
);
assert.equal(
  suggestNextSet({
    kind: weighted,
    last: { reps: 6, weightKg: 40, effortV2: "FAILURE" },
    repsMin: 8,
    repsMax: 12,
    durationTarget: null,
  }).weightChange,
  "down",
);
assert.equal(
  suggestNextSet({
    kind: weighted,
    last: { reps: 12, weightKg: 40, effortV2: "IDEAL" },
    repsMin: 8,
    repsMax: 12,
    durationTarget: null,
    safetyFlag: true,
  }).weightKg,
  38,
);
const bodyweight = suggestNextSet({
  kind: bw,
  last: { reps: 10, effortV2: "IDEAL" },
  repsMin: 5,
  repsMax: 15,
  durationTarget: null,
});
assert.equal(bodyweight.weightKg, null);
assert.equal(bodyweight.reps, 11);
assert.equal(
  suggestNextSet({
    kind: timed,
    last: { durationSeconds: 40 },
    repsMin: 0,
    repsMax: 0,
    durationTarget: 45,
  }).durationSeconds,
  45,
);
assert.equal(ordinalRoundAr(2), "الجولة الثانية");

// Phase 09 — records only against real earlier sessions
const history = {
  "CH-016": [
    {
      id: "1",
      workoutSessionId: "old",
      sessionDate: "2026-12-01",
      setNumber: 1,
      setType: null,
      prescribedLoad: null,
      actualLoad: 40,
      prescribedRepsMin: 8,
      prescribedRepsMax: 12,
      actualReps: 10,
      effort: null,
      effortV2: null,
      skipped: false,
      setCompleted: true,
    },
  ],
} as never;
const summary = computeSessionSummary({
  exercises: [
    { external_id: "CH-016", name: "بنش" },
    { external_id: "TR-004", name: "سكول كرشر" },
  ],
  setLogs: [
    { exerciseExternalId: "CH-016", weightKg: 42, reps: 10, skipped: false },
    { exerciseExternalId: "CH-016", weightKg: null, reps: null, skipped: true },
    { exerciseExternalId: "TR-004", weightKg: 20, reps: 12, skipped: false },
  ],
  historyById: history,
  currentSessionId: "now",
  today: "2026-12-07",
});
assert.equal(summary.setsDone, 2);
assert.equal(summary.setsSkipped, 1);
assert.equal(summary.records.length, 1); // TR-004 has no history → no invented record
assert.equal(summary.improvedVsLast, 1);
const noHistory = computeSessionSummary({
  exercises: [{ external_id: "X", name: "x" }],
  setLogs: [{ exerciseExternalId: "X", weightKg: 100, reps: 10, skipped: false }],
  historyById: {},
  currentSessionId: null,
  today: "2026-12-07",
});
assert.equal(noHistory.records.length, 0);

assert.deepEqual(
  milestonesForSession({ completedSessions: 1, activityStreak: 1, recordCount: 0 }),
  ["first_session"],
);
assert.deepEqual(
  milestonesForSession({ completedSessions: 2, activityStreak: 3, recordCount: 0 }),
  [],
);
assert.deepEqual(
  milestonesForSession({ completedSessions: 30, activityStreak: 7, recordCount: 2 }),
  ["streak_7", "sessions_30", "personal_record"],
);
assert.ok(
  finishCoachMessage({
    name: "خالد",
    female: false,
    partial: false,
    improvedVsLast: 2,
    records: 0,
  }).includes("تمرينين"),
);
assert.ok(
  finishCoachMessage({
    name: "سارة",
    female: true,
    partial: false,
    improvedVsLast: 0,
    records: 0,
  }).includes("أنهيتِ"),
);

// Phase 07 — page state → condition, one message kept for the day
assert.equal(nutritionCondition(0, 5), "no_meals");
assert.equal(nutritionCondition(2, 5), "some_meals");
assert.equal(nutritionCondition(5, 5), "all_meals");
assert.equal(waterCondition(500, 3000), "low");
assert.equal(waterCondition(1500, 3000), "halfway");
assert.equal(waterCondition(3000, 3000), "goal_reached");
assert.equal(progressCondition({ completedSessions: 0, daysSinceLast: null }), "no_sessions");
assert.equal(progressCondition({ completedSessions: 3, daysSinceLast: 1 }), "starting");
assert.equal(progressCondition({ completedSessions: 12, daysSinceLast: 9 }), "comeback");
const lib = [
  {
    id: "a",
    text: "أحسنت يا {name}",
    audience: "male" as const,
    context: "nutrition" as const,
    condition: "some_meals",
  },
  {
    id: "b",
    text: "أحسنتِ يا {name}",
    audience: "female" as const,
    context: "nutrition" as const,
    condition: "some_meals",
  },
];
assert.equal(
  pickCoachMoment(lib, {
    context: "nutrition",
    condition: "some_meals",
    gender: "female",
    name: "سارة",
    recentIds: [],
    dayKey: "k",
    dayChoices: {},
  })?.text,
  "أحسنتِ يا سارة",
);
assert.equal(
  pickCoachMoment(lib, {
    context: "nutrition",
    condition: "some_meals",
    gender: "male",
    name: null,
    recentIds: [],
    dayKey: "k",
    dayChoices: { k: { id: "a", dismissed: true } },
  })?.dismissed,
  true,
);
console.log("training-v2 phases 06-10 tests passed");
