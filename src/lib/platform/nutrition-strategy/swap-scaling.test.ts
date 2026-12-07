import assert from "node:assert/strict";
import { getMealByExternalId, listMealsByType, type MealType } from "../meal-library";
import { buildStrategyAssignmentPayload, mergeSwapIntoSnapshot, nutritionCycleDayIndex } from "./assignment-orchestrator";
import { isFailClosed } from "./index";
import { resolveNutritionDay } from "./resolve-nutrition-day";
import {
  applySwapWithWholeDayValidation,
  mealLevelSwapEligible,
  scaledSwapMeal,
  swapDayContext,
} from "./swap-service";
import type { ClientNutritionProfile } from "./types";

const profile: ClientNutritionProfile = {
  gender: "male",
  age: 25,
  weight_kg: 80,
  height_cm: 180,
  activity_level: "moderate",
};
const allergies = { status: "CONFIRMED_NONE" as const, confirmed_at: "2026-12-07T00:00:00Z" };
const dayContext = {
  day_type: "TRAINING_DAY" as const,
  training_time: "EVENING" as const,
  session_time: "18:00",
  force_six_meals: true,
};

const day = resolveNutritionDay({ client_goal: "MUSCLE_GAIN", profile, day_context: dayContext, allergies });
assert(!isFailClosed(day), "day resolves");
if (isFailClosed(day)) throw new Error(day.message);
const target = {
  id: "t",
  version: 1,
  calories: day.planned_totals.calories,
  protein_g: day.planned_totals.protein_g,
  carbs_g: day.planned_totals.carbs_g,
  fat_g: day.planned_totals.fat_g,
  reference_weight_kg: 80,
  nutrition_objective: "MUSCLE_GAIN" as const,
  goal_context: "MUSCLE_GAIN" as const,
  target_source: "ENGINE_APPROVED" as const,
  strategy_version: "v1",
  target_created_at: "2026-12-07T00:00:00Z",
  target_reason: "test",
};

// 1) A swapped-in meal is scaled to the portion of the meal it replaces.
const lunch = day.assigned_meals.find((m) => m.slot_key === "lunch")!;
const ctx = swapDayContext(day, "lunch", target);
const candidates = listMealsByType("lunch" as MealType).filter(
  (meal) => meal.external_id !== lunch.external_id && mealLevelSwapEligible(lunch, meal.external_id, allergies, ctx),
);
assert.ok(candidates.length >= 1, `scaled swaps open lunch alternatives (${candidates.length})`);
// Every alternative offered for any slot is one the swap accepts (no option is shown then refused).
for (const assigned of day.assigned_meals) {
  const slotCtx = swapDayContext(day, assigned.slot_key, target);
  for (const meal of listMealsByType(assigned.slot_key as MealType)) {
    if (meal.external_id === assigned.external_id) continue;
    if (!mealLevelSwapEligible(assigned, meal.external_id, allergies, slotCtx)) continue;
    const result = applySwapWithWholeDayValidation({
      day,
      target,
      slot_key: assigned.slot_key,
      to_external_id: meal.external_id,
      allergy: allergies,
    });
    assert(!isFailClosed(result), `${assigned.slot_key} → ${meal.external_id} offered and accepted`);
  }
}
const toId = candidates[0]!.external_id;
const scaled = scaledSwapMeal(lunch, toId, ctx)!;
const reference = getMealByExternalId(toId)!;
assert.ok(
  Math.abs(scaled.calories - lunch.macros.calories) <= Math.abs(reference.calories - lunch.macros.calories) + 1e-9,
  "scaled swap is at least as close to the slot portion as the reference recipe",
);

const swapped = applySwapWithWholeDayValidation({ day, target, slot_key: "lunch", to_external_id: toId, allergy: allergies });
assert(!isFailClosed(swapped), "swap accepted");
if (isFailClosed(swapped)) throw new Error(swapped.message);
const served = swapped.assigned_meals.find((m) => m.slot_key === "lunch")!;
assert.equal(served.external_id, toId, "slot now serves the new meal");
assert.equal(served.servings, 1, "scaled meals use servings 1");
assert.ok(served.ingredient_portions, "swapped meal carries its grams");
for (const line of served.meal.ingredients) {
  const ref = reference.ingredients.find((item) => item.ingredient_key === line.ingredient_key)!;
  if (typeof ref.min_g === "number" && typeof ref.max_g === "number") {
    assert.ok(line.quantity >= ref.min_g && line.quantity <= ref.max_g, `${toId} ${line.ingredient_key} within range`);
  }
}

// 2) A swap keeps the 7-day plan and changes only the shown day's slot.
const plan = buildStrategyAssignmentPayload({
  client_goal: "MUSCLE_GAIN",
  profile,
  day_context: dayContext,
  allergies,
});
assert(!isFailClosed(plan), "week plan builds");
if (isFailClosed(plan)) throw new Error(plan.message);
const previous = plan.resolved_snapshot as Record<string, unknown>;
const cycle = previous.seven_day_cycle as Array<{ slots: Array<{ slot_key: string; source_external_id: string }> }>;
const startsOn = "2026-12-01";
const sessionDate = "2026-12-03";
const index = nutritionCycleDayIndex(startsOn, sessionDate, cycle.length)!;
assert.equal(index, 2, "third day of the cycle");
const merged = mergeSwapIntoSnapshot({
  previous_snapshot: previous,
  starts_on: startsOn,
  session_date: sessionDate,
  day_snapshot: { only: "one day" },
  swapped_slot: {
    ...(cycle[index]!.slots.find((s) => s.slot_key === "lunch") as unknown as Record<string, unknown>),
    source_external_id: "LN-999",
  } as never,
  planned_totals: { calories: 1, protein_g: 1, carbs_g: 1, fat_g: 1 },
  validation_result: { status: "VALID" },
});
const mergedCycle = merged.seven_day_cycle as typeof cycle;
assert.equal(mergedCycle.length, 7, "the 7-day plan is kept");
assert.equal(
  mergedCycle[index]!.slots.find((s) => s.slot_key === "lunch")!.source_external_id,
  "LN-999",
  "the shown day's slot is swapped",
);
for (let d = 0; d < 7; d += 1) {
  if (d === index) continue;
  assert.deepEqual(mergedCycle[d], cycle[d], `day ${d + 1} untouched`);
}
assert.deepEqual(
  mergeSwapIntoSnapshot({
    previous_snapshot: null,
    starts_on: null,
    session_date: sessionDate,
    day_snapshot: { only: "one day" },
    swapped_slot: undefined,
    planned_totals: { calories: 1, protein_g: 1, carbs_g: 1, fat_g: 1 },
    validation_result: {},
  }),
  { only: "one day" },
  "without a stored plan the single-day snapshot is used (previous behaviour)",
);

console.log("swap-scaling.test.ts: PASS");

// Allergy names are matched whatever the spelling (client form used «peanut», meals use «peanuts»).
import("../nutrition-assignment").then(({ allergenOverlap }) => {
  assert.deepEqual(allergenOverlap(["peanut"], ["peanuts", "milk"]), ["peanuts"], "peanut matches peanuts");
  assert.deepEqual(allergenOverlap(["wheat"], ["gluten"]), ["gluten"], "wheat matches gluten");
  assert.deepEqual(allergenOverlap(["milk"], ["egg"]), [], "different allergens do not match");
  console.log("allergen aliases: PASS");
});
