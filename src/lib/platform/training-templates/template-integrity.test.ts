/**
 * Template integrity guard (owner review 2026-11-30):
 *  - a HOME template never contains a gym-only exercise (cable, machine, barbell…);
 *    dumbbells, bands and bodyweight are allowed at home;
 *  - the same exercise is never repeated inside one day, except warm-up sets of a main lift
 *    (EXERCISE_SPECIFIC_RAMP_UP) and cardio blocks, which are excluded from the working volume.
 * Covers the 4 pilot templates and every phase-9 canonical pack.
 */
import assert from "node:assert/strict";
import { PILOT_4_DEFINITIONS } from "./pilot-4/definitions";
import { buildRemainingCanonicalSequencePack } from "./phase9/sequence-pack";
import { assertEnvCompatible } from "./phase9/sequence-types";

type Day = { label: string; env: "GYM" | "HOME"; items: Array<{ id: string; role: string }> };
const days: Day[] = [];

for (const def of PILOT_4_DEFINITIONS) {
  for (const day of def.week.days) {
    if (day.day_type !== "workout") continue;
    days.push({
      label: `${def.key} day ${day.day_number}`,
      env: def.training_location,
      items: day.exercises.map((e) => ({ id: e.external_id, role: e.activity_role })),
    });
  }
}
for (const pack of buildRemainingCanonicalSequencePack()) {
  for (const session of pack.sessions) {
    if (session.day_type !== "workout") continue;
    days.push({
      label: `${pack.template_key} day ${session.day_number}`,
      env: pack.environment as "GYM" | "HOME",
      items: session.exercises
        .filter((e) => e.external_id)
        .map((e) => ({ id: e.external_id as string, role: e.activity_role })),
    });
  }
}
assert.ok(days.length > 50, "templates loaded");

const errors: string[] = [];
for (const day of days) {
  if (day.env === "HOME") {
    for (const item of day.items) {
      try {
        assertEnvCompatible(item.id, "HOME");
      } catch (error) {
        errors.push(`${day.label}: ${(error as Error).message}`);
      }
    }
  }
  // Ramp-up sets of a main lift and cardio blocks (e.g. walking as warm-up and as finisher)
  // may legitimately reuse an exercise.
  const counted = day.items
    .filter((i) => i.role !== "EXERCISE_SPECIFIC_RAMP_UP" && !/CARDIO|AEROBIC|CONDITIONING/.test(i.role))
    .map((i) => i.id);
  const dup = counted.filter((id, index) => counted.indexOf(id) !== index);
  if (dup.length) errors.push(`${day.label}: repeated ${[...new Set(dup)].join(", ")}`);
}
assert.deepEqual(errors, [], `template integrity:\n${errors.join("\n")}`);

console.log(`template-integrity.test.ts passed (${days.length} workout days)`);
