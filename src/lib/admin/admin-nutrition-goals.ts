import { supabase } from "@/integrations/supabase/client";
import type { NutritionGoalMenuRow } from "@/lib/platform/nutrition-goal-menu";

/** Admin «البرامج الغذائية»: coach meal list + review state per quiz goal (migration 20261129190000). */

type RpcClient = {
  rpc: (
    fn: string,
    args?: Record<string, unknown>,
  ) => Promise<{ data: unknown; error: { message: string } | null }>;
};

export async function fetchNutritionGoalMenus(): Promise<NutritionGoalMenuRow[]> {
  const { data, error } = await supabase
    .from("nutrition_goal_menus" as never)
    .select("gender, goal_id, meal_external_ids, closed, updated_at");
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as NutritionGoalMenuRow[];
}

export async function saveNutritionGoalMenu(
  gender: "male" | "female",
  goalId: string,
  mealExternalIds: string[],
): Promise<void> {
  const { error } = await (supabase as unknown as RpcClient).rpc("admin_set_nutrition_goal_menu", {
    p_gender: gender,
    p_goal_id: goalId,
    p_meal_external_ids: mealExternalIds,
  });
  if (error) throw new Error(error.message);
}

export async function setNutritionGoalClosed(
  gender: "male" | "female",
  goalId: string,
  closed: boolean,
): Promise<void> {
  const { error } = await (supabase as unknown as RpcClient).rpc(
    "admin_set_nutrition_goal_closed",
    {
      p_gender: gender,
      p_goal_id: goalId,
      p_closed: closed,
    },
  );
  if (error) throw new Error(error.message);
}
