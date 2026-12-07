import { MEAL_LIBRARY_SCHEMA_VERSION } from "../meal-library";
import { NUTRITION_STRATEGY_VERSION } from "./constants";
import { resolveNutritionGoalProfile } from "./goal-profile-resolver";
import { resolveNutritionDay } from "./resolve-nutrition-day";
import { computeNutritionTarget } from "./target-engine";
import { applySwapWithWholeDayValidation } from "./swap-service";
import type {
  AllergyState,
  ClientGoalId,
  ClientNutritionProfile,
  MacroTotals,
  NutritionDayContext,
  NutritionFailClosedOutcome,
  NutritionTarget,
  ResolvedNutritionDay,
} from "./types";
import { isFailClosed } from "./index";

const SLOT_LABELS: Record<string, { ar: string; time: string }> = {
  breakfast: { ar: "الفطور", time: "8:00 ص" },
  snack: { ar: "سناك", time: "11:00 ص" },
  lunch: { ar: "الغداء", time: "2:00 م" },
  pre_workout: { ar: "قبل التمرين", time: "5:00 م" },
  post_workout: { ar: "بعد التمرين", time: "7:00 م" },
  dinner: { ar: "العشاء", time: "8:00 م" },
};

function macroDeltaPct(actual: number, target: number): number {
  if (target <= 0) return 0;
  return Math.round((Math.abs(actual - target) / target) * 10_000) / 100;
}

export type StrategyAssignmentSlotPayload = {
  slot_key: string;
  slot_state: string;
  slot_role: string;
  satisfied_by_slot_key?: string | null;
  source_external_id: string;
  servings: number;
  planned_servings: number;
  serving_policy: string;
  counts_toward_day_totals: boolean;
  display_order: number;
  hour: number;
  minute: number;
  slot_label: string;
  time_label: string;
  sort_order: number;
  /** Grams per ingredient_key of the scaled meal (per-ingredient portion scaling, 2026-12-07). */
  ingredient_portions?: Record<string, number>;
  meal_snapshot?: {
    name_ar: string;
    calories: number;
    protein_g: number;
    carbs_g: number;
    fat_g: number;
    allergens: string[];
    serving_size: number;
    serving_unit: string;
  };
};

export type StrategyAssignmentPersistPayload = {
  name_ar: string;
  strategy_version: string;
  library_version: string;
  day_type: string;
  training_time?: string | null;
  session_time?: string | null;
  validation_status: string;
  target: {
    nutrition_objective: string;
    goal_context: string;
    calories: number;
    protein_g: number;
    carbs_g: number;
    fat_g: number;
    reference_weight_kg: number;
    reference_weight_source: string;
    target_source: string;
    target_reason: string;
  };
  decision_trace: {
    reason: string;
    summary: string;
    metadata: Record<string, unknown>;
  };
  resolved_snapshot: Record<string, unknown>;
  slots: StrategyAssignmentSlotPayload[];
};

export type StrategySwapPersistPayload = {
  slot_key: string;
  to_external_id: string;
  servings: number;
  validation_status: string;
  planned_totals: MacroTotals;
  resolved_snapshot: Record<string, unknown>;
  decision_trace: {
    reason: string;
    summary: string;
    metadata: Record<string, unknown>;
  };
  slots: StrategyAssignmentSlotPayload[];
};

export function buildResolvedSnapshot(input: {
  day: ResolvedNutritionDay;
  target: NutritionTarget;
  dayContext: NutritionDayContext;
}): Record<string, unknown> {
  return {
    strategy_version: NUTRITION_STRATEGY_VERSION,
    date_template: input.dayContext.day_type,
    ordered_slot_keys: input.day.ordered_slots.map((s) => s.slot_key),
    slot_states: input.day.slot_states,
    slot_roles: input.day.slot_roles,
    planned_totals: input.day.planned_totals,
    validation_result: input.day.validation_result,
    target_snapshot: {
      id: input.target.id,
      calories: input.target.calories,
      protein_g: input.target.protein_g,
      carbs_g: input.target.carbs_g,
      fat_g: input.target.fat_g,
    },
    training_context: {
      day_type: input.dayContext.day_type,
      session_time: input.dayContext.session_time ?? null,
      training_time: input.dayContext.training_time ?? null,
    },
  };
}

function slotsToPersistPayload(day: ResolvedNutritionDay): StrategyAssignmentSlotPayload[] {
  const mealBySlot = new Map(day.assigned_meals.map((m) => [m.slot_key, m]));
  return day.ordered_slots
    .filter((slot) => slot.slot_state !== "NOT_REQUIRED" || slot.satisfied_by_slot_key)
    .map((slot) => {
      const meal = mealBySlot.get(slot.slot_key);
      const labels = SLOT_LABELS[slot.slot_key] ?? { ar: slot.slot_key, time: "" };
      const satisfiedMeal = slot.satisfied_by_slot_key
        ? mealBySlot.get(slot.satisfied_by_slot_key)
        : null;
      const externalId =
        meal?.external_id ??
        satisfiedMeal?.external_id ??
        day.assigned_meals[0]?.external_id ??
        "BF-001";
      const servings = meal?.servings ?? 1;
      return {
        slot_key: slot.slot_key,
        slot_state: slot.slot_state,
        slot_role: slot.slot_role,
        satisfied_by_slot_key: slot.satisfied_by_slot_key ?? null,
        source_external_id: externalId,
        servings: slot.counts_toward_day_totals ? servings : 1,
        planned_servings: slot.counts_toward_day_totals ? servings : 0,
        serving_policy: meal?.serving_policy ?? "LIMITED_SCALING",
        counts_toward_day_totals: slot.counts_toward_day_totals,
        display_order: slot.display_order,
        hour: slot.hour,
        minute: slot.minute,
        slot_label: labels.ar,
        time_label: labels.time,
        sort_order: slot.display_order,
        ...(meal?.ingredient_portions ? { ingredient_portions: meal.ingredient_portions } : {}),
        meal_snapshot: meal
          ? {
              name_ar: meal.meal.name_ar,
              calories: meal.meal.calories,
              protein_g: meal.meal.protein_g,
              carbs_g: meal.meal.carbs_g,
              fat_g: meal.meal.fat_g,
              allergens: meal.meal.allergens,
              serving_size: meal.meal.serving_size,
              serving_unit: meal.meal.serving_unit,
            }
          : undefined,
      };
    });
}

export function buildStrategyAssignmentPayload(input: {
  client_goal: ClientGoalId;
  profile: ClientNutritionProfile;
  day_context: NutritionDayContext;
  allergies: AllergyState;
  name_ar?: string;
  restrictions?: string[];
  /** Coach meal list for the client's goal (empty / null = whole library). */
  allowed_meal_ids?: ReadonlySet<string> | null;
}): StrategyAssignmentPersistPayload | NutritionFailClosedOutcome {
  const restricted = buildStrategyAssignmentPayloadInner(input);
  // A coach list that cannot produce a valid week for this client never blocks them.
  if (isFailClosed(restricted) && input.allowed_meal_ids && input.allowed_meal_ids.size > 0) {
    return buildStrategyAssignmentPayloadInner({ ...input, allowed_meal_ids: null });
  }
  return restricted;
}

function buildStrategyAssignmentPayloadInner(input: {
  client_goal: ClientGoalId;
  profile: ClientNutritionProfile;
  day_context: NutritionDayContext;
  allergies: AllergyState;
  name_ar?: string;
  restrictions?: string[];
  allowed_meal_ids?: ReadonlySet<string> | null;
}): StrategyAssignmentPersistPayload | NutritionFailClosedOutcome {
  const resolved = resolveNutritionDay({
    client_goal: input.client_goal,
    profile: input.profile,
    day_context: input.day_context,
    allergies: input.allergies,
    restrictions: input.restrictions,
    membership_tier: "essential",
    allowed_meal_ids: input.allowed_meal_ids,
  });

  if (isFailClosed(resolved)) return resolved;

  const goalProfile = resolved.decision_trace[0]?.data?.goal;
  void goalProfile;

  const targetFromEngine = computeTargetFromDay(input, resolved);
  if (isFailClosed(targetFromEngine)) return targetFromEngine;

  const target = targetFromEngine;
  const history: MealHistoryWindow = { recent_by_meal_type: {} };
  const week: ResolvedNutritionDay[] = [];
  for (let dayIndex = 0; dayIndex < 7; dayIndex += 1) {
    const day = resolveNutritionDay({
      client_goal: input.client_goal,
      profile: input.profile,
      approved_target: target,
      day_context: input.day_context,
      allergies: input.allergies,
      restrictions: input.restrictions,
      meal_history: history,
      membership_tier: "essential",
      allowed_meal_ids: input.allowed_meal_ids,
      date: new Date(Date.UTC(2026, 0, dayIndex + 1)).toISOString().slice(0, 10),
    });
    if (isFailClosed(day)) return day;
    week.push(day);
    for (const assigned of day.assigned_meals) {
      const key = assigned.meal.meal_type;
      history.recent_by_meal_type[key] = [
        assigned.external_id,
        ...(history.recent_by_meal_type[key] ?? []),
      ].slice(0, 7);
    }
  }
  const firstDay = week[0] ?? resolved;
  const qualityTrace = firstDay.decision_trace.find((entry) => entry.code === "WHOLE_DAY_QUALITY");
  const snapshot = buildResolvedSnapshot({
    day: firstDay,
    target,
    dayContext: input.day_context,
  });
  snapshot.cycle_days = 7;
  snapshot.seven_day_cycle = week.map((day, index) => ({
    day: index + 1,
    ordered_slot_keys: day.ordered_slots.map((slot) => slot.slot_key),
    slots: slotsToPersistPayload(day),
    planned_totals: day.planned_totals,
    validation_result: day.validation_result,
  }));

  return {
    name_ar: input.name_ar ?? "خطة تغذية Strategy V1",
    strategy_version: NUTRITION_STRATEGY_VERSION,
    library_version: MEAL_LIBRARY_SCHEMA_VERSION,
    day_type: input.day_context.day_type,
    training_time: input.day_context.training_time ?? null,
    session_time: input.day_context.session_time ?? null,
    validation_status: resolved.validation_result.status,
    target: {
      nutrition_objective: target.nutrition_objective,
      goal_context: target.goal_context,
      calories: target.calories,
      protein_g: target.protein_g,
      carbs_g: target.carbs_g,
      fat_g: target.fat_g,
      reference_weight_kg: target.reference_weight_kg,
      reference_weight_source: "profile_measurement",
      target_source: target.target_source,
      target_reason: target.target_reason,
    },
    decision_trace: {
      reason: "INITIAL_ASSIGNMENT",
      summary: `Strategy V1 assignment for ${input.client_goal}`,
      metadata: {
        validation_status: resolved.validation_result.status,
        target_macros: {
          calories: target.calories,
          protein_g: target.protein_g,
          carbs_g: target.carbs_g,
          fat_g: target.fat_g,
        },
        actual_macros: firstDay.planned_totals,
        percentage_delta: {
          calories: macroDeltaPct(firstDay.planned_totals.calories, target.calories),
          protein_g: macroDeltaPct(firstDay.planned_totals.protein_g, target.protein_g),
          carbs_g: macroDeltaPct(firstDay.planned_totals.carbs_g, target.carbs_g),
          fat_g: macroDeltaPct(firstDay.planned_totals.fat_g, target.fat_g),
        },
        serving_adjustment_used: qualityTrace?.data?.serving_adjustment_used ?? false,
        constrained_slots: qualityTrace?.data?.constrained_slots ?? [],
        candidate_counts: qualityTrace?.data?.candidate_counts ?? {},
        slot_count: firstDay.ordered_slots.length,
        cycle_days: 7,
        deterministic: true,
        candidate_pool: "slot-safe conservative",
        fallback_used: false,
        codes: firstDay.decision_trace.map((e) => e.code),
      },
    },
    resolved_snapshot: snapshot,
    slots: slotsToPersistPayload(firstDay),
  };
}

function computeTargetFromDay(
  input: { client_goal: ClientGoalId; profile: ClientNutritionProfile },
  resolved: ResolvedNutritionDay,
): NutritionTarget | NutritionFailClosedOutcome {
  void resolved;
  const profile = resolveNutritionGoalProfile({
    clientGoal: input.client_goal,
    profile: input.profile,
  });
  if ("code" in profile) {
    return {
      code: "NUTRITION_PROFILE_RESOLUTION_REQUIRED",
      message: "Goal profile unresolved",
      missing: profile.missing,
    };
  }
  const target = computeNutritionTarget({
    profile: input.profile,
    nutrition_objective: profile.nutrition_objective,
    goal_context: profile.goal_context,
  });
  if ("code" in target) {
    return { code: "NUTRITION_TARGET_REVIEW_REQUIRED", message: "Target requires review" };
  }
  return target;
}

/** Index of the 7-day cycle day shown on `sessionDate` for a plan that starts on `startsOn`. */
export function nutritionCycleDayIndex(
  startsOn: string,
  sessionDate: string,
  cycleLength: number,
): number | null {
  const startMs = Date.parse(`${startsOn.slice(0, 10)}T00:00:00Z`);
  const sessionMs = Date.parse(`${sessionDate.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(startMs) || !Number.isFinite(sessionMs) || cycleLength <= 0) return null;
  const elapsedDays = Math.max(0, Math.floor((sessionMs - startMs) / 86_400_000));
  return elapsedDays % cycleLength;
}

/**
 * Keep the stored 7-day plan and replace only the swapped slot on the day being shown. Before 2026-12-07 a
 * swap overwrote the whole snapshot with one day, which dropped the weekly rotation after the first swap.
 */
export function mergeSwapIntoSnapshot(input: {
  previous_snapshot: Record<string, unknown> | null | undefined;
  starts_on: string | null | undefined;
  session_date: string;
  day_snapshot: Record<string, unknown>;
  swapped_slot: StrategyAssignmentSlotPayload | undefined;
  planned_totals: MacroTotals;
  validation_result: unknown;
}): Record<string, unknown> {
  const previous = input.previous_snapshot ?? null;
  const cycle = previous?.seven_day_cycle as Array<Record<string, unknown>> | undefined;
  if (!previous || !cycle?.length || !input.starts_on || !input.swapped_slot) return input.day_snapshot;
  const index = nutritionCycleDayIndex(input.starts_on, input.session_date, cycle.length);
  if (index === null) return input.day_snapshot;
  const nextCycle = cycle.map((day, dayIndex) => {
    if (dayIndex !== index) return day;
    const slots = (day.slots as StrategyAssignmentSlotPayload[] | undefined) ?? [];
    return {
      ...day,
      slots: slots.map((slot) =>
        slot.slot_key === input.swapped_slot!.slot_key ? input.swapped_slot! : slot,
      ),
      planned_totals: input.planned_totals,
      validation_result: input.validation_result,
    };
  });
  return { ...previous, seven_day_cycle: nextCycle };
}

export function buildStrategySwapPayload(input: {
  day: ResolvedNutritionDay;
  target: NutritionTarget;
  slot_key: ResolvedNutritionDay["ordered_slots"][number]["slot_key"];
  to_external_id: string;
  allergy: AllergyState;
  day_context: NutritionDayContext;
  /** Stored plan snapshot and start date: keep the 7-day plan, change only today's slot. */
  previous_snapshot?: Record<string, unknown> | null;
  starts_on?: string | null;
  session_date?: string;
}): StrategySwapPersistPayload | NutritionFailClosedOutcome {
  const swapped = applySwapWithWholeDayValidation({
    day: input.day,
    target: input.target,
    slot_key: input.slot_key,
    to_external_id: input.to_external_id,
    allergy: input.allergy,
  });
  if (isFailClosed(swapped)) return swapped;

  const slots = slotsToPersistPayload(swapped);
  return {
    slot_key: input.slot_key,
    to_external_id: input.to_external_id,
    servings: 1,
    validation_status: swapped.validation_result.status,
    planned_totals: swapped.planned_totals,
    resolved_snapshot: mergeSwapIntoSnapshot({
      previous_snapshot: input.previous_snapshot,
      starts_on: input.starts_on,
      session_date: input.session_date ?? new Date().toISOString().slice(0, 10),
      day_snapshot: buildResolvedSnapshot({
        day: swapped,
        target: input.target,
        dayContext: input.day_context,
      }),
      swapped_slot: slots.find((slot) => slot.slot_key === input.slot_key),
      planned_totals: swapped.planned_totals,
      validation_result: swapped.validation_result,
    }),
    decision_trace: {
      reason: "SWAP_REQUEST",
      summary: `Swap ${input.slot_key} → ${input.to_external_id}`,
      metadata: { validation_status: swapped.validation_result.status },
    },
    slots,
  };
}

export function buildStrategyReplacementPayload(input: {
  client_goal: ClientGoalId;
  profile: ClientNutritionProfile;
  day_context: NutritionDayContext;
  allergies: AllergyState;
  name_ar?: string;
  previous_assignment_id: string;
}):
  | (StrategyAssignmentPersistPayload & { replaces_assignment_id: string })
  | NutritionFailClosedOutcome {
  const base = buildStrategyAssignmentPayload(input);
  if (isFailClosed(base)) return base;
  return { ...base, replaces_assignment_id: input.previous_assignment_id };
}
