import assert from "node:assert/strict";
import library from "../platform/data/nutrition-library-v2.json";
import {
  categoryCounts,
  coachMealImage,
  filterCoachMeals,
  mealCategoryOf,
  type CoachMeal,
} from "./meal-library-v2";

// Build coach meals from the bundled V2 catalog (same rows as the database).
const meals: CoachMeal[] = (library as { meals: Array<Record<string, any>> }).meals.map((m, i) => ({
  id: String(i),
  external_id: m.external_id,
  name_ar: m.name_ar,
  name_en: m.name_en,
  description_ar: m.description_ar,
  meal_type: m.meal_type,
  subcategory: m.subcategory ?? null,
  calories: m.calories,
  protein_g: m.protein_g,
  carbs_g: m.carbs_g,
  fat_g: m.fat_g,
  fiber_g: m.fiber_g ?? null,
  total_time_minutes: m.preparation_time_minutes,
  cook_time_minutes: null,
  allergens: m.allergens,
  tags: m.dietary_tags.map((t: string) => t.toUpperCase()),
  steps_ar: m.preparation_steps_ar,
  status: "published",
  is_active: true,
  thumb: coachMealImage(m.external_id, "thumb"),
  cover: coachMealImage(m.external_id, "cover"),
  ingredients: m.ingredients.map((i: Record<string, any>) => ({
    key: i.ingredient_key,
    name_ar: i.name_ar,
    quantity: i.quantity,
    min_g: i.min_g ?? null,
    max_g: i.max_g ?? null,
    step_g: i.step_g ?? null,
    kcal: i.kcal,
  })),
}));

// Categories: 20 each, light snacks are the 10 LIGHT_SNACK pre-workout meals.
const counts = categoryCounts(meals);
assert.equal(counts.all, 100);
assert.equal(counts.breakfast, 20);
assert.equal(counts.lunch, 20);
assert.equal(counts.dinner, 20);
assert.equal(counts.post_workout, 20);
assert.equal(counts.light_snack, 10, "light snacks have their own tile");
assert.equal(counts.pre_workout, 10, "pre-workout meals without the light snacks");
assert.equal(
  mealCategoryOf({ meal_type: "pre_workout", subcategory: "LIGHT_SNACK" }),
  "light_snack",
);

// Filters combine; hidden meals only show when asked.
const lunchProtein = filterCoachMeals(meals, {
  category: "lunch",
  quick: ["high_protein"],
  query: "",
});
assert.ok(
  lunchProtein.length > 0 &&
    lunchProtein.every((m) => m.meal_type === "lunch" && m.tags.includes("HIGH_PROTEIN")),
);
const withHidden = meals.map((m, i) => (i === 0 ? { ...m, is_active: false } : m));
assert.equal(
  filterCoachMeals(withHidden, { category: "all", quick: [], query: "" }).length,
  99,
  "hidden meal not listed by default",
);
assert.equal(
  filterCoachMeals(withHidden, { category: "all", quick: ["hidden"], query: "" }).length,
  1,
  "hidden filter shows it",
);

// Search by meal or ingredient name (Arabic).
const chicken = filterCoachMeals(meals, { category: "all", quick: [], query: "دجاج" });
assert.ok(chicken.length > 3, "search finds chicken meals by ingredient");
assert.equal(coachMealImage("BF-001", "thumb"), "/nutrition/meals/BF-001/cover-thumb.webp");

console.log("meal-library-v2.test.ts: PASS");
