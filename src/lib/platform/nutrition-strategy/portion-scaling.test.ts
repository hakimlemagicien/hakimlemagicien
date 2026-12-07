import assert from "node:assert/strict";
import { getMealByExternalId, listMealLibrary } from "../meal-library";
import {
  applyPortions,
  ingredientRole,
  macroDistance,
  mealMacros,
  portionVariants,
  portionsOf,
  scaleMealByRole,
  scaleMealToTarget,
} from "./portion-scaling";

const meals = listMealLibrary();
const byKey = (externalId: string, key: string) =>
  getMealByExternalId(externalId)!.ingredients.find((line) => line.ingredient_key === key)!;

// Roles come from each line's own energy split.
assert.equal(ingredientRole(byKey("LN-001", "chicken")), "protein", "chicken is a protein source");
assert.equal(ingredientRole(byKey("LN-001", "rice")), "carb", "rice is a carb source");
assert.equal(ingredientRole(byKey("LN-001", "oil")), "fat", "olive oil is a fat source");
assert.equal(ingredientRole(byKey("BF-001", "egg")), "protein", "eggs are a protein source");
assert.equal(ingredientRole(byKey("BF-001", "oats")), "carb", "oats are a carb source");
assert.equal(ingredientRole(byKey("LN-001", "broccoli")), "fixed", "vegetables keep their amount");

// Unchanged portions reproduce the reference meal exactly (no invented values).
for (const meal of meals) {
  const same = applyPortions(meal, portionsOf(meal));
  assert.ok(Math.abs(same.calories - meal.calories) < 0.06, `${meal.external_id} identity calories`);
  assert.ok(Math.abs(same.protein_g - meal.protein_g) < 0.06, `${meal.external_id} identity protein`);
}

// Every variant stays inside every ingredient range and on its step grid; totals = sum of lines.
for (const meal of meals) {
  for (const variant of portionVariants(meal)) {
    let kcal = 0;
    for (const line of variant.ingredients) {
      const ref = meal.ingredients.find((item) => item.ingredient_key === line.ingredient_key)!;
      kcal += line.kcal;
      if (typeof ref.min_g === "number" && typeof ref.max_g === "number") {
        assert.ok(
          line.quantity >= ref.min_g - 1e-9 && line.quantity <= ref.max_g + 1e-9,
          `${meal.external_id} ${line.ingredient_key} ${line.quantity} within ${ref.min_g}-${ref.max_g}`,
        );
      }
    }
    assert.ok(Math.abs(kcal - variant.calories) < 0.5, `${meal.external_id} variant totals match lines`);
  }
}

// Protein first: raising only the protein factor raises protein, leaves carb lines untouched.
const lunch = getMealByExternalId("LN-001")!;
const moreProtein = scaleMealByRole(lunch, { protein: 1.5, carb: 1, fat: 1 });
assert.ok(moreProtein.protein_g > lunch.protein_g, "protein factor raises protein");
assert.equal(
  moreProtein.ingredients.find((l) => l.ingredient_key === "rice")!.quantity,
  byKey("LN-001", "rice").quantity,
  "carb line unchanged when only protein scales",
);

// Scaling toward a target gets closer than the reference meal.
const target = { calories: 800, protein_g: 70, carbs_g: 95, fat_g: 16 };
const tuned = scaleMealToTarget(lunch, target);
assert.ok(
  macroDistance(mealMacros(tuned), target) < macroDistance(mealMacros(lunch), target),
  "scaleMealToTarget moves toward the target",
);
assert.ok(tuned.calories > lunch.calories, "bigger target gives a bigger plate");

console.log("portion-scaling.test.ts: PASS");
