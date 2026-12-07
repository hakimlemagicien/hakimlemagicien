/**
 * Per-ingredient portion scaling (Nutrition Library V2, owner decision 2026-12-07).
 *
 * One shared meal library serves every goal; what changes per client is the grams. Each ingredient line of a
 * V2 meal carries an adjustment contract (min_g / max_g / step_g). Ingredients are grouped by role and scaled
 * by role: the protein source first, then the carbohydrate source, fat last; vegetables, water and spices keep
 * their reference amount. Quantities are snapped to the ingredient's step and clamped to its range, and every
 * total is recomputed from the per-gram values of the reference line — never invented.
 */
import type { MealLibraryIngredient, MealLibraryRecord } from "../meal-library";
import type { MacroTotals } from "./types";

export type IngredientRole = "protein" | "carb" | "fat" | "fixed";
export type RoleFactors = { protein: number; carb: number; fat: number };

/** Ingredient grams of a scaled meal, keyed by ingredient_key (persisted with the plan). */
export type IngredientPortions = Record<string, number>;

const PROTEIN_FACTORS = [0.5, 0.6, 0.75, 0.9, 1, 1.25, 1.5, 1.75];
const CARB_FACTORS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5];
const FAT_FACTORS = [0.5, 1, 1.5];

/** Fallback range when an ingredient has no adjustment contract (older catalog rows). */
const DEFAULT_MIN_FACTOR = 0.5;
const DEFAULT_MAX_FACTOR = 2;

function perGram(line: MealLibraryIngredient) {
  const q = line.quantity > 0 ? line.quantity : 1;
  return {
    kcal: line.kcal / q,
    protein: line.protein_g / q,
    carbs: line.carbs_g / q,
    fat: line.fat_g / q,
    fiber: (line.fiber_g ?? 0) / q,
  };
}

/**
 * Role from the line's own energy split (per 100 g):
 * - protein ≥ 30 % of energy → protein source (chicken, fish, eggs, Greek yogurt, cottage cheese)
 * - fat ≥ 60 % of energy → fat source (olive oil, nut butters)
 * - < 60 kcal / 100 g → fixed (vegetables, juice, water, spices) — keeps the plate familiar
 * - otherwise → carbohydrate source (oats, rice, bread, pasta, potato, fruit, legumes, milk)
 */
export function ingredientRole(line: MealLibraryIngredient): IngredientRole {
  const g = perGram(line);
  const kcal100 = g.kcal * 100;
  if (kcal100 <= 0.5) return "fixed";
  const proteinShare = (g.protein * 4) / g.kcal;
  const fatShare = (g.fat * 9) / g.kcal;
  if (proteinShare >= 0.3) return "protein";
  if (fatShare >= 0.6) return "fat";
  if (kcal100 < 60) return "fixed";
  return "carb";
}

function rangeOf(line: MealLibraryIngredient) {
  const min = typeof line.min_g === "number" ? line.min_g : line.quantity * DEFAULT_MIN_FACTOR;
  const max = typeof line.max_g === "number" ? line.max_g : line.quantity * DEFAULT_MAX_FACTOR;
  const step = typeof line.step_g === "number" && line.step_g > 0 ? line.step_g : 1;
  return { min, max, step };
}

function snap(value: number, min: number, max: number, step: number): number {
  const snapped = Math.round(value / step) * step;
  const clamped = Math.min(max, Math.max(min, snapped));
  return Math.round(clamped * 10) / 10;
}

const r2 = (value: number) => Math.round(value * 100) / 100;

export function scaledQuantity(line: MealLibraryIngredient, factors: RoleFactors): number {
  const role = ingredientRole(line);
  if (role === "fixed") return line.quantity;
  const factor = role === "protein" ? factors.protein : role === "carb" ? factors.carb : factors.fat;
  const { min, max, step } = rangeOf(line);
  return snap(line.quantity * factor, min, max, step);
}

/** A copy of the meal with every ingredient at the given grams and all totals recomputed. */
export function applyPortions(meal: MealLibraryRecord, portions: IngredientPortions): MealLibraryRecord {
  let kcal = 0;
  let protein = 0;
  let carbs = 0;
  let fat = 0;
  let fiber = 0;
  let serving = 0;
  const ingredients = meal.ingredients.map((line) => {
    const quantity = portions[line.ingredient_key] ?? line.quantity;
    const g = perGram(line);
    const next: MealLibraryIngredient = {
      ...line,
      quantity,
      kcal: r2(g.kcal * quantity),
      protein_g: r2(g.protein * quantity),
      carbs_g: r2(g.carbs * quantity),
      fat_g: r2(g.fat * quantity),
      ...(line.fiber_g != null ? { fiber_g: r2(g.fiber * quantity) } : {}),
    };
    kcal += g.kcal * quantity;
    protein += g.protein * quantity;
    carbs += g.carbs * quantity;
    fat += g.fat * quantity;
    fiber += g.fiber * quantity;
    serving += quantity;
    return next;
  });
  return {
    ...meal,
    ingredients,
    calories: r2(kcal),
    protein_g: r2(protein),
    carbs_g: r2(carbs),
    fat_g: r2(fat),
    ...(meal.fiber_g != null ? { fiber_g: r2(fiber) } : {}),
    serving_size: r2(serving),
    qa: meal.qa ? { ...meal.qa, derived_fiber_g: r2(fiber) } : meal.qa,
  };
}

export function portionsFor(meal: MealLibraryRecord, factors: RoleFactors): IngredientPortions {
  const portions: IngredientPortions = {};
  for (const line of meal.ingredients) portions[line.ingredient_key] = scaledQuantity(line, factors);
  return portions;
}

export function scaleMealByRole(meal: MealLibraryRecord, factors: RoleFactors): MealLibraryRecord {
  return applyPortions(meal, portionsFor(meal, factors));
}

/** Uniform scale (all roles by the same factor) — the coarse step the day planner starts from. */
export function scaleMealUniform(meal: MealLibraryRecord, factor: number): MealLibraryRecord {
  return scaleMealByRole(meal, { protein: factor, carb: factor, fat: factor });
}

export function mealMacros(meal: MealLibraryRecord): MacroTotals {
  return { calories: meal.calories, protein_g: meal.protein_g, carbs_g: meal.carbs_g, fat_g: meal.fat_g };
}

/** Distinct role-scaled versions of a meal across the factor grid (duplicates after clamping removed). */
export function portionVariants(meal: MealLibraryRecord): MealLibraryRecord[] {
  const seen = new Set<string>();
  const out: MealLibraryRecord[] = [];
  for (const protein of PROTEIN_FACTORS) {
    for (const carb of CARB_FACTORS) {
      for (const fat of FAT_FACTORS) {
        const portions = portionsFor(meal, { protein, carb, fat });
        const key = meal.ingredients.map((line) => portions[line.ingredient_key]).join("|");
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(applyPortions(meal, portions));
      }
    }
  }
  return out;
}

export function portionsOf(meal: MealLibraryRecord): IngredientPortions {
  return Object.fromEntries(meal.ingredients.map((line) => [line.ingredient_key, line.quantity]));
}

function distance(actual: number, expected: number): number {
  return Math.abs(actual - expected) / Math.max(expected, 1);
}

/** Weighted distance to a macro target: protein first, then calories, carbs, fat. */
export function macroDistance(actual: MacroTotals, target: MacroTotals): number {
  return (
    distance(actual.protein_g, target.protein_g) * 4 +
    distance(actual.calories, target.calories) * 3 +
    distance(actual.carbs_g, target.carbs_g) * 2 +
    distance(actual.fat_g, target.fat_g) * 2
  );
}

/**
 * The version of a meal (within its ranges) closest to a slot target — used for swaps. When `accept` is
 * given, versions that satisfy it (e.g. the swap contract) win over closer ones that do not.
 */
export function scaleMealToTarget(
  meal: MealLibraryRecord,
  target: MacroTotals,
  accept?: (meal: MealLibraryRecord) => boolean,
): MealLibraryRecord {
  let best = meal;
  let bestOk = accept ? accept(meal) : true;
  let bestScore = macroDistance(mealMacros(meal), target);
  for (const variant of portionVariants(meal)) {
    const ok = accept ? accept(variant) : true;
    const score = macroDistance(mealMacros(variant), target);
    if ((ok && !bestOk) || (ok === bestOk && score < bestScore - 1e-9)) {
      best = variant;
      bestOk = ok;
      bestScore = score;
    }
  }
  return best;
}

/**
 * Tune the grams of an already chosen day toward the daily target (coordinate descent over slots).
 * Each pass re-picks, for one slot at a time, the version of the SAME meal (scaled from its reference
 * recipe) that most improves the day. `score` is the planner's day scorer so both stages agree on "better";
 * `allowed` keeps every slot within its safety contract (e.g. the conservative pre-workout limits).
 */
export function refineDayPortions(
  entries: Array<{ reference: MealLibraryRecord; current: MealLibraryRecord; allowed?: (meal: MealLibraryRecord) => boolean }>,
  score: (totals: MacroTotals) => number,
  passes = 4,
): MealLibraryRecord[] {
  const options = entries.map(({ reference, current, allowed }) =>
    [current, ...portionVariants(reference)].filter((meal) => !allowed || allowed(meal)),
  );
  const chosen = entries.map(({ current }) => current);
  const add = (a: MacroTotals, m: MealLibraryRecord): MacroTotals => ({
    calories: a.calories + m.calories,
    protein_g: a.protein_g + m.protein_g,
    carbs_g: a.carbs_g + m.carbs_g,
    fat_g: a.fat_g + m.fat_g,
  });
  const zero: MacroTotals = { calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0 };
  let bestScore = score(chosen.reduce(add, zero));
  for (let pass = 0; pass < passes; pass += 1) {
    let improved = false;
    for (let index = 0; index < chosen.length; index += 1) {
      const others = chosen.reduce((t, m, i) => (i === index ? t : add(t, m)), zero);
      for (const option of options[index]!) {
        const s = score(add(others, option));
        if (s < bestScore - 1e-9) {
          bestScore = s;
          chosen[index] = option;
          improved = true;
        }
      }
    }
    if (!improved) break;
  }
  return chosen;
}
