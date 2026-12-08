import assert from "node:assert/strict";
import {
  hydrationNudge,
  nextOpenIndex,
  plannedSessionMinutes,
  progressSegments,
  rankSwapCandidates,
  remainingSets,
  rowBelongsToSlot,
  sessionEnvironment,
  sessionWaterTargetMl,
  skipReasonNote,
  summarizeExerciseHistory,
  type SwapCandidateRow,
} from "./session-tools";

// Sets left: 4 → 3 → 2 → 1 → 0
assert.deepEqual(
  [0, 1, 2, 3, 4, 5].map((done) => remainingSets(4, done)),
  [4, 3, 2, 1, 0, 0],
);

// Progress bar: done full, current partial (no head start), upcoming empty, skipped apart.
const segs = progressSegments(
  [
    { completedSets: 3, status: "done" },
    { completedSets: 1, status: "done", skipped: true },
    { completedSets: 1, status: "active" },
    { completedSets: 0, status: "pending" },
  ],
  [3, 3, 4, 3],
  2,
);
assert.deepEqual(segs, [
  { fill: 1, state: "done" },
  { fill: 0, state: "skipped" },
  { fill: 0.25, state: "current" },
  { fill: 0, state: "todo" },
]);
// The last exercise is never coloured before the client reaches it.
const fresh = progressSegments(
  [
    { completedSets: 0, status: "active" },
    { completedSets: 0, status: "pending" },
  ],
  [3, 3],
  0,
);
assert.deepEqual(fresh, [
  { fill: 0, state: "current" },
  { fill: 0, state: "todo" },
]);

// Slot matching: same exercise twice (treadmill warm-up + cool-down) counts per slot.
assert.equal(
  rowBelongsToSlot(
    { exercise_external_id: "CA-001", assignment_exercise_id: "slot-a" },
    { external_id: "CA-001", assignmentExerciseId: "slot-b" },
  ),
  false,
);
assert.equal(
  rowBelongsToSlot(
    { exercise_external_id: "CA-001", assignment_exercise_id: null },
    { external_id: "CA-001" },
  ),
  true,
);
// A swapped exercise logs under the original slot.
assert.equal(
  rowBelongsToSlot(
    { exercise_external_id: "CH-009", assignment_exercise_id: "slot-a" },
    { external_id: "CH-001", assignmentExerciseId: "slot-a" },
  ),
  true,
);

// Next open exercise: skips done/skipped, wraps to one jumped over, -1 when all closed.
const flow = [
  { completedSets: 3, status: "done" as const },
  { completedSets: 0, status: "pending" as const },
  { completedSets: 1, status: "done" as const, skipped: true },
  { completedSets: 0, status: "pending" as const },
];
assert.equal(nextOpenIndex(flow, [3, 3, 3, 3], 0), 1);
assert.equal(nextOpenIndex(flow, [3, 3, 3, 3], 1), 3);
assert.equal(nextOpenIndex(flow, [3, 3, 3, 3], 3), 1);
assert.equal(
  nextOpenIndex(
    [
      { completedSets: 3, status: "done" },
      { completedSets: 0, status: "done", skipped: true },
    ],
    [3, 3],
    1,
  ),
  -1,
);

// Swap candidates
const base: SwapCandidateRow = {
  id: "cur",
  external_id: "CH-001",
  name_ar: "ضغط صدر بالبار",
  exercise_type: "strength",
  substitution_group: "HORIZONTAL_PRESS",
  primary_movement_role: "HORIZONTAL_PUSH",
  primary_muscle_canonical: "CHEST",
  muscle_group_id: "chest",
  location_compatibility: ["GYM"],
  video_status: "ready",
  sort_order: 1,
  hasFemaleVideo: false,
};
const row = (patch: Partial<SwapCandidateRow>): SwapCandidateRow => ({ ...base, ...patch });
const candidates = [
  row({
    id: "a",
    external_id: "CH-002",
    name_ar: "ضغط دمبل",
    substitution_group: "HORIZONTAL_PRESS",
    sort_order: 5,
  }),
  row({
    id: "b",
    external_id: "CH-003",
    name_ar: "تفتيح",
    substitution_group: null,
    primary_movement_role: null,
  }),
  row({ id: "c", external_id: "MO-005", name_ar: "تمدد", exercise_type: "mobility" }),
  row({ id: "d", external_id: "CH-004", name_ar: "ضغط مائل", video_status: "pending" }),
  row({ id: "e", external_id: "CH-005", name_ar: "ضغط آلة", location_compatibility: ["HOME"] }),
  row({ id: "f", external_id: "CH-006", name_ar: "ضغط في الجلسة" }),
  row({
    id: "g",
    external_id: "BK-001",
    name_ar: "سحب",
    substitution_group: null,
    primary_movement_role: "PULL",
    primary_muscle_canonical: "BACK",
    muscle_group_id: "back",
  }),
];
const ranked = rankSwapCandidates({
  current: base,
  candidates,
  sessionExternalIds: ["CH-001", "CH-006"],
  environment: "GYM",
  audience: "male",
});
// same group first; other type, not ready, wrong place, already in session, other muscle are out
assert.deepEqual(
  ranked.map((item) => item.external_id),
  ["CH-002", "CH-003"],
);
// Women only get exercises with a female video (variant or a woman in the standard video)
assert.deepEqual(
  rankSwapCandidates({
    current: base,
    candidates: [
      ...candidates,
      row({ id: "h", external_id: "CH-007", hasFemaleVideo: true }),
      row({ id: "i", external_id: "LE-006", hasFemaleVideo: false }),
    ],
    sessionExternalIds: [],
    environment: "GYM",
    audience: "female",
  }).map((item) => item.external_id),
  ["CH-007", "LE-006"],
);
// Men never get a woman's video
assert.deepEqual(
  rankSwapCandidates({
    current: base,
    candidates: [row({ id: "j", external_id: "GL-001", name_ar: "هيب ثراست" })],
    sessionExternalIds: [],
    environment: "GYM",
    audience: "male",
  }),
  [],
);
// Men never get the blocked video, even for a mobility slot
const mobility = row({
  id: "m",
  external_id: "MO-001",
  name_ar: "تمدد الكتف",
  exercise_type: "mobility",
  substitution_group: null,
  primary_movement_role: "MOBILITY",
});
assert.deepEqual(
  rankSwapCandidates({
    current: mobility,
    candidates: [
      row({
        id: "c",
        external_id: "MO-005",
        name_ar: "تمدد أوتار",
        exercise_type: "mobility",
        substitution_group: null,
        primary_movement_role: "MOBILITY",
      }),
    ],
    sessionExternalIds: [],
    environment: "GYM",
    audience: "male",
  }),
  [],
);
assert.equal(sessionEnvironment([["HOME", "GYM"], ["NO_EQUIPMENT"]]), "HOME");
assert.equal(sessionEnvironment([["HOME", "GYM"], ["GYM"]]), "GYM");
assert.equal(sessionEnvironment([null, []]), "GYM");

// Hydration
assert.equal(
  plannedSessionMinutes([
    { sets: 4, restSeconds: 90 },
    { sets: 3, restSeconds: 60 },
  ]),
  15,
);
assert.equal(
  plannedSessionMinutes(Array.from({ length: 6 }, () => ({ sets: 4, restSeconds: 90 }))),
  52,
);
assert.equal(
  sessionWaterTargetMl({ plannedMinutes: 60, dailyGoalMl: 3000, dailyTotalMl: 0, sessionMl: 0 }),
  700,
);
assert.equal(
  sessionWaterTargetMl({ plannedMinutes: 10, dailyGoalMl: 3000, dailyTotalMl: 0, sessionMl: 0 }),
  400,
);
// never more than what is left of the daily goal (at least one glass)
assert.equal(
  sessionWaterTargetMl({ plannedMinutes: 60, dailyGoalMl: 3000, dailyTotalMl: 2700, sessionMl: 0 }),
  300,
);
assert.equal(
  sessionWaterTargetMl({ plannedMinutes: 60, dailyGoalMl: 3000, dailyTotalMl: 3000, sessionMl: 0 }),
  700,
);

const minute = 60_000;
const nudgeBase = {
  targetMl: 700,
  plannedMs: 60 * minute,
  dailyGoalReached: false,
  lastNoticeAt: null,
  now: 1e12,
};
// early in the session: quiet
assert.equal(hydrationNudge({ ...nudgeBase, sessionMl: 0, elapsedMs: 5 * minute }).behind, false);
// 30 min in, nothing logged: shake + notice
assert.deepEqual(hydrationNudge({ ...nudgeBase, sessionMl: 0, elapsedMs: 30 * minute }), {
  behind: true,
  showNotice: true,
  message: "حان وقت شرب بعض الماء 💧",
});
// on pace: quiet
assert.equal(
  hydrationNudge({ ...nudgeBase, sessionMl: 250, elapsedMs: 30 * minute }).behind,
  false,
);
// notice not repeated within 10 minutes, bottle still shakes
const again = hydrationNudge({
  ...nudgeBase,
  sessionMl: 0,
  elapsedMs: 30 * minute,
  lastNoticeAt: nudgeBase.now - 4 * minute,
});
assert.equal(again.behind, true);
assert.equal(again.showNotice, false);
// target or daily goal reached: no nudges at all
assert.equal(
  hydrationNudge({ ...nudgeBase, sessionMl: 700, elapsedMs: 50 * minute }).behind,
  false,
);
assert.equal(
  hydrationNudge({ ...nudgeBase, sessionMl: 0, elapsedMs: 50 * minute, dailyGoalReached: true })
    .behind,
  false,
);
// logged some but far behind: ask to update the amount
assert.match(
  hydrationNudge({ ...nudgeBase, sessionMl: 250, elapsedMs: 60 * minute }).message ?? "",
  /حدّث الكمية/,
);

console.log("session-tools: ok");

// Skip reasons
assert.equal(skipReasonNote("pain"), "تخطي: أشعر بألم أو انزعاج");
assert.equal(skipReasonNote("other", "  الجهاز مشغول  "), "تخطي: سبب آخر — الجهاز مشغول");
assert.equal(skipReasonNote("other", ""), "تخطي: سبب آخر");

// Previous performance
const h = (
  date: string,
  set: number,
  load: number | null,
  reps: number | null,
  extra: Partial<{
    skipped: boolean;
    setCompleted: boolean | null;
    setType: string | null;
    actualDurationSeconds: number | null;
  }> = {},
) => ({
  sessionDate: date,
  setNumber: set,
  setType: "WORKING",
  actualLoad: load,
  actualReps: reps,
  skipped: false,
  setCompleted: true,
  ...extra,
});
const sum = summarizeExerciseHistory(
  [
    h("2026-12-01", 1, 40, 10),
    h("2026-12-01", 2, 40, 9),
    h("2026-12-05", 1, 42.5, 10),
    h("2026-12-05", 2, 45, 8),
    h("2026-12-05", 3, null, null, { skipped: true, setCompleted: false }),
    h("2026-12-09", 1, 50, 8), // today: not history
  ],
  { today: "2026-12-09", timed: false },
);
assert.equal(sum.measure, "load");
assert.equal(sum.last?.date, "2026-12-05");
assert.equal(sum.last?.sets.length, 2);
assert.deepEqual(sum.best, { value: 45, reps: 8, date: "2026-12-05" });
assert.deepEqual(
  sum.trend.map((p) => p.value),
  [40, 45],
);
assert.equal(sum.change, 5);
// bodyweight → reps; timed → seconds; nothing logged → empty
assert.equal(
  summarizeExerciseHistory([h("2026-12-01", 1, null, 12)], { today: "2026-12-09", timed: false })
    .measure,
  "reps",
);
const plank = summarizeExerciseHistory(
  [
    h("2026-12-01", 1, null, null, { actualDurationSeconds: 40 }),
    h("2026-12-04", 1, null, null, { actualDurationSeconds: 55 }),
  ],
  { today: "2026-12-09", timed: true },
);
assert.equal(plank.measure, "time");
assert.equal(plank.change, 15);
const none = summarizeExerciseHistory([], { today: "2026-12-09", timed: false });
assert.equal(none.last, null);
assert.equal(none.best, null);
console.log("session-tools history: ok");
