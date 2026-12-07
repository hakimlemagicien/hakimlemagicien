/**
 * Coach meal library — phone-first (owner request 2026-12-07).
 * One shared Nutrition V2 library (100 meals): browse by category photo tiles, quick filters, a meal page with
 * the ingredient ranges the portion engine uses, and hide/show with a warning when active plans use the meal.
 */
import { supabase } from "@/integrations/supabase/client";

export type MealCategoryId =
  | "all"
  | "breakfast"
  | "lunch"
  | "dinner"
  | "pre_workout"
  | "post_workout"
  | "light_snack";

export const MEAL_CATEGORIES: Array<{ id: MealCategoryId; label: string; hint: string }> = [
  { id: "all", label: "الكل", hint: "كل الوجبات" },
  { id: "breakfast", label: "الفطور", hint: "وجبة الصباح" },
  { id: "lunch", label: "الغداء", hint: "الوجبة الرئيسية" },
  { id: "dinner", label: "العشاء", hint: "وجبة المساء" },
  { id: "pre_workout", label: "قبل التمرين", hint: "وجبة قبل التمرين بساعتين" },
  { id: "light_snack", label: "سناك خفيف", hint: "قبل التمرين وسناك المساء" },
  { id: "post_workout", label: "بعد التمرين", hint: "وجبة التعافي" },
];

export type QuickFilterId =
  | "high_protein"
  | "low_fat"
  | "vegetarian"
  | "quick"
  | "no_cooking"
  | "dairy_free"
  | "hidden";

export const QUICK_FILTERS: Array<{ id: QuickFilterId; label: string }> = [
  { id: "high_protein", label: "غني بالبروتين" },
  { id: "low_fat", label: "قليل الدهون" },
  { id: "vegetarian", label: "نباتي" },
  { id: "quick", label: "سريع (≤15 د)" },
  { id: "no_cooking", label: "بدون طهي" },
  { id: "dairy_free", label: "بدون ألبان" },
  { id: "hidden", label: "مخفية عن العملاء" },
];

export const ALLERGEN_AR: Record<string, string> = {
  milk: "حليب",
  egg: "بيض",
  gluten: "غلوتين",
  fish: "سمك",
  tree_nuts: "مكسرات",
  peanuts: "فول سوداني",
  sesame: "سمسم",
  soy: "صويا",
  shellfish: "محار",
};

export const TAG_AR: Record<string, string> = {
  HIGH_PROTEIN: "غني بالبروتين",
  HIGH_CARB: "غني بالكربوهيدرات",
  LOW_FAT: "قليل الدهون",
  HIGH_FIBER: "غني بالألياف",
  OMEGA_3: "أوميغا 3",
  VEGETARIAN: "نباتي",
  VEGAN: "نباتي بالكامل",
  DAIRY_FREE: "بدون ألبان",
  QUICK_PREP: "سريع التحضير",
  NO_COOKING: "بدون طهي",
  MEAL_PREP_FRIENDLY: "مناسب للتحضير المسبق",
  EASY_DIGESTION: "سهل الهضم",
};

export type CoachMealIngredient = {
  key: string;
  name_ar: string;
  quantity: number;
  min_g: number | null;
  max_g: number | null;
  step_g: number | null;
  kcal: number;
};

export type CoachMeal = {
  id: string;
  external_id: string;
  name_ar: string;
  name_en: string;
  description_ar: string;
  meal_type: string;
  subcategory: string | null;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number | null;
  total_time_minutes: number | null;
  cook_time_minutes: number | null;
  allergens: string[];
  tags: string[];
  steps_ar: string[];
  status: string;
  is_active: boolean;
  thumb: string;
  cover: string;
  ingredients: CoachMealIngredient[];
};

const num = (value: unknown) => {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};
const numOrNull = (value: unknown) => (value == null ? null : num(value));

/** Images of the V2 library are served by the app itself (public folder), never from Storage. */
export function coachMealImage(externalId: string, variant: "thumb" | "cover") {
  return `/nutrition/meals/${externalId}/${variant === "thumb" ? "cover-thumb" : "cover"}.webp`;
}

export function mealCategoryOf(meal: Pick<CoachMeal, "meal_type" | "subcategory">): MealCategoryId {
  if (meal.meal_type === "pre_workout" && meal.subcategory === "LIGHT_SNACK") return "light_snack";
  if (meal.meal_type === "snack") return "light_snack";
  return (MEAL_CATEGORIES.find((c) => c.id === meal.meal_type)?.id ?? "all") as MealCategoryId;
}

export function matchesQuickFilter(meal: CoachMeal, filter: QuickFilterId): boolean {
  switch (filter) {
    case "high_protein":
      return meal.tags.includes("HIGH_PROTEIN");
    case "low_fat":
      return meal.tags.includes("LOW_FAT");
    case "vegetarian":
      return meal.tags.includes("VEGETARIAN") || meal.tags.includes("VEGAN");
    case "quick":
      return meal.total_time_minutes != null && meal.total_time_minutes <= 15;
    case "no_cooking":
      return meal.tags.includes("NO_COOKING") || meal.cook_time_minutes === 0;
    case "dairy_free":
      return meal.tags.includes("DAIRY_FREE") || !meal.allergens.includes("milk");
    case "hidden":
      return !meal.is_active;
  }
}

export function filterCoachMeals(
  meals: CoachMeal[],
  input: { category: MealCategoryId; quick: QuickFilterId[]; query: string },
): CoachMeal[] {
  const q = input.query.trim().toLocaleLowerCase("ar");
  return (
    meals
      .filter((meal) => input.category === "all" || mealCategoryOf(meal) === input.category)
      .filter((meal) => input.quick.every((f) => matchesQuickFilter(meal, f)))
      // Hidden meals only appear when asked for, so the library shows what clients can receive.
      .filter((meal) => input.quick.includes("hidden") || meal.is_active)
      .filter(
        (meal) =>
          !q ||
          [meal.name_ar, meal.name_en, meal.external_id, ...meal.ingredients.map((i) => i.name_ar)]
            .join(" ")
            .toLocaleLowerCase("ar")
            .includes(q),
      )
      .sort((a, b) => a.external_id.localeCompare(b.external_id, "en", { numeric: true }))
  );
}

export function categoryCounts(meals: CoachMeal[]): Record<MealCategoryId, number> {
  const counts = Object.fromEntries(MEAL_CATEGORIES.map((c) => [c.id, 0])) as Record<
    MealCategoryId,
    number
  >;
  for (const meal of meals) {
    if (!meal.is_active) continue;
    counts.all += 1;
    counts[mealCategoryOf(meal)] += 1;
  }
  return counts;
}

function mapMeal(row: Record<string, unknown>): CoachMeal {
  const tags = (row.nutrition_tags as { all?: string[] } | null)?.all ?? [];
  const ingredients = ((row.meal_ingredients as Record<string, unknown>[] | null) ?? [])
    .sort((a, b) => num(a.ingredient_order) - num(b.ingredient_order))
    .map((i) => ({
      key: String(i.ingredient_key),
      name_ar: String(i.name_ar),
      quantity: num(i.quantity),
      min_g: numOrNull(i.min_g),
      max_g: numOrNull(i.max_g),
      step_g: numOrNull(i.step_g),
      kcal: num(i.kcal),
    }));
  const externalId = String(row.external_id);
  return {
    id: String(row.id),
    external_id: externalId,
    name_ar: String(row.name_ar),
    name_en: String(row.name_en ?? ""),
    description_ar: String(row.description_ar ?? ""),
    meal_type: String(row.meal_type),
    subcategory: (row.subcategory as string | null) ?? null,
    calories: num(row.calories),
    protein_g: num(row.protein_g),
    carbs_g: num(row.carbs_g),
    fat_g: num(row.fat_g),
    fiber_g: numOrNull(row.fiber_g),
    total_time_minutes: numOrNull(row.total_time_minutes ?? row.preparation_time_minutes),
    cook_time_minutes: numOrNull(row.cook_time_minutes),
    allergens: (row.allergens as string[] | null) ?? [],
    tags,
    steps_ar: (row.preparation_steps_ar as string[] | null) ?? [],
    status: String(row.status),
    is_active: Boolean(row.is_active),
    thumb: coachMealImage(externalId, "thumb"),
    cover: coachMealImage(externalId, "cover"),
    ingredients,
  };
}

/** Whole library in one read (admin RLS) — 100 rows, filtered on the phone. */
export async function fetchCoachMeals(): Promise<CoachMeal[]> {
  const { data, error } = await supabase
    .from("meals")
    .select(
      "id, external_id, name_ar, name_en, description_ar, meal_type, subcategory, calories, protein_g, carbs_g, fat_g, fiber_g, total_time_minutes, cook_time_minutes, preparation_time_minutes, allergens, nutrition_tags, preparation_steps_ar, status, is_active, meal_ingredients(ingredient_order, ingredient_key, name_ar, quantity, min_g, max_g, step_g, kcal)",
    )
    .not("external_id", "like", "MEAL-%");
  if (error) throw error;
  return ((data ?? []) as unknown as Record<string, unknown>[]).map(mapMeal);
}

/** How many active client plans (any day of their 7-day cycle) serve each meal. */
export async function fetchMealPlanUsage(): Promise<Record<string, number>> {
  const { data, error } = await supabase
    .from("client_nutrition_assignments")
    .select("resolved_snapshot")
    .in("status", ["active", "scheduled"]);
  if (error) return {};
  const usage: Record<string, number> = {};
  for (const row of (data ?? []) as Array<{ resolved_snapshot: Record<string, unknown> | null }>) {
    const ids = new Set<string>();
    const cycle =
      (row.resolved_snapshot?.seven_day_cycle as Array<{
        slots?: Array<{ source_external_id?: string }>;
      }>) ?? [];
    for (const day of cycle)
      for (const slot of day.slots ?? [])
        if (slot.source_external_id) ids.add(slot.source_external_id);
    for (const id of ids) usage[id] = (usage[id] ?? 0) + 1;
  }
  return usage;
}

export async function setCoachMealVisible(id: string, visible: boolean): Promise<void> {
  const { error } = await supabase.rpc("admin_set_meal_status", {
    p_id: id,
    p_status: visible ? "published" : "archived",
  });
  if (error) throw error;
}
