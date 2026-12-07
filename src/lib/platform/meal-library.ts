import nutritionLibraryV2 from "./data/nutrition-library-v2.json";
import { allergenOverlap } from "./nutrition-assignment";

/**
 * Meal Library V2 — managed catalog keyed by external_id.
 * Source of truth (owner decision 2026-12-07): Nutrition Library V2 — one shared library for all goals,
 * 100 simple meals BF/LN/PRE/POST/DN-001..020 built by scripts/nutrition-v2/build_library.py. The old
 * MEAL-001..MEAL-320 catalog was deleted. The database is authoritative; this JSON is the offline fallback.
 * User plan state must never live on these records.
 */
export const MEAL_MEDIA_BUCKET = "meal-media";
export const MEAL_LIBRARY_SCHEMA_VERSION = "2.0.0";
export const MEAL_LIBRARY_SCHEMA = "2.1.0";
/** First meal of each category in Nutrition Library V2 (used as safe fallbacks). */
export const MEAL_LIBRARY_FIRST_ID = {
  breakfast: "BF-001",
  lunch: "LN-001",
  dinner: "DN-001",
  pre_workout: "PRE-001",
  post_workout: "POST-001",
} as const;
/** Light pre-workout snacks also fill the evening snack slot (owner decision 2026-12-07). */
export const LIGHT_SNACK_SUBCATEGORY = "LIGHT_SNACK";

export type MealType =
  | "breakfast"
  | "lunch"
  | "dinner"
  | "snack"
  | "pre_workout"
  | "post_workout"
  | "drinks";

export type MealImageVariant = "cover" | "thumb";

export type MealLibraryIngredient = {
  ingredient_order: number;
  ingredient_key: string;
  name_en: string;
  name_ar: string;
  quantity: number;
  unit: string;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  source: string;
  source_query_url: string;
  fiber_g?: number;
  fdc_id?: number | string;
  /** Per-meal adjustment contract for portion scaling (grams). */
  weighing_state?: string;
  min_g?: number;
  max_g?: number;
  step_g?: number;
};

export type MealSubstitutionProfile = {
  calorie_band_kcal: string;
  protein_band_g: string;
  carb_band_g: string;
  fat_band_g: string;
  meal_type_required: boolean;
  max_calorie_delta_pct: number;
  max_protein_delta_g: number;
  exclude_allergens: boolean;
};

export type MealLibraryImage = {
  reference: string;
  status: string;
  alt_ar: string;
  alt_en: string;
  master_path?: string;
  thumbnail_path?: string;
};

export type MealLibraryRecord = {
  external_id: string;
  /** V2 subcategory, e.g. LIGHT_SNACK / PRE_EXERCISE_MEAL / QUICK_RECOVERY / STANDARD_MEAL. */
  subcategory?: string;
  fiber_g?: number;
  name_ar: string;
  name_en: string;
  description_ar: string;
  description_en: string;
  meal_type: MealType;
  suitable_goals: string[];
  dietary_tags: string[];
  allergens: string[];
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  serving_size: number;
  serving_unit: string;
  yield_servings: number;
  ingredients: MealLibraryIngredient[];
  preparation_steps_ar: string[];
  preparation_steps_en: string[];
  preparation_time_minutes: number;
  image: MealLibraryImage;
  image_status: string;
  status: string;
  review_status: string;
  notes: string;
  substitution_profile: MealSubstitutionProfile;
  qa: {
    ingredient_energy_kcal: number;
    macro_energy_kcal: number;
    macro_formula: string;
    macro_vs_ingredient_delta_pct: number;
    source_energy_kcal?: number;
    published_macro_energy_kcal?: number;
    energy_delta_pct?: number;
    derived_fiber_g?: number | null;
    nutrition_check?: string;
    ingredient_check?: string;
    allergen_check?: string;
    dietary_tag_check?: string;
    goal_suitability_check?: string;
    bilingual_check?: string;
  };
};

export type MealLibraryPackage = {
  schema_version: string;
  generated_on: string;
  nutrition_basis: string;
  meals: MealLibraryRecord[];
};

export const ALLERGEN_LABELS_AR: Record<string, string> = {
  milk: "حليب",
  egg: "بيض",
  gluten: "غلوتين",
  fish: "سمك",
  tree_nuts: "مكسرات",
  sesame: "سمسم",
  soy: "صويا",
  peanuts: "فول سوداني",
  shellfish: "محار",
};

export const MEAL_TYPE_LABELS_AR: Record<MealType, string> = {
  breakfast: "الفطور",
  lunch: "الغداء",
  dinner: "العشاء",
  snack: "سناك",
  pre_workout: "قبل التمرين",
  post_workout: "بعد التمرين",
  drinks: "مشروبات",
};

/** Display-only unit labels. Source values stay in the contract unit. */
export const UNIT_LABELS_AR: Record<string, string> = {
  g: "غ",
  ml: "مل",
};

const seedCatalog = nutritionLibraryV2 as MealLibraryPackage;
let runtimeCatalog: MealLibraryRecord[] | null = null;

export function getMealLibrarySeed(): MealLibraryRecord[] {
  return seedCatalog.meals;
}

export function getMealLibraryCatalog(): MealLibraryRecord[] {
  return runtimeCatalog ?? seedCatalog.meals;
}

export function setMealLibraryCatalog(meals: MealLibraryRecord[] | null) {
  runtimeCatalog = meals;
}

export function listMealLibrary(): MealLibraryRecord[] {
  return getMealLibraryCatalog();
}

export function getMealByExternalId(externalId: string): MealLibraryRecord | undefined {
  return getMealLibraryCatalog().find((meal) => meal.external_id === externalId);
}

export function getMealLibraryByExternalId(): Map<string, MealLibraryRecord> {
  return new Map(getMealLibraryCatalog().map((meal) => [meal.external_id, meal]));
}

/** True when a database catalog carries the Nutrition Library V2 (2.1.0) type layout. */
export function dbMealCatalogIsV2(
  meals: Array<{ external_id: string; meal_type: string }>,
): boolean {
  const byId = new Map(meals.map((meal) => [meal.external_id, meal]));
  return (
    byId.get(MEAL_LIBRARY_FIRST_ID.breakfast)?.meal_type === "breakfast" &&
    byId.get(MEAL_LIBRARY_FIRST_ID.lunch)?.meal_type === "lunch" &&
    byId.get(MEAL_LIBRARY_FIRST_ID.dinner)?.meal_type === "dinner"
  );
}

/**
 * Whether a meal can fill a slot of the given meal type. The library has no separate snack category:
 * the light pre-workout snacks also serve as the evening snack (owner decision 2026-12-07).
 */
export function mealMatchesType(meal: MealLibraryRecord, mealType: MealType | string): boolean {
  if (meal.meal_type === mealType) return true;
  return (
    mealType === "snack" &&
    meal.meal_type === "pre_workout" &&
    meal.subcategory === LIGHT_SNACK_SUBCATEGORY
  );
}

export function listMealsByType(mealType: MealType): MealLibraryRecord[] {
  return getMealLibraryCatalog()
    .filter((meal) => mealMatchesType(meal, mealType))
    .sort((a, b) => a.external_id.localeCompare(b.external_id));
}

export function listMealsByGoal(goal: string): MealLibraryRecord[] {
  return getMealLibraryCatalog()
    .filter((meal) => meal.suitable_goals.includes(goal))
    .sort((a, b) => {
      if (goal === "fat_loss") return a.calories - b.calories;
      if (goal === "muscle_gain") return b.protein_g - a.protein_g;
      return a.external_id.localeCompare(b.external_id);
    });
}

export function listMealsByTypeAndGoal(mealType: MealType, goal?: string): MealLibraryRecord[] {
  const typed = listMealsByType(mealType);
  if (!goal) return typed;
  return typed
    .filter((meal) => meal.suitable_goals.includes(goal))
    .sort((a, b) => {
      if (goal === "fat_loss") return a.calories - b.calories;
      if (goal === "muscle_gain") return b.protein_g - a.protein_g;
      return a.external_id.localeCompare(b.external_id);
    });
}

export function mealDeliveryPath(externalId: string, variant: MealImageVariant = "cover"): string {
  const file = variant === "thumb" ? "cover-thumb.webp" : "cover.webp";
  return `/nutrition/meals/${externalId}/${file}`;
}

export function mealImageSource(
  meal: MealLibraryRecord,
  variant: MealImageVariant = "cover",
): string {
  const reference = meal.image.reference?.trim();
  if (reference && (/^(https?:|blob:|data:)/i.test(reference) || reference.startsWith("/")))
    return reference;
  return mealDeliveryPath(meal.external_id, variant);
}

/** Future Supabase Storage object path. Always keyed by external_id. */
export function mealStorageObjectPath(
  externalId: string,
  variant: MealImageVariant = "cover",
): string {
  const file = variant === "thumb" ? "cover-thumb.webp" : "cover.webp";
  return `meals/${externalId}/${file}`;
}

export function mealMasterStoragePath(externalId: string): string {
  return `meals/${externalId}/cover.png`;
}

export function formatNutritionNumber(value: number): string {
  if (Number.isInteger(value)) return String(value);
  return String(Math.round(value * 10) / 10);
}

export function formatMealAmount(quantity: number, unit: string): string {
  const label = UNIT_LABELS_AR[unit] ?? unit;
  return `${formatNutritionNumber(quantity)} ${label}`;
}

export function allergenLabel(allergen: string): string {
  return ALLERGEN_LABELS_AR[allergen] ?? allergen;
}

export function findContractAlternatives(
  meal: MealLibraryRecord,
  catalogMeals: MealLibraryRecord[] = getMealLibraryCatalog(),
  userAllergens: string[] = [],
): MealLibraryRecord[] {
  const profile = meal.substitution_profile;
  return catalogMeals
    .filter((candidate) => {
      if (candidate.external_id === meal.external_id) return false;
      if (profile.meal_type_required && candidate.meal_type !== meal.meal_type) {
        return false;
      }
      if (profile.exclude_allergens && userAllergens.length > 0) {
        if (allergenOverlap(userAllergens, candidate.allergens).length > 0) {
          return false;
        }
      }
      const calorieDeltaPct = (Math.abs(candidate.calories - meal.calories) / meal.calories) * 100;
      if (calorieDeltaPct > profile.max_calorie_delta_pct) return false;
      const proteinDelta = Math.abs(candidate.protein_g - meal.protein_g);
      if (proteinDelta > profile.max_protein_delta_g) return false;
      return true;
    })
    .sort((a, b) => a.external_id.localeCompare(b.external_id));
}

export type MealLibraryIntegrityReport = {
  mealCount: number;
  uniqueExternalIds: number;
  duplicateExternalIds: string[];
  missingImages: string[];
  brokenImageRefs: string[];
  duplicateImageRefs: string[];
  orphanImageRefs: string[];
  imageStatusNotReady: string[];
};

export function auditMealLibrary(
  meals: MealLibraryRecord[] = getMealLibraryCatalog(),
): MealLibraryIntegrityReport {
  const ids = meals.map((meal) => meal.external_id);
  const uniqueIds = new Set(ids);
  const duplicateExternalIds = ids.filter((id, index) => ids.indexOf(id) !== index);

  const refs = meals.map((meal) => meal.image.reference);
  const refCounts = new Map<string, number>();
  for (const ref of refs) {
    refCounts.set(ref, (refCounts.get(ref) ?? 0) + 1);
  }

  const expectedRefs = meals.map((meal) => `images/${meal.external_id}.png`);
  const brokenImageRefs = meals
    .filter((meal) => meal.image.reference !== `images/${meal.external_id}.png`)
    .map((meal) => meal.external_id);
  const missingImages = meals
    .filter((meal) => meal.image_status !== "ready" || meal.image.status !== "ready")
    .map((meal) => meal.external_id);
  const duplicateImageRefs = [...refCounts.entries()]
    .filter(([, count]) => count > 1)
    .map(([ref]) => ref);
  const assigned = new Set(refs);
  const orphanImageRefs = expectedRefs.filter((ref) => !assigned.has(ref));

  return {
    mealCount: meals.length,
    uniqueExternalIds: uniqueIds.size,
    duplicateExternalIds: [...new Set(duplicateExternalIds)],
    missingImages,
    brokenImageRefs,
    duplicateImageRefs,
    orphanImageRefs,
    imageStatusNotReady: meals
      .filter((meal) => meal.image_status !== "ready")
      .map((meal) => meal.external_id),
  };
}
