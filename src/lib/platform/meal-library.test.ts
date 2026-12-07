import { existsSync } from "node:fs";
import { join } from "node:path";
import {
  auditMealLibrary,
  dbMealCatalogIsV2,
  findContractAlternatives,
  getMealByExternalId,
  listMealLibrary,
  mealDeliveryPath,
  mealStorageObjectPath,
  MEAL_LIBRARY_FIRST_ID,
  mealMatchesType,
  listMealsByGoal,
  listMealsByType,
} from "./meal-library";
import { NUTRITION_MEAL_SLOTS } from "./nutrition-experience";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function assertEqual<T>(actual: T, expected: T, message: string) {
  const same = JSON.stringify(actual) === JSON.stringify(expected);
  if (!same) {
    throw new Error(
      `${message}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`,
    );
  }
}

export function runMealLibraryTests() {
  const meals = listMealLibrary();
  const ids = meals.map((meal) => meal.external_id);
  const audit = auditMealLibrary(meals);
  const publicRoot = join(process.cwd(), "public/nutrition/meals");

  assert(dbMealCatalogIsV2(meals), "current seed is recognized as Nutrition V2");
  assert(
    !dbMealCatalogIsV2([{ external_id: "BF-001", meal_type: "lunch" }]),
    "a wrong type layout is not treated as V2",
  );
  // Nutrition Library V2 (owner decision 2026-12-07): 100 meals, 20 per category, old MEAL-* catalog removed.
  const expectedIds = ["BF", "LN", "PRE", "POST", "DN"].flatMap((prefix) =>
    Array.from({ length: 20 }, (_, index) => `${prefix}-${String(index + 1).padStart(3, "0")}`),
  );
  assertEqual(new Set(ids).size, 100, "unique external_id");
  assertEqual([...ids].sort(), [...expectedIds].sort(), "complete V2 id set");
  assert(!ids.some((id) => id.startsWith("MEAL-")), "old MEAL-* catalog is gone");
  assertEqual(audit.duplicateExternalIds, [], "no duplicate meals");
  assertEqual(audit.brokenImageRefs, [], "image refs match external_id");
  assertEqual(audit.duplicateImageRefs, [], "no duplicate image assignment");
  assertEqual(audit.orphanImageRefs, [], "no orphan image refs");
  assertEqual(audit.imageStatusNotReady, [], "all images ready");

  for (const meal of meals) {
    assert(getMealByExternalId(meal.external_id), `readable ${meal.external_id}`);
    assert(
      meal.image.reference === `images/${meal.external_id}.png`,
      `${meal.external_id} image maps to its external_id`,
    );
    assert(
      !("completed" in meal) && !("skipped" in meal) && !("current" in meal),
      `${meal.external_id} must not carry user meal status`,
    );
    assert(
      meal.ingredients.every((ingredient) => ingredient.name_ar !== ingredient.name_en),
      `${meal.external_id} ingredients need Arabic names`,
    );
    assert(
      meal.preparation_steps_en.length > 0 &&
        meal.preparation_steps_en[0] !==
          "Prepare the listed ingredients using the stated cooking method; combine and serve.",
      `${meal.external_id} needs meal-specific English preparation`,
    );
    assert(meal.preparation_steps_ar.length > 0, `${meal.external_id} needs Arabic preparation`);
    const cover = join(publicRoot, meal.external_id, "cover.webp");
    const thumb = join(publicRoot, meal.external_id, "cover-thumb.webp");
    assert(existsSync(cover), `cover exists for ${meal.external_id}`);
    assert(existsSync(thumb), `thumb exists for ${meal.external_id}`);
    assertEqual(
      mealDeliveryPath(meal.external_id, "cover"),
      `/nutrition/meals/${meal.external_id}/cover.webp`,
      `${meal.external_id} cover url`,
    );
    assertEqual(
      mealStorageObjectPath(meal.external_id),
      `meals/${meal.external_id}/cover.webp`,
      `${meal.external_id} storage path uses external_id`,
    );
  }

  const breakfast = getMealByExternalId(MEAL_LIBRARY_FIRST_ID.breakfast);
  assert(breakfast, "BF-001 exists");
  const breakfastAlts = findContractAlternatives(breakfast);
  assert(breakfastAlts.length > 0, "breakfast has library alternatives");
  assert(
    breakfastAlts.every((item) => item.meal_type === "breakfast"),
    "alternatives stay on the same meal_type",
  );
  assert(
    breakfastAlts.every((item) => item.external_id !== breakfast.external_id),
    "alternatives exclude the source meal",
  );

  for (const [type, id] of Object.entries(MEAL_LIBRARY_FIRST_ID)) {
    assertEqual(getMealByExternalId(id)?.meal_type, type, `${id} is ${type}`);
  }
  assertEqual(listMealsByType("breakfast").length, 20, "v2 breakfast count");
  assertEqual(listMealsByType("lunch").length, 20, "v2 lunch count");
  assertEqual(listMealsByType("dinner").length, 20, "v2 dinner count");
  assertEqual(listMealsByType("pre_workout").length, 20, "v2 pre_workout count");
  assertEqual(listMealsByType("post_workout").length, 20, "v2 post_workout count");
  // Evening snack slot = the 10 light pre-workout snacks (owner decision 2026-12-07).
  const snacks = listMealsByType("snack");
  assertEqual(snacks.length, 10, "light snacks fill the snack slot");
  assert(
    snacks.every((meal) => meal.meal_type === "pre_workout" && meal.subcategory === "LIGHT_SNACK"),
    "snack slot uses light pre-workout snacks only",
  );
  assert(snacks.every((meal) => mealMatchesType(meal, "snack")), "snack predicate agrees");

  const fatLossBreakfast = listMealsByType("breakfast").filter((meal) =>
    meal.suitable_goals.includes("fat_loss"),
  );
  const muscleGainLunch = listMealsByType("lunch").filter((meal) =>
    meal.suitable_goals.includes("muscle_gain"),
  );
  assert(fatLossBreakfast.length > 0, "breakfasts are ranked for fat_loss");
  assert(muscleGainLunch.length > 0, "lunches are ranked for muscle_gain");
  const fatLossOrdered = listMealsByGoal("fat_loss");
  assert(
    fatLossOrdered.every((meal, index) => {
      if (index === 0) return true;
      return fatLossOrdered[index - 1].calories <= meal.calories;
    }),
    "fat_loss list is ordered by calories",
  );

  // Allergen keys use the app vocabulary; oats count as gluten (owner decision 2026-12-07).
  const appAllergens = new Set(["egg", "fish", "gluten", "milk", "peanuts", "sesame", "shellfish", "soy", "tree_nuts"]);
  for (const meal of meals) {
    assert(meal.allergens.every((a) => appAllergens.has(a)), `${meal.external_id} allergens use app keys`);
    if (meal.ingredients.some((i) => i.ingredient_key === "oats")) {
      assert(meal.allergens.includes("gluten"), `${meal.external_id} with oats is tagged gluten`);
    }
  }

  assertEqual(NUTRITION_MEAL_SLOTS.length, 6, "dashboard composes six deterministic plan slots");
  assertEqual(NUTRITION_MEAL_SLOTS[0]?.defaultMeal.id.startsWith("BF-"), true, "breakfast default");
  assertEqual(
    NUTRITION_MEAL_SLOTS.map((slot) => slot.id),
    ["breakfast", "lunch", "pre_workout", "post_workout", "evening_meal", "dinner"],
    "default after-lunch ordering",
  );
  assertEqual(
    NUTRITION_MEAL_SLOTS[2]?.defaultMeal.id.startsWith("PRE-"),
    true,
    "pre-workout meal is approved library content",
  );
  assertEqual(
    NUTRITION_MEAL_SLOTS[3]?.defaultMeal.id.startsWith("POST-"),
    true,
    "post-workout meal is approved library content",
  );
  assertEqual(
    NUTRITION_MEAL_SLOTS[0]?.defaultMeal.calories,
    getMealByExternalId(NUTRITION_MEAL_SLOTS[0]!.defaultMeal.id)?.calories,
    "slot calories follow V2",
  );

  for (const slot of NUTRITION_MEAL_SLOTS) {
    const allowed = new Set([slot.defaultMeal.id, ...slot.alternatives.map((item) => item.id)]);
    for (const option of [slot.defaultMeal, ...slot.alternatives]) {
      assert(allowed.has(option.id), `${slot.id} option ${option.id} is contract-approved`);
      const record = getMealByExternalId(option.id);
      assert(record, `plan option ${option.id} exists in library`);
      assertEqual(option.calories, record.calories, `${option.id} calories unchanged`);
      assertEqual(option.protein, record.protein_g, `${option.id} protein unchanged`);
      assertEqual(option.carbs, record.carbs_g, `${option.id} carbs unchanged`);
      assertEqual(option.fat, record.fat_g, `${option.id} fat unchanged`);
    }
  }
}

runMealLibraryTests();
console.log("meal library tests passed");
