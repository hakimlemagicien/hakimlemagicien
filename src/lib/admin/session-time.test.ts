import assert from "node:assert/strict";
import { parseTimeLabel, rowSeconds, sessionMinutes, timeLabelSeconds } from "./session-time";

assert.deepEqual(parseTimeLabel("30-45 sec"), { value: 45, unit: "sec" });
assert.deepEqual(parseTimeLabel("10 min"), { value: 10, unit: "min" });
assert.deepEqual(parseTimeLabel(null), { value: 30, unit: "sec" });
assert.equal(timeLabelSeconds("30-45 sec"), 37.5);
assert.equal(timeLabelSeconds("10 min"), 600);
// 3 × 8-12 reps (30 s work) + 90 s rest + 30 s transition = 390 s
assert.equal(rowSeconds({ sets: 3, reps_min: 8, reps_max: 12, reps_label: "8-12", rest_seconds: 90 }), 390);
// treadmill 10 min + 60 s rest + arm swings 1 × 30-45 s + 15 s
const warm = [
  { sets: 1, reps_min: null, reps_max: null, reps_label: "10 min", rest_seconds: 60 },
  { sets: 1, reps_min: null, reps_max: null, reps_label: "30-45 sec", rest_seconds: 15 },
];
assert.equal(sessionMinutes(warm), 13);
assert.equal(sessionMinutes([]), 0);
console.log("session-time.test.ts passed");
