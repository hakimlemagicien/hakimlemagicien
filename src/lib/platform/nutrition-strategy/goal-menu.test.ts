import assert from "node:assert/strict";
import {
  buildMealCandidatePool,
  buildStrategyAssignmentPayload,
  dayContextForTrainingMealWindow,
  isFailClosed,
  mapQuizGoalToClientGoalId,
  resolveNutritionGoalProfile,
} from "./index";
import { goalMenuKey } from "../nutrition-goal-menu";

const PROFILE = {
  gender: "female" as const,
  age: 28,
  weight_kg: 65,
  height_cm: 163,
  activity_level: "moderate" as const,
  body_fat_category: "moderate" as const,
  lean_mass_focus: false,
  recomposition_signal: true,
};
const NONE = { status: "CONFIRMED_NONE" as const, confirmed_at: "2026-01-01T00:00:00Z" };

const goal = resolveNutritionGoalProfile({ clientGoal: "GLUTE_GROWTH", profile: PROFILE });
assert.ok(!("code" in goal));
const full = buildMealCandidatePool({ slot_key: "breakfast", goal_profile: goal, allergy: NONE, restrictions: [] });
assert.ok(full.length >= 4, "breakfast pool");

// 1) A coach list restricts the slot to those meals.
const chosen = new Set(full.slice(0, 3).map((m) => m.external_id));
const restricted = buildMealCandidatePool({
  slot_key: "breakfast",
  goal_profile: goal,
  allergy: NONE,
  restrictions: [],
  allowed_meal_ids: chosen,
});
assert.deepEqual(new Set(restricted.map((m) => m.external_id)), chosen);

// 2) A slot with none of its meals in the list stays automatic (full pool).
const lunchFull = buildMealCandidatePool({ slot_key: "lunch", goal_profile: goal, allergy: NONE, restrictions: [] });
const lunchWithList = buildMealCandidatePool({
  slot_key: "lunch",
  goal_profile: goal,
  allergy: NONE,
  restrictions: [],
  allowed_meal_ids: chosen,
});
assert.equal(lunchWithList.length, lunchFull.length);

// 3) Allergies still win: if every chosen meal is unsafe, the slot falls back to the safe pool.
const allergen = full[0]!.allergens[0];
if (allergen) {
  const onlyUnsafe = new Set(full.filter((m) => m.allergens.includes(allergen)).map((m) => m.external_id));
  const safe = buildMealCandidatePool({
    slot_key: "breakfast",
    goal_profile: goal,
    allergy: { status: "KNOWN_ALLERGIES", allergens: [allergen] },
    restrictions: [],
    allowed_meal_ids: onlyUnsafe,
  });
  assert.ok(safe.length > 0 && safe.every((m) => !m.allergens.includes(allergen)));
}

// 4) A full week only uses the chosen breakfasts.
const week = buildStrategyAssignmentPayload({
  client_goal: "GLUTE_GROWTH",
  profile: PROFILE,
  day_context: dayContextForTrainingMealWindow("before_evening_meal"),
  allergies: NONE,
  allowed_meal_ids: chosen,
});
assert.ok(!isFailClosed(week));
const cycle = (week.resolved_snapshot.seven_day_cycle ?? []) as Array<{
  slots: Array<{ slot_key: string; source_external_id: string }>;
}>;
assert.equal(cycle.length, 7);
for (const day of cycle) {
  const breakfast = day.slots.find((s) => s.slot_key === "breakfast");
  if (breakfast) assert.ok(chosen.has(breakfast.source_external_id), "breakfast from coach list");
}

// 5) Female «تحسين القوام» (fit) now has a nutrition goal; menu keys normalise.
assert.equal(mapQuizGoalToClientGoalId("fit"), "GENERAL_HEALTH_FITNESS");
assert.deepEqual(goalMenuKey(null, "glutes"), { gender: "female", goalId: "glutes" });
assert.deepEqual(goalMenuKey("male", "MUSCLE_GAIN"), { gender: "male", goalId: "muscle" });
assert.deepEqual(goalMenuKey(null, "fat"), { gender: null, goalId: "fat" });

// 6) Common allergies still get an automatic plan (regression: after the soy-milk -> milk swap no
//    milk-free meal passed the pre-workout rule, so milk-allergic clients were blocked).
for (const allergens of [["milk"], ["gluten"], ["egg", "sesame"]]) {
  const allergy = { status: "KNOWN_ALLERGIES" as const, allergens };
  for (const clientGoal of ["FAT_LOSS", "MUSCLE_GAIN"] as const) {
    const g = resolveNutritionGoalProfile({ clientGoal, profile: PROFILE });
    assert.ok(!("code" in g));
    const pre = buildMealCandidatePool({ slot_key: "pre_workout", goal_profile: g, allergy, restrictions: [] });
    assert.ok(pre.length > 0, `${clientGoal} ${allergens} has a safe pre-workout meal`);
    const plan = buildStrategyAssignmentPayload({
      client_goal: clientGoal,
      profile: PROFILE,
      allergies: allergy,
      day_context: dayContextForTrainingMealWindow("before_breakfast"),
    });
    assert.ok(!isFailClosed(plan), `${clientGoal} with ${allergens} allergy gets a plan`);
  }
}

// 7) Nutrition Library V2 (2026-12-07): every lunch is published, macros = sum of ingredients, and each
// ingredient carries its adjustment range (the contract for per-client portion scaling).
const lunches = buildMealCandidatePool({ slot_key: "lunch", goal_profile: goal, allergy: NONE, restrictions: [] });
assert.ok(lunches.length >= 15, "V2 lunches are in the lunch pool");
for (const meal of lunches) {
  assert.ok(meal.external_id.startsWith("LN-"), `${meal.external_id} is a V2 lunch`);
  const sum = meal.ingredients.reduce((s, i) => s + i.kcal, 0);
  assert.ok(Math.abs(meal.calories - sum) / sum < 0.01, `${meal.external_id} calories match ingredients`);
  for (const ing of meal.ingredients) {
    assert.ok(
      typeof ing.min_g === "number" && typeof ing.max_g === "number" && ing.min_g <= ing.quantity && ing.quantity <= ing.max_g,
      `${meal.external_id} ${ing.ingredient_key} has a valid adjustment range`,
    );
  }
}

console.log("nutrition goal-menu: ok");
