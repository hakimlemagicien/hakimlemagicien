import { supabase } from "@/integrations/supabase/client";
import type { JourneySet } from "./journey-model";

/** Paged and loaded only when strength is selected. No adaptive decisions or writes. */
export async function fetchJourneyStrength(
  userId: string,
  signal?: AbortSignal,
): Promise<JourneySet[]> {
  const { data: auth } = await supabase.auth.getSession();
  if (auth.session?.user.id !== userId) throw new Error("تعذّر التحقق من حسابك.");
  const pageSize = 400;
  const rows: Array<Record<string, unknown>> = [];
  for (let offset = 0; ; offset += pageSize) {
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    const query = supabase
      .from("workout_set_logs")
      .select(
        "id, exercise_external_id, session_date, actual_load, weight_kg, actual_reps, reps, set_type, skipped, set_completed",
      )
      .eq("user_id", userId)
      .order("session_date", { ascending: true })
      .order("id", { ascending: true })
      .range(offset, offset + pageSize - 1);
    const { data, error } = signal ? await query.abortSignal(signal) : await query;
    if (error) throw new Error("تعذّر تحميل سجل أداء التمارين. حاول مجددًا.");
    rows.push(...((data ?? []) as Array<Record<string, unknown>>));
    if ((data?.length ?? 0) < pageSize) break;
  }
  const ids = [...new Set(rows.map((r) => String(r.exercise_external_id)))];
  const names = new Map<string, string>();
  for (let index = 0; index < ids.length; index += 80) {
    const query = supabase
      .from("exercises")
      .select("external_id, name_ar")
      .in("external_id", ids.slice(index, index + 80));
    const { data, error } = signal ? await query.abortSignal(signal) : await query;
    if (error) throw new Error("تعذّر تحميل أسماء التمارين. حاول مجددًا.");
    data?.forEach((row) => names.set(String(row.external_id), row.name_ar));
  }
  return rows.map((row) => ({
    id: String(row.id),
    exerciseId: String(row.exercise_external_id),
    exerciseName: names.get(String(row.exercise_external_id)) ?? "تمرين مسجّل",
    date: String(row.session_date),
    load: row.actual_load == null ? (row.weight_kg as number | null) : (row.actual_load as number),
    reps: row.actual_reps == null ? (row.reps as number | null) : (row.actual_reps as number),
    completed: row.set_completed !== false,
    skipped: Boolean(row.skipped),
    setType: row.set_type as string | null,
  }));
}
