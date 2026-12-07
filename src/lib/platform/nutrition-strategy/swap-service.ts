import { getMealByExternalId, type MealLibraryRecord } from "../meal-library";
import { allergenOverlap } from "../nutrition-assignment";
import { SWAP_MAX_CALORIE_DELTA_PCT, SWAP_MAX_PROTEIN_DELTA_G } from "./constants";
import { isMealSafeForNutritionSlot } from "./nutrition-template-contract";
import { mealMacros, portionsOf, scaleMealToTarget } from "./portion-scaling";
import { validateNutritionPlan } from "./validate-nutrition-plan";
import type {
  AllergyState,
  AssignedMeal,
  MacroTotals,
  NutritionFailClosedOutcome,
  NutritionSlotKey,
  NutritionTarget,
  ResolvedNutritionDay,
} from "./types";

/** The rest of the day (other slots' totals) and its target, so a swap keeps the whole day valid. */
export type SwapDayContext = { others: MacroTotals; target: NutritionTarget };

function addMacros(a: MacroTotals, b: MacroTotals): MacroTotals {
  return {
    calories: a.calories + b.calories,
    protein_g: a.protein_g + b.protein_g,
    carbs_g: a.carbs_g + b.carbs_g,
    fat_g: a.fat_g + b.fat_g,
  };
}

/**
 * The swapped-in meal, scaled per ingredient (within its ranges and the slot's safety contract) to the
 * portion of the meal it replaces (owner request 2026-12-07). With a day context, versions that keep the
 * whole day valid win, so an alternative shown to the client is one the swap will accept.
 */
export function scaledSwapMeal(
  from: AssignedMeal,
  toExternalId: string,
  day?: SwapDayContext,
): MealLibraryRecord | null {
  const toMeal = getMealByExternalId(toExternalId);
  if (!toMeal) return null;
  const scaled = scaleMealToTarget(toMeal, from.macros, (meal) => swapAcceptable(from, meal, day));
  if (isMealSafeForNutritionSlot(from.slot_key, scaled)) return scaled;
  return isMealSafeForNutritionSlot(from.slot_key, toMeal) ? toMeal : null;
}

/** Slot safety + swap contract + (with a day context) the whole day stays valid. */
function swapAcceptable(from: AssignedMeal, meal: MealLibraryRecord, day?: SwapDayContext): boolean {
  return (
    isMealSafeForNutritionSlot(from.slot_key, meal) &&
    withinSwapContract(meal, from.macros) &&
    (!day ||
      validateNutritionPlan({
        target: day.target,
        planned_totals: addMacros(day.others, mealMacros(meal)),
        allergy_safe: true,
      }).status !== "INVALID")
  );
}

/** Totals of every counted slot except `slotKey` — the fixed part of the day during a swap. */
export function swapDayContext(
  day: ResolvedNutritionDay,
  slotKey: NutritionSlotKey,
  target: NutritionTarget,
): SwapDayContext {
  return {
    others: sumCountableTotals(
      day,
      day.assigned_meals.filter((meal) => meal.slot_key !== slotKey),
    ),
    target,
  };
}

function withinSwapContract(meal: MealLibraryRecord, macros: MacroTotals): boolean {
  const calDelta = (Math.abs(meal.calories - macros.calories) / Math.max(macros.calories, 1)) * 100;
  return calDelta <= SWAP_MAX_CALORIE_DELTA_PCT && Math.abs(meal.protein_g - macros.protein_g) <= SWAP_MAX_PROTEIN_DELTA_G;
}

export function mealLevelSwapEligible(
  from: AssignedMeal,
  toExternalId: string,
  allergy: AllergyState,
  day?: SwapDayContext,
): boolean {
  const toMeal = getMealByExternalId(toExternalId);
  if (!toMeal) return false;
  if (toMeal.meal_type !== from.meal.meal_type) return false;
  if (allergy.status === "KNOWN_ALLERGIES") {
    const overlap = allergenOverlap(allergy.allergens, toMeal.allergens);
    if (overlap.length > 0) return false;
  }
  const scaled = scaledSwapMeal(from, toExternalId, day);
  return scaled !== null && swapAcceptable(from, scaled, day);
}

function sumCountableTotals(
  day: ResolvedNutritionDay,
  meals: AssignedMeal[],
): MacroTotals {
  return meals.reduce(
    (sum, m) => {
      const slot = day.ordered_slots.find((s) => s.slot_key === m.slot_key);
      if (!slot?.counts_toward_day_totals) return sum;
      if (slot.slot_state === "NOT_REQUIRED" || slot.slot_state === "SATISFIED_BY_OTHER_MEAL") {
        return sum;
      }
      return {
        calories: sum.calories + m.macros.calories,
        protein_g: sum.protein_g + m.macros.protein_g,
        carbs_g: sum.carbs_g + m.macros.carbs_g,
        fat_g: sum.fat_g + m.macros.fat_g,
      };
    },
    { calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0 },
  );
}

export function applySwapWithWholeDayValidation(input: {
  day: ResolvedNutritionDay;
  target: NutritionTarget;
  slot_key: NutritionSlotKey;
  to_external_id: string;
  allergy: AllergyState;
}): ResolvedNutritionDay | NutritionFailClosedOutcome {
  const from = input.day.assigned_meals.find((m) => m.slot_key === input.slot_key);
  if (!from) {
    return { code: "SWAP_NOT_ALLOWED", message: "Slot has no assigned meal" };
  }

  const dayContext = swapDayContext(input.day, input.slot_key, input.target);
  if (!mealLevelSwapEligible(from, input.to_external_id, input.allergy, dayContext)) {
    return { code: "SWAP_NOT_ALLOWED", message: "Meal-level swap contract failed" };
  }

  const toMeal = scaledSwapMeal(from, input.to_external_id, dayContext)!;
  const swappedMeals = input.day.assigned_meals.map((m) =>
    m.slot_key === input.slot_key
      ? {
          ...m,
          external_id: input.to_external_id,
          meal: toMeal,
          servings: 1,
          macros: mealMacros(toMeal),
          ingredient_portions: portionsOf(toMeal),
        }
      : m,
  );

  const planned_totals = sumCountableTotals(input.day, swappedMeals);
  const validation = validateNutritionPlan({
    target: input.target,
    planned_totals,
    allergy_safe: true,
  });

  if (validation.status === "INVALID") {
    return { code: "SWAP_NOT_ALLOWED", message: "Whole-day validation failed after swap" };
  }

  return {
    ...input.day,
    assigned_meals: swappedMeals,
    planned_totals,
    validation_result: validation,
    decision_trace: [
      ...input.day.decision_trace,
      { code: "SWAP_REQUEST", message: `Swapped ${from.external_id} → ${input.to_external_id}` },
    ],
  };
}
