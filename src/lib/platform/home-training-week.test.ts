import assert from "node:assert/strict";
import {
  buildHomeTrainingWeek,
  trainingWeekDates,
  TRAINING_WEEK_DAYS,
  type TrainingWeekSession,
} from "./home-training-week";
import type { WeekdayId, WeekdayWorkoutPlan } from "./weekly-workout-schedule";

const makePlans = (workoutDays: WeekdayId[]) =>
  Object.fromEntries(
    TRAINING_WEEK_DAYS.map(({ id }) => [id, { id, isRestDay: !workoutDays.includes(id) }]),
  ) as Record<WeekdayId, WeekdayWorkoutPlan>;
const today = "2026-12-08";
const plans = makePlans(["sun", "tue", "thu", "sat"]);
const session = (
  date: string,
  status = "COMPLETED",
  assignmentId = "assigned",
): TrainingWeekSession => ({ id: `${date}:${status}:${assignmentId}`, date, status, assignmentId });
const build = (sessions: TrainingWeekSession[] = []) =>
  buildHomeTrainingWeek({ today, plans, sessions, assignmentId: "assigned" });
assert.deepEqual(trainingWeekDates(today), [
  "2026-12-06",
  "2026-12-07",
  "2026-12-08",
  "2026-12-09",
  "2026-12-10",
  "2026-12-11",
  "2026-12-12",
]);
assert.equal(trainingWeekDates("2027-01-01")[0], "2026-12-27");
assert.equal(trainingWeekDates("2026-12-12")[0], "2026-12-06");
assert.equal(trainingWeekDates("2026-12-13")[0], "2026-12-13");
for (const count of [3, 4, 5]) {
  const result = buildHomeTrainingWeek({
    today,
    plans: makePlans(TRAINING_WEEK_DAYS.slice(0, count).map((day) => day.id)),
    sessions: [],
  });
  assert.equal(result.total, count, "denominator comes from the actual weekday plan");
}
const empty = build();
assert.equal(empty.completed, 0);
assert.equal(empty.total, 4);
assert.equal(empty.days[0]!.state, "missed");
assert.equal(empty.days[1]!.state, "rest");
assert.equal(empty.days[2]!.state, "today");
assert.equal(empty.days[2]!.status, "جاهز للبدء");
assert.equal(empty.days[4]!.state, "upcoming");
const done = build([
  session(today),
  session(today),
  session(today, "IN_PROGRESS"),
  session("2026-12-06"),
]);
assert.equal(
  done.completed,
  2,
  "multiple session rows and stale open rows do not double-count a day",
);
assert.equal(
  done.days[2]!.state,
  "completed",
  "today's completion takes precedence over today's highlight",
);
assert.equal(done.days[2]!.status, "تم الإنجاز");
assert.equal(build([session(today, "IN_PROGRESS")]).days[2]!.status, "الحصة جارية");
assert.equal(build([session(today, "PARTIALLY_COMPLETED")]).completed, 0);
assert.equal(build([session(today, "PARTIALLY_COMPLETED")]).days[2]!.status, "يمكنك استكمالها");
assert.equal(
  build([session(today, "COMPLETED", "old-assignment")]).completed,
  0,
  "old assignments do not complete the new assignment's week",
);
assert.equal(build([session("2026-11-29")]).completed, 0, "previous weeks stay in history");
assert.equal(
  build([session("2026-12-10")]).completed,
  0,
  "future-dated records cannot report an achievement today",
);
const partialPast = build([session("2026-12-06", "PARTIALLY_COMPLETED")]);
assert.equal(partialPast.days[0]!.state, "missed");
assert.equal(partialPast.days[0]!.status, "حصة غير مكتملة");
const newProgram = buildHomeTrainingWeek({ today, plans, startsOn: today, sessions: [] });
assert.equal(
  newProgram.days[0]!.state,
  "unknown",
  "days before assignment start are not missed sessions",
);
assert.equal(
  newProgram.total,
  3,
  "a partial opening week counts only sessions allocated after the start",
);
const newWeek = buildHomeTrainingWeek({ today: "2026-12-13", plans, sessions: [session(today)] });
assert.equal(newWeek.completed, 0);
assert.equal(newWeek.days[0]!.state, "today");
const completeWeek = buildHomeTrainingWeek({
  today: "2026-12-12",
  plans,
  sessions: ["2026-12-06", "2026-12-08", "2026-12-10", "2026-12-12"].map((date) => session(date)),
});
assert.equal(completeWeek.completed, 4);
assert.equal(completeWeek.days.filter((day) => day.state === "completed").length, 4);
const restToday = buildHomeTrainingWeek({ today: "2026-12-07", plans, sessions: [] });
assert.equal(restToday.days[1]!.state, "rest");
assert.equal(restToday.days[1]!.status, "استمتع براحتك");
const preview = buildHomeTrainingWeek({ today, plans, sessions: [], preview: true });
assert.equal(preview.days[0]!.state, "upcoming", "a locked preview is not a missed obligation");
assert.equal(preview.days[0]!.status, "معاينة البرنامج");
const unavailable = buildHomeTrainingWeek({ today, plans: null, sessions: [] });
assert.equal(unavailable.total, null);
assert(
  unavailable.days.every((day) => day.state === "unknown"),
  "missing assignments are not fabricated rest days",
);
const loading = buildHomeTrainingWeek({ today, plans, sessions: [], historyReady: false });
assert(
  !loading.days.some((day) => day.state === "missed"),
  "pending or failed history must not imply that training was missed",
);
const actualSessions = [session(today)];
const before = JSON.stringify(actualSessions);
build(actualSessions);
assert.equal(JSON.stringify(actualSessions), before, "the summary never edits historical records");
console.log(
  "home-training-week.test.ts: PASS — assigned schedules, actual completion, partial sessions, account/assignment isolation and week rollover",
);
