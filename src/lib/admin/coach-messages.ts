/** Admin CRUD for coach Hakim's motivational messages (Training V2, 2026-12-07). */
import { supabase } from "@/integrations/supabase/client";
import type { MotivationGoalFamily, MotivationSituation } from "@/lib/platform/coach-motivation";
import type { PerformanceCategory } from "@/lib/platform/workout-runtime/performance-feedback";

export type CoachMessageAudience = "all" | "male" | "female";

export type CoachMessage = {
  id: string;
  text: string;
  audience: CoachMessageAudience;
  goalFamily: MotivationGoalFamily | null;
  situation: MotivationSituation;
  isActive: boolean;
  sortOrder: number;
};

export type CoachMessageInput = Omit<CoachMessage, "id" | "sortOrder">;

type Row = {
  id: string;
  text_ar: string;
  audience: CoachMessageAudience;
  goal_family: MotivationGoalFamily | null;
  situation: MotivationSituation;
  is_active: boolean;
  sort_order: number;
};

const TABLE = "coach_motivation_messages" as never;

function fromRow(row: Row): CoachMessage {
  return {
    id: row.id,
    text: row.text_ar,
    audience: row.audience,
    goalFamily: row.goal_family,
    situation: row.situation,
    isActive: row.is_active,
    sortOrder: row.sort_order,
  };
}

function toRow(input: CoachMessageInput) {
  return {
    text_ar: input.text.trim(),
    audience: input.audience,
    goal_family: input.goalFamily,
    situation: input.situation,
    is_active: input.isActive,
    updated_at: new Date().toISOString(),
  };
}

export async function fetchCoachMessages(): Promise<CoachMessage[]> {
  const { data, error } = await supabase
    .from(TABLE)
    .select("id, text_ar, audience, goal_family, situation, is_active, sort_order")
    .order("sort_order", { ascending: true });
  if (error) throw error;
  return ((data ?? []) as unknown as Row[]).map(fromRow);
}

export async function createCoachMessage(input: CoachMessageInput, sortOrder: number) {
  const { data, error } = await supabase
    .from(TABLE)
    .insert({ ...toRow(input), sort_order: sortOrder } as never)
    .select("id, text_ar, audience, goal_family, situation, is_active, sort_order")
    .single();
  if (error) throw error;
  return fromRow(data as unknown as Row);
}

export async function updateCoachMessage(id: string, input: CoachMessageInput) {
  const { error } = await supabase
    .from(TABLE)
    .update(toRow(input) as never)
    .eq("id" as never, id as never);
  if (error) throw error;
}

export async function deleteCoachMessage(id: string) {
  const { error } = await supabase
    .from(TABLE)
    .delete()
    .eq("id" as never, id as never);
  if (error) throw error;
}

export function filterCoachMessages(
  messages: CoachMessage[],
  filter: {
    situation: MotivationSituation | "all";
    audience: CoachMessageAudience | "any";
    query: string;
  },
) {
  const q = filter.query.trim();
  return messages.filter(
    (message) =>
      (filter.situation === "all" || message.situation === filter.situation) &&
      (filter.audience === "any" || message.audience === filter.audience) &&
      (!q || message.text.includes(q)),
  );
}

/* ───────── Performance feedback library (phase 5) ───────── */

export type PerformanceAdminMessage = {
  id: string;
  text: string;
  audience: CoachMessageAudience;
  category: PerformanceCategory;
  requiresLoad: boolean;
  isActive: boolean;
  sortOrder: number;
};

export type PerformanceAdminInput = Omit<PerformanceAdminMessage, "id" | "sortOrder">;

const PERF_TABLE = "coach_performance_messages" as never;
const PERF_SELECT = "id, text_ar, audience, category, requires_load, is_active, sort_order";

type PerfRow = {
  id: string;
  text_ar: string;
  audience: CoachMessageAudience;
  category: PerformanceCategory;
  requires_load: boolean;
  is_active: boolean;
  sort_order: number;
};

function perfFromRow(row: PerfRow): PerformanceAdminMessage {
  return {
    id: row.id,
    text: row.text_ar,
    audience: row.audience,
    category: row.category,
    requiresLoad: row.requires_load,
    isActive: row.is_active,
    sortOrder: row.sort_order,
  };
}

function perfToRow(input: PerformanceAdminInput) {
  return {
    text_ar: input.text.trim(),
    audience: input.audience,
    category: input.category,
    requires_load: input.requiresLoad,
    is_active: input.isActive,
    updated_at: new Date().toISOString(),
  };
}

export async function fetchPerformanceMessages(): Promise<PerformanceAdminMessage[]> {
  const { data, error } = await supabase
    .from(PERF_TABLE)
    .select(PERF_SELECT)
    .order("sort_order", { ascending: true });
  if (error) throw error;
  return ((data ?? []) as unknown as PerfRow[]).map(perfFromRow);
}

export async function createPerformanceMessage(input: PerformanceAdminInput, sortOrder: number) {
  const { data, error } = await supabase
    .from(PERF_TABLE)
    .insert({ ...perfToRow(input), sort_order: sortOrder } as never)
    .select(PERF_SELECT)
    .single();
  if (error) throw error;
  return perfFromRow(data as unknown as PerfRow);
}

export async function updatePerformanceMessage(id: string, input: PerformanceAdminInput) {
  const { error } = await supabase
    .from(PERF_TABLE)
    .update(perfToRow(input) as never)
    .eq("id" as never, id as never);
  if (error) throw error;
}

export async function deletePerformanceMessage(id: string) {
  const { error } = await supabase
    .from(PERF_TABLE)
    .delete()
    .eq("id" as never, id as never);
  if (error) throw error;
}

/* ───────── Page messages library (phase 07) ───────── */

export type AppMessageContext = "exercise_library" | "nutrition" | "water" | "progress";

export const APP_MESSAGE_CONTEXTS: { id: AppMessageContext; label: string; conditions: { id: string; label: string }[] }[] = [
  {
    id: "exercise_library",
    label: "مكتبة التمارين",
    conditions: [
      { id: "weighted", label: "تمرين أوزان" },
      { id: "bodyweight", label: "وزن الجسم" },
      { id: "timed", label: "تمرين زمني" },
      { id: "general", label: "عام" },
    ],
  },
  {
    id: "nutrition",
    label: "التغذية",
    conditions: [
      { id: "no_meals", label: "لم يسجل وجبات" },
      { id: "some_meals", label: "سجّل بعض الوجبات" },
      { id: "all_meals", label: "أكمل كل الوجبات" },
    ],
  },
  {
    id: "water",
    label: "الماء",
    conditions: [
      { id: "low", label: "أقل من 40%" },
      { id: "halfway", label: "في منتصف الهدف" },
      { id: "goal_reached", label: "أكمل الهدف" },
    ],
  },
  {
    id: "progress",
    label: "التطور",
    conditions: [
      { id: "no_sessions", label: "لا حصص بعد" },
      { id: "starting", label: "بداية (أقل من 5 حصص)" },
      { id: "consistent", label: "ملتزم" },
      { id: "comeback", label: "عودة بعد انقطاع" },
    ],
  },
];

export type AppAdminMessage = {
  id: string;
  text: string;
  audience: CoachMessageAudience;
  context: AppMessageContext;
  condition: string;
  isActive: boolean;
};

const APP_TABLE = "coach_app_messages" as never;

export async function fetchAppMessages(): Promise<AppAdminMessage[]> {
  const { data, error } = await supabase
    .from(APP_TABLE)
    .select("id, text_ar, audience, context, condition, is_active, sort_order")
    .order("sort_order", { ascending: true });
  if (error) throw error;
  return ((data ?? []) as unknown as Array<Record<string, unknown>>).map((row) => ({
    id: String(row.id),
    text: String(row.text_ar),
    audience: row.audience as CoachMessageAudience,
    context: row.context as AppMessageContext,
    condition: String(row.condition),
    isActive: Boolean(row.is_active),
  }));
}

export async function saveAppMessage(message: Omit<AppAdminMessage, "id"> & { id?: string }, sortOrder = 0) {
  const row = {
    text_ar: message.text.trim(),
    audience: message.audience,
    context: message.context,
    condition: message.condition,
    is_active: message.isActive,
    updated_at: new Date().toISOString(),
  };
  if (message.id) {
    const { error } = await supabase
      .from(APP_TABLE)
      .update(row as never)
      .eq("id" as never, message.id as never);
    if (error) throw error;
    return message.id;
  }
  const { data, error } = await supabase
    .from(APP_TABLE)
    .insert({ ...row, sort_order: sortOrder } as never)
    .select("id")
    .single();
  if (error) throw error;
  return String((data as { id: string }).id);
}

export async function deleteAppMessage(id: string) {
  const { error } = await supabase
    .from(APP_TABLE)
    .delete()
    .eq("id" as never, id as never);
  if (error) throw error;
}
