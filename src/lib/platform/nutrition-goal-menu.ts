import { supabase } from "@/integrations/supabase/client";

/**
 * Coach meal list per quiz goal (admin «البرامج الغذائية», migration 20261129190000).
 * The nutrition engine only picks among these meals for the client's goal; an empty / missing list
 * means the whole library. Reading never blocks a client: any error returns null (= whole library).
 */

export type NutritionGoalMenuRow = {
  gender: "male" | "female";
  goal_id: string;
  meal_external_ids: string[];
  closed: boolean;
  updated_at: string;
};

const FEMALE_ONLY_GOALS = new Set(["glutes", "waist", "body", "fit", "tone"]);
const MALE_ONLY_GOALS = new Set(["muscle", "fitness", "athletic", "shape", "gain"]);

const GOAL_ALIASES: Record<string, string> = {
  fat_loss: "fat",
  glute_growth: "glutes",
  slim_toned_waist: "waist",
  feminine_balanced_body: "body",
  toned_arms_upper_body: "tone",
  muscle_gain: "muscle",
  muscle_growth: "muscle",
  fitness_energy: "fitness",
  athletic_physique: "athletic",
  body_reshape: "shape",
  body_recomposition: "shape",
  healthy_weight_gain: "gain",
};

/** Normalises a stored quiz goal + gender to the (gender, goal_id) key used by the admin page. */
export function goalMenuKey(
  gender: string | null | undefined,
  goalId: string | null | undefined,
): { gender: "male" | "female" | null; goalId: string } | null {
  const raw = String(goalId ?? "")
    .trim()
    .toLowerCase();
  if (!raw) return null;
  const goal = GOAL_ALIASES[raw] ?? raw;
  const g =
    gender === "male" || gender === "female"
      ? gender
      : FEMALE_ONLY_GOALS.has(goal)
        ? "female"
        : MALE_ONLY_GOALS.has(goal)
          ? "male"
          : null;
  return { gender: g, goalId: goal };
}

export async function fetchGoalMenuMealIds(
  gender: string | null | undefined,
  goalId: string | null | undefined,
): Promise<ReadonlySet<string> | null> {
  const key = goalMenuKey(gender, goalId);
  if (!key) return null;
  try {
    let query = supabase
      .from("nutrition_goal_menus" as never)
      .select("gender, meal_external_ids")
      .eq("goal_id", key.goalId);
    if (key.gender) query = query.eq("gender", key.gender);
    const { data, error } = await query;
    if (error || !data) return null;
    const rows = data as unknown as Array<{ meal_external_ids: string[] | null }>;
    if (rows.length !== 1) return null;
    const ids = rows[0]!.meal_external_ids ?? [];
    return ids.length > 0 ? new Set(ids) : null;
  } catch {
    return null;
  }
}
