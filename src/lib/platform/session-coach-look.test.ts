/** Coach session name + anatomy image (2026-12-05): only sessions marked `coach:` override the automatic look. */
import assert from "node:assert/strict";
import { parseCoachSessionLook, resolveSessionPresentation } from "./session-muscle-presentation";
assert.deepEqual(parseCoachSessionLook("علوي أ", "upper"), {});
assert.deepEqual(parseCoachSessionLook("اليوم 2", "coach:auto"), {});
assert.deepEqual(parseCoachSessionLook("قوة الأرداف", "coach:glutes"), { coachTitle: "قوة الأرداف", coachArt: "glutes" });
assert.deepEqual(parseCoachSessionLook("الحصة 3", "coach:legs"), { coachArt: "legs" });
assert.deepEqual(parseCoachSessionLook("x", "coach:bogus"), { coachTitle: "x" });
assert.deepEqual(parseCoachSessionLook("الصدر والأرجل", "coach:img:session-art/ab-12.webp"), { coachTitle: "الصدر والأرجل", coachArt: "img:session-art/ab-12.webp" });
assert.deepEqual(parseCoachSessionLook("x", "coach:img:../evil.webp"), { coachTitle: "x" });
const plan = { id: "mon", muscleTitle: "قوة الأرداف", targetMuscle: "", isRestDay: false, prescriptions: [{ external_id: "CH-001" }], durationMin: 0, calories: 0, points: 0, coachTitle: "قوة الأرداف" } as never;
assert.equal(resolveSessionPresentation({ plan }).displayNameAr, "قوة الأرداف");
console.log("ok");
