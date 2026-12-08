import assert from "node:assert/strict";
import {
  daysBetween,
  isResumableToday,
  pickPreviousOpenSession,
  previousSessionVerdict,
  sessionCompletionRatio,
} from "./session-completion";

// Ratios and verdicts (owner rule: ≥75% done, <50% remind, otherwise quiet)
assert.equal(sessionCompletionRatio(20, 37)?.toFixed(2), "0.54");
assert.equal(sessionCompletionRatio(null, 37), 0);
assert.equal(sessionCompletionRatio(5, 0), null);
assert.equal(previousSessionVerdict(0.75), "auto_complete");
assert.equal(previousSessionVerdict(0.95), "auto_complete");
assert.equal(previousSessionVerdict(36 / 37), "auto_complete"); // did everything, never pressed finish
assert.equal(previousSessionVerdict(0.54), "quiet"); // Khaled's Monday: 20/37
assert.equal(previousSessionVerdict(0.5), "quiet");
assert.equal(previousSessionVerdict(0.49), "remind");
assert.equal(previousSessionVerdict(0), "remind");
assert.equal(previousSessionVerdict(null), "quiet");

assert.equal(daysBetween("2026-12-07", "2026-12-08"), 1);
assert.equal(daysBetween("2026-11-30", "2026-12-08"), 8);

// Previous open session: yesterday's unfinished one, never an old one, never if the day was completed
const s = (id: string, sessionDate: string, status: string, assignmentId = "a1") => ({
  id,
  sessionDate,
  status,
  assignmentId,
});
assert.equal(
  pickPreviousOpenSession([s("today", "2026-12-08", "IN_PROGRESS"), s("mon", "2026-12-07", "IN_PROGRESS")], {
    todayKey: "2026-12-08",
    assignmentId: "a1",
  })?.id,
  "mon",
);
assert.equal(
  pickPreviousOpenSession([s("old", "2026-11-30", "INTERRUPTED")], { todayKey: "2026-12-08", assignmentId: "a1" }),
  null,
);
assert.equal(
  pickPreviousOpenSession([s("mon1", "2026-12-07", "IN_PROGRESS"), s("mon2", "2026-12-07", "COMPLETED")], {
    todayKey: "2026-12-08",
    assignmentId: "a1",
  }),
  null,
);
assert.equal(
  pickPreviousOpenSession([s("other", "2026-12-07", "IN_PROGRESS", "a0")], {
    todayKey: "2026-12-08",
    assignmentId: "a1",
  }),
  null,
);

// Resume only today's planned session (Khaled: chest row dated Tuesday while Tuesday is legs)
assert.equal(
  isResumableToday({ sessionDate: "2026-12-08", assignmentDayId: "day-chest" }, {
    todayKey: "2026-12-08",
    todayProgramDayId: "day-legs",
  }),
  false,
);
assert.equal(
  isResumableToday({ sessionDate: "2026-12-08", assignmentDayId: "day-legs" }, {
    todayKey: "2026-12-08",
    todayProgramDayId: "day-legs",
  }),
  true,
);
assert.equal(
  isResumableToday({ sessionDate: "2026-12-07", assignmentDayId: "day-legs" }, {
    todayKey: "2026-12-08",
    todayProgramDayId: "day-legs",
  }),
  false,
);

console.log("session-completion.test.ts: PASS");
