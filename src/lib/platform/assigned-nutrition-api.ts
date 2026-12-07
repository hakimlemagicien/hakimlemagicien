import { supabase } from "@/integrations/supabase/client";
import {
  getMealByExternalId,
  listMealsByType,
  type MealLibraryRecord,
  type MealType,
} from "@/lib/platform/meal-library";
import { scaleMacros } from "@/lib/platform/nutrition-assignment";
import {
  detectAssignmentSchema,
  legacyPlannedTotalsFromSlots,
  mealLevelSwapEligible,
  scaledSwapMeal,
  swapDayContext,
  type AllergyState,
  type AssignedMeal,
  type NutritionAssignmentSchema,
  type NutritionDayContext,
  type NutritionSlotKey,
  type NutritionTarget,
  type ResolvedNutritionDay,
  type ServingPolicy,
} from "@/lib/platform/nutrition-strategy";
import { applyPortions } from "@/lib/platform/nutrition-strategy/portion-scaling";
import type { MealAlternative, MealSlot, MacroTotals } from "@/lib/platform/nutrition-experience";
import { formatMealAmount, mealDeliveryPath, mealImageSource } from "@/lib/platform/meal-library";

export type NutritionTargetSnapshot = {
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
};

export type ClientNutritionRuntime = {
  reason: "ok" | "no_program" | "scheduled" | "legacy_incomplete" | "preference_conflict";
  schema: NutritionAssignmentSchema;
  assignment: {
    id: string;
    status: string;
    name_ar: string | null;
    starts_on: string | null;
    watch_allergens: string[];
    schema_version?: string | null;
    strategy_version?: string | null;
    library_version?: string | null;
    target_id?: string | null;
    assignment_version?: number | null;
    validation_status?: string | null;
    resolved_snapshot?: Record<string, unknown> | null;
  } | null;
  target: NutritionTargetSnapshot | null;
  planned_totals: NutritionTargetSnapshot | null;
  consumed_totals: NutritionTargetSnapshot | null;
  day_type: string | null;
  ordered_slot_keys: string[] | null;
  slot_states: Record<string, string> | null;
  slot_roles: Record<string, string> | null;
  validation_result: Record<string, unknown> | null;
  slots: Array<{
    id: string;
    slot_key: string;
    slot_label: string;
    time_label: string;
    hour: number;
    minute: number;
    source_external_id: string;
    name_ar: string;
    calories: number;
    protein_g: number;
    carbs_g: number;
    fat_g: number;
    servings: number;
    allergens: string[];
    notes_ar: string | null;
    serving_size: number | null;
    serving_unit: string | null;
    slot_state?: string | null;
    counts_toward_day_totals?: boolean | null;
    /** Scaled grams per ingredient_key for source_external_id (from the 7-day plan snapshot). */
    ingredient_portions?: Record<string, number> | null;
  }>;
  todayLogs: Array<{
    slot_key: string;
    status: string;
    assignment_id: string | null;
    consumed_servings?: number | null;
    planned_servings?: number | null;
  }>;
};

function num(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function parseMacroSnapshot(
  source: Record<string, unknown> | null | undefined,
): NutritionTargetSnapshot | null {
  if (!source) return null;
  const calories = num(source.calories);
  if (calories <= 0 && num(source.protein_g) <= 0) return null;
  return {
    calories,
    protein_g: num(source.protein_g),
    carbs_g: num(source.carbs_g),
    fat_g: num(source.fat_g),
  };
}

function parseTargetSnapshot(row: Record<string, unknown>): NutritionTargetSnapshot | null {
  const direct = parseMacroSnapshot(row.target as Record<string, unknown> | undefined);
  if (direct) return direct;
  const snapshot = row.resolved_snapshot as Record<string, unknown> | null | undefined;
  const fromSnapshot = snapshot?.target_snapshot as Record<string, unknown> | undefined;
  return parseMacroSnapshot(fromSnapshot);
}

function plannedTotalsFromRuntime(slots: ClientNutritionRuntime["slots"]): MacroTotals {
  const countable = slots.filter((slot) => slot.counts_toward_day_totals !== false);
  const legacy = legacyPlannedTotalsFromSlots(
    countable.map((s) => ({
      calories: s.calories,
      protein_g: s.protein_g,
      carbs_g: s.carbs_g,
      fat_g: s.fat_g,
      servings: s.servings,
    })),
  );
  return {
    calories: legacy.calories,
    protein: legacy.protein_g,
    carbs: legacy.carbs_g,
    fat: legacy.fat_g,
  };
}

export async function fetchMyNutritionRuntime(): Promise<ClientNutritionRuntime> {
  const { data, error } = await supabase.rpc("client_get_my_nutrition_runtime");
  if (error) throw error;
  const row = (data ?? {}) as Record<string, unknown>;
  const assignment = row.assignment as Record<string, unknown> | null;
  const slots = ((row.slots as Record<string, unknown>[]) ?? []).map((slot) => ({
    id: String(slot.id),
    slot_key: String(slot.slot_key),
    slot_label: String(slot.slot_label),
    time_label: String(slot.time_label),
    hour: num(slot.hour),
    minute: num(slot.minute),
    source_external_id: String(slot.source_external_id),
    name_ar: String(slot.name_ar),
    calories: num(slot.calories),
    protein_g: num(slot.protein_g),
    carbs_g: num(slot.carbs_g),
    fat_g: num(slot.fat_g),
    servings: num(slot.servings) || 1,
    allergens: (slot.allergens as string[]) ?? [],
    notes_ar: (slot.notes_ar as string | null) ?? null,
    serving_size: slot.serving_size == null ? null : num(slot.serving_size),
    serving_unit: (slot.serving_unit as string | null) ?? null,
    slot_state: (slot.slot_state as string | null) ?? null,
    counts_toward_day_totals: slot.counts_toward_day_totals as boolean | null | undefined,
  }));
  const schema = detectAssignmentSchema({
    schema_version: (assignment?.schema_version as string | null) ?? null,
    target_id: (assignment?.target_id as string | null) ?? null,
    slot_keys: slots.map((s) => s.slot_key),
  });
  const runtime: ClientNutritionRuntime = {
    reason: (row.reason as ClientNutritionRuntime["reason"]) || "no_program",
    schema,
    assignment: assignment
      ? {
          id: String(assignment.id),
          status: String(assignment.status),
          name_ar: (assignment.name_ar as string | null) ?? null,
          starts_on: (assignment.starts_on as string | null) ?? null,
          watch_allergens: (assignment.watch_allergens as string[]) ?? [],
          schema_version: (assignment.schema_version as string | null) ?? null,
          strategy_version: (assignment.strategy_version as string | null) ?? null,
          library_version: (assignment.library_version as string | null) ?? null,
          target_id: (assignment.target_id as string | null) ?? null,
          assignment_version:
            assignment.assignment_version == null ? null : num(assignment.assignment_version),
          validation_status: (assignment.validation_status as string | null) ?? null,
          resolved_snapshot:
            (assignment.resolved_snapshot as Record<string, unknown> | null) ?? null,
        }
      : null,
    target: parseTargetSnapshot(row),
    planned_totals: parseMacroSnapshot(row.planned as Record<string, unknown> | undefined),
    consumed_totals: parseMacroSnapshot(row.consumed as Record<string, unknown> | undefined),
    day_type: (row.day_type as string | null) ?? null,
    ordered_slot_keys: (row.ordered_slot_keys as string[] | null) ?? null,
    slot_states: (row.slot_states as Record<string, string> | null) ?? null,
    slot_roles: (row.slot_roles as Record<string, string> | null) ?? null,
    validation_result: (row.validation_result as Record<string, unknown> | null) ?? null,
    slots,
    todayLogs: ((row.today_logs as Record<string, unknown>[]) ?? []).map((log) => ({
      slot_key: String(log.slot_key),
      status: String(log.status),
      assignment_id: (log.assignment_id as string | null) ?? null,
      consumed_servings: log.consumed_servings == null ? null : num(log.consumed_servings),
      planned_servings: log.planned_servings == null ? null : num(log.planned_servings),
    })),
  };
  const selected = selectNutritionCycleDay(runtime);
  if (selected.reason !== "ok" || !selected.assignment) return selected;
  const preferences = selected.assignment.resolved_snapshot?.client_preferences as
    | Record<string, unknown>
    | undefined;
  const disliked = Array.isArray(preferences?.disliked_foods)
    ? preferences.disliked_foods.map(String)
    : [];
  const watched = selected.assignment.watch_allergens.map((value) =>
    value.trim().toLocaleLowerCase("ar"),
  );
  const conflict = selected.slots.some((slot) => {
    if (slot.allergens.some((value) => watched.includes(value.trim().toLocaleLowerCase("ar"))))
      return true;
    const meal = getMealByExternalId(slot.source_external_id);
    if (!meal) return false;
    const searchable = [
      meal.name_ar,
      meal.name_en,
      ...meal.dietary_tags,
      ...meal.ingredients.flatMap((item) => [item.ingredient_key, item.name_ar, item.name_en]),
    ]
      .join(" ")
      .toLocaleLowerCase("ar");
    return disliked.some(
      (value) => value.trim() && searchable.includes(value.trim().toLocaleLowerCase("ar")),
    );
  });
  return conflict ? { ...selected, reason: "preference_conflict", slots: [] } : selected;
}

type SnapshotCycleSlot = {
  slot_key?: string;
  source_external_id?: string;
  servings?: number;
  planned_servings?: number;
  slot_label?: string;
  time_label?: string;
  hour?: number;
  minute?: number;
  slot_state?: string;
  counts_toward_day_totals?: boolean;
  meal_snapshot?: Record<string, unknown>;
  ingredient_portions?: Record<string, number>;
};

/** Resolve a persisted 7-day assignment without regenerating or mutating it. */
export function selectNutritionCycleDay(
  runtime: ClientNutritionRuntime,
  sessionDate = new Date().toISOString().slice(0, 10),
): ClientNutritionRuntime {
  const snapshot = runtime.assignment?.resolved_snapshot;
  const cycle = snapshot?.seven_day_cycle as
    | Array<{
        slots?: SnapshotCycleSlot[];
        planned_totals?: Record<string, unknown>;
        validation_result?: Record<string, unknown>;
        ordered_slot_keys?: string[];
      }>
    | undefined;
  const startsOn = runtime.assignment?.starts_on;
  if (!cycle?.length || !startsOn || runtime.slots.length === 0) return runtime;
  const startMs = Date.parse(`${startsOn.slice(0, 10)}T00:00:00Z`);
  const sessionMs = Date.parse(`${sessionDate.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(startMs) || !Number.isFinite(sessionMs)) return runtime;
  const elapsedDays = Math.max(0, Math.floor((sessionMs - startMs) / 86_400_000));
  const day = cycle[elapsedDays % cycle.length];
  if (!day?.slots?.length) return runtime;
  const baseByKey = new Map(runtime.slots.map((slot) => [slot.slot_key, slot]));
  const selectedSlots = day.slots.map((slot) => {
    const key = slot.slot_key ?? "";
    const base = baseByKey.get(key);
    const externalId = slot.source_external_id ?? "";
    const meal = getMealByExternalId(externalId);
    if (!base || !externalId || !meal) return null;
    const mealSnapshot = slot.meal_snapshot ?? {};
    return {
      ...base,
      source_external_id: externalId,
      name_ar: String(mealSnapshot.name_ar ?? meal.name_ar),
      calories: num(mealSnapshot.calories ?? meal.calories),
      protein_g: num(mealSnapshot.protein_g ?? meal.protein_g),
      carbs_g: num(mealSnapshot.carbs_g ?? meal.carbs_g),
      fat_g: num(mealSnapshot.fat_g ?? meal.fat_g),
      servings: num(slot.planned_servings ?? slot.servings) || 1,
      allergens: (mealSnapshot.allergens as string[] | undefined) ?? meal.allergens,
      serving_size: num(mealSnapshot.serving_size ?? meal.serving_size),
      serving_unit: String(mealSnapshot.serving_unit ?? meal.serving_unit),
      slot_label: slot.slot_label ?? base.slot_label,
      time_label: slot.time_label ?? base.time_label,
      hour: num(slot.hour ?? base.hour),
      minute: num(slot.minute ?? base.minute),
      slot_state: slot.slot_state ?? base.slot_state,
      counts_toward_day_totals: slot.counts_toward_day_totals ?? base.counts_toward_day_totals,
      ingredient_portions: slot.ingredient_portions ?? null,
    };
  });
  if (selectedSlots.some((slot) => slot === null)) return runtime;
  return {
    ...runtime,
    slots: selectedSlots as ClientNutritionRuntime["slots"],
    ordered_slot_keys: day.ordered_slot_keys ?? selectedSlots.map((slot) => slot?.slot_key ?? ""),
    planned_totals: parseMacroSnapshot(day.planned_totals) ?? runtime.planned_totals,
    validation_result: day.validation_result ?? runtime.validation_result,
  };
}

export function runtimeDayContext(runtime: ClientNutritionRuntime): NutritionDayContext {
  const snapshot = runtime.assignment?.resolved_snapshot;
  const training = snapshot?.training_context as Record<string, unknown> | undefined;
  return {
    day_type: (runtime.day_type ??
      training?.day_type ??
      "REST_DAY") as NutritionDayContext["day_type"],
    training_time: training?.training_time as NutritionDayContext["training_time"],
    session_time: (training?.session_time as string | undefined) ?? undefined,
  };
}

export function runtimeToNutritionTarget(runtime: ClientNutritionRuntime): NutritionTarget | null {
  const target = runtime.target;
  if (!target) return null;
  const snapshot = runtime.assignment?.resolved_snapshot?.target_snapshot as
    | Record<string, unknown>
    | undefined;
  return {
    id: runtime.assignment?.target_id ?? "runtime-target",
    version: runtime.assignment?.assignment_version ?? 1,
    calories: target.calories,
    protein_g: target.protein_g,
    carbs_g: target.carbs_g,
    fat_g: target.fat_g,
    reference_weight_kg: Number(snapshot?.reference_weight_kg ?? 0),
    nutrition_objective:
      (snapshot?.nutrition_objective as NutritionTarget["nutrition_objective"]) ?? "MAINTENANCE",
    goal_context:
      (snapshot?.goal_context as NutritionTarget["goal_context"]) ?? "GENERAL_HEALTH_FITNESS",
    target_source: "COACH_APPROVED",
    strategy_version: runtime.assignment?.strategy_version ?? "v1",
    target_created_at: new Date().toISOString(),
    target_reason: "active_assignment",
  };
}

export function runtimeToResolvedNutritionDay(
  runtime: ClientNutritionRuntime,
): ResolvedNutritionDay | null {
  if (runtime.reason !== "ok" || runtime.schema !== "STRATEGY_V1_DYNAMIC") return null;

  const slotStates = (runtime.slot_states ?? {}) as ResolvedNutritionDay["slot_states"];
  const slotRoles = (runtime.slot_roles ?? {}) as ResolvedNutritionDay["slot_roles"];
  const orderedSlots = runtime.slots.map((slot, index) => ({
    slot_key: slot.slot_key as NutritionSlotKey,
    slot_state: (slot.slot_state ??
      slotStates[slot.slot_key as NutritionSlotKey] ??
      "ACTIVE") as ResolvedNutritionDay["ordered_slots"][number]["slot_state"],
    slot_role: (slotRoles[slot.slot_key as NutritionSlotKey] ??
      "PRIMARY_MEAL") as ResolvedNutritionDay["ordered_slots"][number]["slot_role"],
    counts_toward_day_totals: slot.counts_toward_day_totals !== false,
    display_order: index,
    hour: slot.hour,
    minute: slot.minute,
  }));

  const assignedMeals = runtime.slots
    .filter((slot) => {
      const state = slot.slot_state ?? slotStates[slot.slot_key as NutritionSlotKey] ?? "ACTIVE";
      return state !== "NOT_REQUIRED" && state !== "SATISFIED_BY_OTHER_MEAL";
    })
    .map((slot) => {
      const library = getMealByExternalId(slot.source_external_id);
      if (!library) throw new Error(`meal_not_found:${slot.source_external_id}`);
      // The meal as served to this client (scaled grams), so swaps and checks compare like with like.
      const meal = slot.ingredient_portions ? applyPortions(library, slot.ingredient_portions) : library;
      return {
        slot_key: slot.slot_key as NutritionSlotKey,
        external_id: slot.source_external_id,
        meal,
        ...(slot.ingredient_portions ? { ingredient_portions: slot.ingredient_portions } : {}),
        servings: slot.servings,
        serving_policy: "LIMITED_SCALING" as ServingPolicy,
        macros: {
          calories: slot.calories,
          protein_g: slot.protein_g,
          carbs_g: slot.carbs_g,
          fat_g: slot.fat_g,
        },
      };
    });

  const planned = runtime.planned_totals ?? { calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0 };
  const validation = runtime.validation_result as ResolvedNutritionDay["validation_result"] | null;

  return {
    ordered_slots: orderedSlots,
    slot_states: slotStates,
    slot_roles: slotRoles,
    assigned_meals: assignedMeals,
    servings: Object.fromEntries(
      runtime.slots.map((slot) => [slot.slot_key, slot.servings]),
    ) as ResolvedNutritionDay["servings"],
    alternatives: {},
    planned_totals: {
      calories: planned.calories,
      protein_g: planned.protein_g,
      carbs_g: planned.carbs_g,
      fat_g: planned.fat_g,
    },
    validation_result: validation ?? {
      status: "VALID",
      calories: { delta_pct: 0, band: "PASS" },
      protein: { pct_of_target: 100, band: "PASS" },
      carbs: { delta_pct: 0, band: "PASS" },
      fats: { delta_pct: 0, band: "PASS" },
      issues: [],
    },
    decision_trace: [],
  };
}

export function runtimeMacroLayers(runtime: ClientNutritionRuntime): {
  target: MacroTotals | null;
  planned: MacroTotals;
  consumed: MacroTotals;
} {
  const plannedServer = runtime.planned_totals;
  const planned = plannedServer
    ? {
        calories: plannedServer.calories,
        protein: plannedServer.protein_g,
        carbs: plannedServer.carbs_g,
        fat: plannedServer.fat_g,
      }
    : plannedTotalsFromRuntime(runtime.slots);
  const targetSnap = runtime.target;
  const target = targetSnap
    ? {
        calories: targetSnap.calories,
        protein: targetSnap.protein_g,
        carbs: targetSnap.carbs_g,
        fat: targetSnap.fat_g,
      }
    : null;
  const consumedSnap = runtime.consumed_totals;
  const consumed = consumedSnap
    ? {
        calories: consumedSnap.calories,
        protein: consumedSnap.protein_g,
        carbs: consumedSnap.carbs_g,
        fat: consumedSnap.fat_g,
      }
    : { calories: 0, protein: 0, carbs: 0, fat: 0 };
  return { target, planned, consumed };
}

export async function logMyNutritionMeal(
  slotId: string,
  status: "completed" | "skipped" | "partial",
  sessionDate?: string,
  consumedServings?: number,
) {
  const { error } = await supabase.rpc("client_log_nutrition_meal", {
    p_slot_id: slotId,
    p_status: status,
    p_session_date: sessionDate ?? new Date().toISOString().slice(0, 10),
    p_consumed_servings: consumedServings ?? null,
  });
  if (error) throw error;
}

function toAlternativeFromSnapshot(slot: ClientNutritionRuntime["slots"][number]): MealAlternative {
  const macros = scaleMacros(slot);
  const library = getMealByExternalId(slot.source_external_id);
  return {
    id: slot.source_external_id,
    name: slot.name_ar,
    image: library
      ? mealImageSource(library, "thumb")
      : mealDeliveryPath(slot.source_external_id, "thumb"),
    coverImage: library
      ? mealImageSource(library, "cover")
      : mealDeliveryPath(slot.source_external_id, "cover"),
    calories: macros.calories,
    protein: macros.protein,
    carbs: macros.carbs,
    fat: macros.fat,
    // Scaled grams of this client's plan when present; otherwise the reference recipe × servings.
    ingredients:
      library?.ingredients.map((ingredient) => ({
        id: `${slot.source_external_id}-${ingredient.ingredient_order}-${ingredient.ingredient_key}`,
        name: ingredient.name_ar,
        amount: formatMealAmount(
          slot.ingredient_portions?.[ingredient.ingredient_key] ?? ingredient.quantity * slot.servings,
          ingredient.unit,
        ),
      })) ?? [],
    steps: library?.preparation_steps_ar ?? [],
    allergens: slot.allergens,
    servingSize: slot.serving_size ?? undefined,
    servingUnit: slot.serving_unit ?? undefined,
    description: slot.notes_ar ?? library?.description_ar,
  };
}

export function runtimeToMealSlots(runtime: ClientNutritionRuntime): MealSlot[] {
  if (runtime.reason !== "ok") return [];
  return runtime.slots.map((slot) => {
    const library = getMealByExternalId(slot.source_external_id);
    // Alternatives are shown exactly as a swap would serve them: same slot type, safe for the client's
    // allergies, scaled per ingredient to this slot's portion (owner request 2026-12-07).
    const watched = runtime.assignment?.watch_allergens ?? [];
    const from: AssignedMeal | null = library
      ? {
          slot_key: slot.slot_key as NutritionSlotKey,
          external_id: slot.source_external_id,
          meal: slot.ingredient_portions ? applyPortions(library, slot.ingredient_portions) : library,
          servings: 1,
          serving_policy: "LIMITED_SCALING",
          macros: {
            calories: slot.calories * (slot.servings || 1),
            protein_g: slot.protein_g * (slot.servings || 1),
            carbs_g: slot.carbs_g * (slot.servings || 1),
            fat_g: slot.fat_g * (slot.servings || 1),
          },
        }
      : null;
    const allergy: AllergyState = watched.length
      ? { status: "KNOWN_ALLERGIES", allergens: watched }
      : { status: "CONFIRMED_NONE", confirmed_at: "" };
    // Only alternatives the swap will accept for the whole day (same check as applying the swap).
    const resolvedDay = runtimeToResolvedNutritionDay(runtime);
    const target = runtimeToNutritionTarget(runtime);
    const dayContext =
      resolvedDay && target
        ? swapDayContext(resolvedDay, slot.slot_key as NutritionSlotKey, target)
        : undefined;
    const alternatives = from
      ? listMealsByType(slot.slot_key as MealType)
          .filter((meal) => meal.external_id !== slot.source_external_id)
          .filter((meal) => mealLevelSwapEligible(from, meal.external_id, allergy, dayContext))
          .map((meal) => scaledSwapMeal(from, meal.external_id, dayContext))
          .filter((meal): meal is MealLibraryRecord => meal !== null)
          .slice(0, 8)
          .map((meal) => ({
            id: meal.external_id,
            name: meal.name_ar,
            image: mealImageSource(meal, "thumb"),
            coverImage: mealImageSource(meal, "cover"),
            calories: meal.calories,
            protein: meal.protein_g,
            carbs: meal.carbs_g,
            fat: meal.fat_g,
            ingredients: meal.ingredients.map((ingredient) => ({
              id: `${meal.external_id}-${ingredient.ingredient_order}-${ingredient.ingredient_key}`,
              name: ingredient.name_ar,
              amount: formatMealAmount(ingredient.quantity, ingredient.unit),
            })),
            steps: meal.preparation_steps_ar,
            allergens: meal.allergens,
            servingSize: meal.serving_size,
            servingUnit: meal.serving_unit,
            description: meal.description_ar,
          }))
      : [];
    return {
      id: slot.slot_key,
      slotLabel: slot.slot_label,
      timeLabel: slot.time_label,
      hour: slot.hour,
      minute: slot.minute,
      defaultMeal: toAlternativeFromSnapshot(slot),
      alternatives,
      assignmentSlotId: slot.id,
    };
  });
}
