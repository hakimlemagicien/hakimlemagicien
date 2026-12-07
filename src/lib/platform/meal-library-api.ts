import { supabase } from "@/integrations/supabase/client";
import {
  setMealLibraryCatalog,
  type MealLibraryIngredient,
  type MealLibraryRecord,
  type MealSubstitutionProfile,
  type MealType,
} from "@/lib/platform/meal-library";

export type MealLibrarySource = "supabase" | "json";

type MealRow = {
  external_id: string;
  subcategory?: string | null;
  fiber_g?: number | string | null;
  name_ar: string;
  name_en: string;
  description_ar: string | null;
  description_en: string | null;
  meal_type: MealType;
  suitable_goals: string[];
  dietary_tags: string[];
  allergens: string[];
  calories: number | string;
  protein_g: number | string;
  carbs_g: number | string;
  fat_g: number | string;
  serving_size: number | string;
  serving_unit: string;
  yield_servings: number | string;
  preparation_steps_ar: string[];
  preparation_steps_en: string[];
  preparation_time_minutes: number | null;
  image_master_path: string | null;
  image_thumb_path: string | null;
  image_path: string | null;
  image_status: string;
  image_alt_ar: string | null;
  image_alt_en: string | null;
  status: string;
  review_status: string | null;
  notes: string | null;
  substitution_profile: MealSubstitutionProfile | Record<string, unknown>;
  qa: MealLibraryRecord["qa"] | Record<string, unknown>;
  meal_ingredients: IngredientRow[] | null;
};

type IngredientRow = {
  ingredient_order: number | string;
  ingredient_key: string;
  name_en: string;
  name_ar: string;
  quantity: number | string;
  unit: string;
  kcal: number | string | null;
  protein_g: number | string | null;
  carbs_g: number | string | null;
  fat_g: number | string | null;
  source: string | null;
  source_query_url: string | null;
  fiber_g?: number | string | null;
  weighing_state?: string | null;
  min_g?: number | string | null;
  max_g?: number | string | null;
  step_g?: number | string | null;
};

function num(value: number | string | null | undefined): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function mapIngredient(row: IngredientRow): MealLibraryIngredient {
  return {
    ingredient_order: num(row.ingredient_order),
    ingredient_key: row.ingredient_key,
    name_en: row.name_en,
    name_ar: row.name_ar,
    quantity: num(row.quantity),
    unit: row.unit,
    kcal: num(row.kcal),
    protein_g: num(row.protein_g),
    carbs_g: num(row.carbs_g),
    fat_g: num(row.fat_g),
    source: row.source ?? "",
    source_query_url: row.source_query_url ?? "",
    ...(row.fiber_g != null ? { fiber_g: num(row.fiber_g) } : {}),
    ...(row.weighing_state ? { weighing_state: row.weighing_state } : {}),
    ...(row.min_g != null ? { min_g: num(row.min_g) } : {}),
    ...(row.max_g != null ? { max_g: num(row.max_g) } : {}),
    ...(row.step_g != null ? { step_g: num(row.step_g) } : {}),
  };
}

function mapMeal(row: MealRow, signedUrls: Record<string, string>): MealLibraryRecord {
  const ingredients = [...(row.meal_ingredients ?? [])]
    .sort((a, b) => num(a.ingredient_order) - num(b.ingredient_order))
    .map(mapIngredient);
  const storedPath = row.image_master_path || row.image_path || row.image_thumb_path;
  const imageRef =
    (storedPath && signedUrls[storedPath]) ||
    (storedPath && /^https?:\/\//i.test(storedPath) ? storedPath : null) ||
    `images/${row.external_id}.png`;

  return {
    external_id: row.external_id,
    ...(row.subcategory ? { subcategory: row.subcategory } : {}),
    ...(row.fiber_g != null ? { fiber_g: num(row.fiber_g) } : {}),
    name_ar: row.name_ar,
    name_en: row.name_en,
    description_ar: row.description_ar ?? "",
    description_en: row.description_en ?? "",
    meal_type: row.meal_type,
    suitable_goals: row.suitable_goals ?? [],
    dietary_tags: row.dietary_tags ?? [],
    allergens: row.allergens ?? [],
    calories: num(row.calories),
    protein_g: num(row.protein_g),
    carbs_g: num(row.carbs_g),
    fat_g: num(row.fat_g),
    serving_size: num(row.serving_size),
    serving_unit: row.serving_unit,
    yield_servings: num(row.yield_servings),
    ingredients,
    preparation_steps_ar: row.preparation_steps_ar ?? [],
    preparation_steps_en: row.preparation_steps_en ?? [],
    preparation_time_minutes: row.preparation_time_minutes ?? 0,
    image: {
      reference: imageRef,
      status: row.image_status,
      alt_ar: row.image_alt_ar ?? row.name_ar,
      alt_en: row.image_alt_en ?? row.name_en,
    },
    image_status: row.image_status,
    status: row.status,
    review_status: row.review_status ?? "",
    notes: row.notes ?? "",
    substitution_profile: row.substitution_profile as MealSubstitutionProfile,
    qa: row.qa as MealLibraryRecord["qa"],
  };
}

export async function fetchMealLibraryFromSupabase(): Promise<MealLibraryRecord[]> {
  const { data, error } = await supabase
    .from("meals")
    .select(
      `
      external_id,
      subcategory,
      fiber_g,
      name_ar,
      name_en,
      description_ar,
      description_en,
      meal_type,
      suitable_goals,
      dietary_tags,
      allergens,
      calories,
      protein_g,
      carbs_g,
      fat_g,
      serving_size,
      serving_unit,
      yield_servings,
      preparation_steps_ar,
      preparation_steps_en,
      preparation_time_minutes,
      image_master_path,
      image_thumb_path,
      image_path,
      image_status,
      image_alt_ar,
      image_alt_en,
      status,
      review_status,
      notes,
      substitution_profile,
      qa,
      meal_ingredients (
        ingredient_order,
        ingredient_key,
        name_en,
        name_ar,
        quantity,
        unit,
        kcal,
        protein_g,
        carbs_g,
        fat_g,
        source,
        source_query_url,
        fiber_g,
        weighing_state,
        min_g,
        max_g,
        step_g
      )
    `,
    )
    .eq("is_active", true)
    .order("sort_order", { ascending: true });

  if (error) throw error;
  const rows = (data ?? []) as unknown as MealRow[];
  const paths = [
    ...new Set(
      rows
        .flatMap((row) => [row.image_master_path, row.image_path, row.image_thumb_path])
        // "/nutrition/..." are public app files, not Storage objects — nothing to sign.
        .filter(
          (path): path is string =>
            Boolean(path) && !/^https?:\/\//i.test(path!) && !path!.startsWith("/"),
        ),
    ),
  ];
  const signedUrls: Record<string, string> = {};
  if (paths.length > 0) {
    const { data: signed } = await supabase.storage
      .from("meal-media")
      .createSignedUrls(paths, 60 * 60);
    signed?.forEach((item, index) => {
      if (item.signedUrl) signedUrls[paths[index]!] = item.signedUrl;
    });
  }
  return rows.map((row) => mapMeal(row, signedUrls));
}

async function fetchHiddenMealExternalIds(): Promise<string[]> {
  const { data, error } = await supabase.rpc("client_list_hidden_library_keys");
  if (error) throw error;
  const payload = (data ?? {}) as { meal_external_ids?: string[] };
  return payload.meal_external_ids ?? [];
}

let lastHydratedSource: MealLibrarySource = "json";

export async function hydrateMealLibraryFromSupabase(): Promise<MealLibrarySource> {
  try {
    const meals = await fetchMealLibraryFromSupabase();
    // The database is the operational source of truth. Never merge a populated
    // database catalog with bundled JSON by external_id: historical catalogs
    // reused ids for different meal types, which can produce unsafe slot plans.
    let hidden: string[] = [];
    try {
      hidden = await fetchHiddenMealExternalIds();
    } catch (error) {
      console.warn("[meal-library] hidden-key overlay unavailable", error);
    }
    const hiddenSet = new Set(hidden);
    const authoritative = meals.filter((meal) => !hiddenSet.has(meal.external_id));
    if (authoritative.length === 0) throw new Error("empty_database_meal_catalog");
    setMealLibraryCatalog(authoritative);
    lastHydratedSource = "supabase";
    return lastHydratedSource;
  } catch (error) {
    console.warn("[meal-library] using bundled offline catalog", error);
    setMealLibraryCatalog(null);
    lastHydratedSource = "json";
    return lastHydratedSource;
  }
}

export function getHydratedMealLibrarySource(): MealLibrarySource {
  return lastHydratedSource;
}
