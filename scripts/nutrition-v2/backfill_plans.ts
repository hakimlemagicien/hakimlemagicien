/**
 * One-off backfill (owner request 2026-12-07): give every existing client with a ready journey, a known
 * allergy status and a training time their new Nutrition V2 plan now, instead of waiting for their next login.
 *
 * Uses exactly the client code path (runNutritionAutoAssignment) to build each payload; the server RPC
 * client_auto_assign_my_nutrition validates it again for that user (auth.uid() set per client).
 *
 * Usage: npx tsx scripts/nutrition-v2/backfill_plans.ts <clients.json> <out.sql>
 *   clients.json: [{ user_id, goal, answers, allergy_status, known_allergens, disliked_foods, training_meal_window }]
 */
import { readFileSync, writeFileSync } from "node:fs";
import {
  buildStrategyAssignmentPayload,
  dayContextForTrainingMealWindow,
  isFailClosed,
  isTrainingMealWindow,
  mapQuizGoalToClientGoalId,
  nutritionProfileFromQuizAnswers,
  parseClientQuizAnswers,
} from "../../src/lib/platform/nutrition-strategy";

type ClientRow = {
  user_id: string;
  goal: string | null;
  answers: Record<string, unknown> | null;
  allergy_status: string;
  known_allergens: string[] | null;
  disliked_foods: string[] | null;
  training_meal_window: string | null;
};

const [, , input, output] = process.argv;
const rows = JSON.parse(readFileSync(input!, "utf8")) as ClientRow[];
const statements: string[] = ["BEGIN;"];
const report: string[] = [];

for (const row of rows) {
  if (!isTrainingMealWindow(row.training_meal_window)) {
    report.push(`${row.user_id.slice(0, 8)} skipped: TRAINING_TIME_REQUIRED`);
    continue;
  }
  if (row.allergy_status !== "CONFIRMED_NONE" && row.allergy_status !== "KNOWN_ALLERGIES") {
    report.push(`${row.user_id.slice(0, 8)} skipped: ALLERGY_STATUS_REQUIRED`);
    continue;
  }
  const quiz = parseClientQuizAnswers(row.answers ?? {}, row.goal);
  const profile = nutritionProfileFromQuizAnswers(quiz);
  const clientGoal = mapQuizGoalToClientGoalId(row.goal) ?? mapQuizGoalToClientGoalId(quiz.goalId);
  if (!profile || !clientGoal) {
    report.push(`${row.user_id.slice(0, 8)} skipped: ${!profile ? "PROFILE_INCOMPLETE" : "GOAL_UNMAPPED"}`);
    continue;
  }
  const payload = buildStrategyAssignmentPayload({
    allowed_meal_ids: null,
    client_goal: clientGoal,
    profile,
    day_context: dayContextForTrainingMealWindow(row.training_meal_window),
    allergies:
      row.allergy_status === "KNOWN_ALLERGIES"
        ? { status: "KNOWN_ALLERGIES", allergens: row.known_allergens ?? [] }
        : { status: "CONFIRMED_NONE", confirmed_at: new Date().toISOString() },
    restrictions: row.disliked_foods ?? [],
    name_ar: "خطتك الغذائية الشخصية",
  });
  if (isFailClosed(payload)) {
    report.push(`${row.user_id.slice(0, 8)} skipped: ${payload.code}`);
    continue;
  }
  const claims = JSON.stringify({ sub: row.user_id, role: "authenticated" });
  const json = JSON.stringify(payload).replace(/'/g, "''");
  statements.push(
    `SELECT set_config('request.jwt.claims', '${claims}', true);`,
    `SELECT '${row.user_id.slice(0, 8)}' AS client, public.client_auto_assign_my_nutrition('${json}'::jsonb)->>'reason' AS result;`,
  );
  report.push(`${row.user_id.slice(0, 8)} payload ok: ${clientGoal}, ${Math.round(payload.target.calories)} kcal`);
}
statements.push("SELECT set_config('request.jwt.claims', '', true);", "COMMIT;");
writeFileSync(output!, statements.join("\n"));
console.log(report.join("\n"));
