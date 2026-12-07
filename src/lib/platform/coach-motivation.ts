/**
 * Coach Hakim motivational message for the workout intro (Training V2, 2026-12-07).
 * The server picks one message by gender, goal family and the client's real training
 * situation, and records it so it is not repeated soon. The library is managed from
 * /admin/coach-messages.
 */
import { supabase } from "@/integrations/supabase/client";

export type MotivationGoalFamily = "muscle" | "fat_loss" | "glutes" | "shape" | "fitness";
export type MotivationSituation =
  | "general"
  | "first_session"
  | "return_after_break"
  | "streak"
  | "after_partial"
  | "improving";

export const MOTIVATION_SITUATIONS: { id: MotivationSituation; label: string }[] = [
  { id: "general", label: "عامة" },
  { id: "first_session", label: "أول حصة" },
  { id: "return_after_break", label: "عودة بعد انقطاع" },
  { id: "streak", label: "التزام متواصل" },
  { id: "after_partial", label: "حصة سابقة غير مكتملة" },
  { id: "improving", label: "أداء يتحسن" },
];

export const MOTIVATION_GOAL_FAMILIES: { id: MotivationGoalFamily; label: string }[] = [
  { id: "muscle", label: "بناء العضلات / زيادة الوزن" },
  { id: "fat_loss", label: "خسارة الدهون" },
  { id: "glutes", label: "تكبير المؤخرة" },
  { id: "shape", label: "شد وتناسق الجسم" },
  { id: "fitness", label: "اللياقة" },
];

const GOAL_FAMILY_BY_QUIZ_GOAL: Record<string, MotivationGoalFamily> = {
  muscle: "muscle",
  gain: "muscle",
  fat: "fat_loss",
  waist: "shape",
  shape: "shape",
  tone: "shape",
  body: "glutes",
  glutes: "glutes",
  fitness: "fitness",
  fit: "fitness",
  athletic: "fitness",
};

export function motivationGoalFamily(
  goalId: string | null | undefined,
): MotivationGoalFamily | null {
  if (!goalId) return null;
  return GOAL_FAMILY_BY_QUIZ_GOAL[goalId.trim().toLowerCase()] ?? null;
}

/** Puts the client's first name in the message; drops the name cleanly when unknown. */
export function fillMotivationName(text: string, name: string | null | undefined): string {
  const first = name?.trim().split(/\s+/)[0] ?? "";
  if (first) return text.replaceAll("{name}", first);
  return text
    .replaceAll(" يا {name}", "")
    .replaceAll("{name}، ", "")
    .replaceAll("{name} ", "")
    .replaceAll("{name}", "")
    .replace(/\s+([!؟.،])/g, "$1")
    .trim();
}

const FALLBACK: Record<"male" | "female" | "all", string> = {
  male: "هل أنت مستعد يا {name}؟ لنبدأ!",
  female: "هل أنتِ مستعدة يا {name}؟ لنبدأ!",
  all: "حصة جديدة، خطوة جديدة نحو هدفك.",
};

export function fallbackMotivation(
  gender: "male" | "female" | null | undefined,
  name?: string | null,
) {
  return fillMotivationName(FALLBACK[gender ?? "all"], name);
}

export async function fetchNextMotivation(input: {
  gender: "male" | "female" | null;
  goalId: string | null;
  name: string | null;
}): Promise<{ text: string; situation: MotivationSituation | null }> {
  try {
    const { data, error } = await supabase.rpc(
      "client_next_motivation_message" as never,
      {
        p_gender: input.gender,
        p_goal_family: motivationGoalFamily(input.goalId),
      } as never,
    );
    if (error) throw error;
    const row = (data ?? {}) as { text?: string | null; situation?: MotivationSituation | null };
    if (!row.text) {
      return {
        text: fallbackMotivation(input.gender, input.name),
        situation: row.situation ?? null,
      };
    }
    return { text: fillMotivationName(row.text, input.name), situation: row.situation ?? null };
  } catch {
    return { text: fallbackMotivation(input.gender, input.name), situation: null };
  }
}
