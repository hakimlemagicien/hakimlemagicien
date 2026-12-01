import assert from "node:assert/strict";
import {
  MOVEMENT_PRESETS,
  currentEquipment,
  currentMovementKey,
  deriveExerciseFields,
  emptyAuthoringAnswers,
  equipmentPatch,
  locationFor,
  validateAuthoringStep,
  type AuthoringAnswers,
} from "./exercise-authoring";
import { validateExerciseDraft, validateExerciseV2Draft } from "./admin-libraries";

const base = (p: Partial<AuthoringAnswers>): AuthoringAnswers => ({
  ...emptyAuthoringAnswers(),
  name_ar: "تمرين",
  name_en: "Exercise",
  muscle_group_id: "mg",
  ...p,
});

// Owner rule: home = no equipment, mat, dumbbells, bands. Barbell / machine / cable = gym only.
assert.deepEqual(locationFor(["NO_EQUIPMENT"]), ["GYM", "HOME", "NO_EQUIPMENT"]);
assert.deepEqual(locationFor(["MAT"]), ["GYM", "HOME", "NO_EQUIPMENT"]);
assert.deepEqual(locationFor(["DUMBBELLS"]), ["GYM", "HOME"]);
assert.deepEqual(locationFor(["RESISTANCE_BAND"]), ["GYM", "HOME"]);
assert.deepEqual(locationFor(["BARBELL"]), ["GYM"]);
assert.deepEqual(locationFor(["CABLE_STATION"]), ["GYM"]);
assert.deepEqual(locationFor(["MACHINE"]), ["GYM"]);
assert.deepEqual(locationFor(["DUMBBELLS", "BENCH"]), ["GYM"], "a bench is not assumed at home");
assert.deepEqual(locationFor(["KETTLEBELL"]), ["GYM"]);

// Equipment → engine fields, like the existing library (e.g. GL-001 barbell + bench, WU-001 no equipment).
assert.deepEqual(equipmentPatch(["BARBELL", "BENCH"]), {
  equipment: "BARBELL",
  required_equipment: ["BARBELL", "BENCH"],
  equipment_state: "HAS_EQUIPMENT",
  location_compatibility: ["GYM"],
  is_bodyweight: false,
  loading_type: "BARBELL",
});
assert.deepEqual(equipmentPatch(["NO_EQUIPMENT"]), {
  equipment: "NO_EQUIPMENT",
  required_equipment: [],
  equipment_state: "NO_EQUIPMENT",
  location_compatibility: ["GYM", "HOME", "NO_EQUIPMENT"],
  is_bodyweight: true,
  loading_type: "BODYWEIGHT",
});
assert.equal(equipmentPatch(["PULL_UP_BAR"]).is_bodyweight, true);
assert.equal(equipmentPatch(["PULL_UP_BAR"]).location_compatibility.includes("HOME"), false);

// A new glute bridge at home with a band: every field the engine needs is filled and valid as APPROVED.
const bridge = deriveExerciseFields(
  base({ muscle_code: "glutes", movement_key: "hip_ext", equipment: ["RESISTANCE_BAND"], difficulty: "beginner" }),
);
assert.equal(bridge.primary_movement_role, "HIP_EXTENSION");
assert.equal(bridge.substitution_group, "GLUTE_HIP_EXTENSION");
assert.equal(bridge.mechanics, "COMPOUND");
assert.equal(bridge.prescription_mode, "REPS");
assert.equal(bridge.supports_timed_prescription, false);
assert.equal(bridge.beginner_eligible, true);
assert.deepEqual(bridge.location_compatibility, ["GYM", "HOME"]);
assert.deepEqual(
  validateExerciseV2Draft({ ...bridge, v2_metadata_status: "APPROVED" }),
  {},
  "derived fields pass the APPROVED validator",
);
assert.deepEqual(
  validateExerciseDraft({ name_ar: "جسر", name_en: "Bridge", muscle_group_id: "mg", exercise_type: bridge.exercise_type, difficulty: bridge.difficulty, duration_seconds: bridge.duration_seconds }),
  {},
);

// Warm-ups are always timed, low complexity, not "compound".
const warm = deriveExerciseFields(base({ muscle_code: "warm_up", exercise_type: "warmup", measure: "reps", movement_key: "warmup" }));
assert.equal(warm.prescription_mode, "DURATION");
assert.equal(warm.supports_timed_prescription, true);
assert.equal(warm.mechanics, "NOT_APPLICABLE");
assert.equal(warm.complexity, "LOW");
assert.equal(warm.substitution_group, "WARMUP");
assert.deepEqual(validateExerciseV2Draft({ ...warm }), {});

// Advanced = not for beginners, high complexity. Unilateral sides recorded.
const adv = deriveExerciseFields(base({ muscle_code: "legs", movement_key: "lunge", difficulty: "advanced", sides: "ALTERNATING", equipment: ["DUMBBELLS"] }));
assert.equal(adv.beginner_eligible, false);
assert.equal(adv.complexity, "HIGH");
assert.equal(adv.is_unilateral, true);
assert.equal(adv.execution_sides, "ALTERNATING");
assert.equal(adv.substitution_group, "LUNGE_SPLIT");

// Cardio on a machine gets a conditioning class and supports timed work.
const bike = deriveExerciseFields(base({ muscle_code: "cardio", exercise_type: "cardio", movement_key: "steady", equipment: ["BIKE"], measure: "time" }));
assert.equal(bike.conditioning_class, "CYCLICAL_CONDITIONING");
assert.equal(bike.loading_type, "CARDIO_MACHINE");
assert.deepEqual(bike.location_compatibility, ["GYM"]);

// Unknown movement key falls back to the muscle's first preset (never empty).
assert.equal(deriveExerciseFields(base({ muscle_code: "biceps", movement_key: "nope" })).primary_movement_role, "ELBOW_FLEXION");

// Every muscle group in the library has at least one movement, and every preset passes the validator.
for (const code of ["warm_up", "glutes", "legs", "back", "chest", "shoulders", "biceps", "triceps", "abs", "calves", "forearms", "cardio", "mobility"]) {
  assert.ok(MOVEMENT_PRESETS[code]?.length, `presets for ${code}`);
  for (const p of MOVEMENT_PRESETS[code]!) {
    const d = deriveExerciseFields(base({ muscle_code: code, movement_key: p.key, exercise_type: code === "warm_up" ? "warmup" : code === "cardio" || code === "mobility" ? code : "strength" }));
    assert.deepEqual(validateExerciseV2Draft(d), {}, `${code}/${p.key}`);
  }
}

// Editing an existing exercise: chips reflect what is saved.
assert.deepEqual(currentEquipment({ equipment: "BARBELL", required_equipment: ["BARBELL", "BENCH"] }), ["BARBELL", "BENCH"]);
assert.deepEqual(currentEquipment({ equipment: null, required_equipment: [] }), ["NO_EQUIPMENT"]);
assert.equal(
  currentMovementKey({ primary_muscle_canonical: "QUADRICEPS", primary_movement_role: "SQUAT", substitution_group: "LUNGE_SPLIT", mechanics: "COMPOUND" }, "legs"),
  "lunge",
);
assert.equal(
  currentMovementKey({ primary_muscle_canonical: "X", primary_movement_role: "Y", substitution_group: "Z", mechanics: null }, "legs"),
  null,
);

// Step checks (Arabic messages).
assert.ok(validateAuthoringStep(1, emptyAuthoringAnswers()).name_ar);
assert.ok(validateAuthoringStep(1, emptyAuthoringAnswers()).muscle_group_id);
assert.deepEqual(validateAuthoringStep(1, base({})), {});
assert.ok(validateAuthoringStep(3, base({ measure: "time", duration_seconds: 2 })).duration_seconds);

console.log("exercise-authoring.test.ts passed");
