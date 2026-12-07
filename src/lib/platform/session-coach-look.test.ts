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

// 2026-12-07: today's continuity overlay must keep the coach's name + uploaded image.
import { runtimeDayToPlan } from "./continuity/apply";
{
  const runtime = {
    reason: "ok",
    assignment: { id: "a1" },
    days: [
      {
        day_id: "d1",
        day_number: 1,
        day_type: "workout",
        title_ar: "الصدر والترايسبس",
        muscle_focus: "coach:img:session-art/50485438-ca95-4145-9bdf-d2bca4100bce.png",
        estimated_minutes: 89,
        estimated_calories: null,
        exercises: [
          { id: "e1", external_id: "CH-016", sets: 3, reps_min: 8, reps_max: 12, reps_label: "8-12", rest_seconds: 180 },
        ],
      },
    ],
  } as never;
  const plan = runtimeDayToPlan(runtime, "d1", "mon");
  if (plan.coachArt !== "img:session-art/50485438-ca95-4145-9bdf-d2bca4100bce.png") {
    throw new Error(`today overlay lost the coach image: ${plan.coachArt}`);
  }
  if (plan.coachTitle !== "الصدر والترايسبس") throw new Error("today overlay lost the coach title");
  if (plan.targetMuscle.startsWith("coach:")) throw new Error("coach marker leaked into targetMuscle");
  console.log("today overlay keeps coach look: PASS");
}
