import { supabase } from "@/integrations/supabase/client";
import type { TrainingWeekSession } from "./home-training-week";

/** This week's small read-only projection; historical records stay in workout history. */
export async function fetchTrainingWeekSessions(
  userId: string,
  start: string,
  end: string,
  signal?: AbortSignal,
): Promise<TrainingWeekSession[]> {
  const { data: auth } = await supabase.auth.getSession();
  if (!userId || auth.session?.user.id !== userId) throw new Error("تعذّر التحقق من الحساب");
  const rows: TrainingWeekSession[] = [];
  const pageSize = 100;
  for (let offset = 0; ; offset += pageSize) {
    const query = supabase
      .from("workout_sessions")
      .select("id, session_date, status, assignment_id")
      .eq("user_id", userId)
      .gte("session_date", start)
      .lte("session_date", end)
      .order("id", { ascending: true })
      .range(offset, offset + pageSize - 1);
    const { data, error } = signal ? await query.abortSignal(signal) : await query;
    if (error) throw new Error("تعذّر تحميل حصص الأسبوع");
    rows.push(
      ...(data ?? []).map((row) => ({
        id: String(row.id),
        date: row.session_date,
        status: row.status,
        assignmentId: row.assignment_id,
      })),
    );
    if ((data?.length ?? 0) < pageSize) return rows;
  }
}
