/**
 * Workout history (Training V2 phase 10, 2026-12-07): every session by date with every
 * set the client really logged. Read-only; nothing here overwrites earlier sessions
 * (sets are keyed per day + exercise + set number).
 */
import { supabase } from "@/integrations/supabase/client";
import { V2_EFFORT_LABELS_AR } from "@/lib/platform/workout-runtime/effort";
import type { TrainingV2Effort } from "@/lib/platform/training-v2-contracts";

export type HistorySession = {
  id: string;
  sessionDate: string;
  status: string;
  startedAt: string | null;
  completedAt: string | null;
  completedWorkingSets: number | null;
  completedExerciseCount: number | null;
  prescribedExerciseCount: number | null;
};

export type HistorySet = {
  exerciseExternalId: string;
  exerciseName: string;
  setNumber: number;
  load: number | null;
  reps: number | null;
  durationSeconds: number | null;
  effort: string | null;
  notes: string;
  restSeconds: number | null;
  skipped: boolean;
};

export async function fetchWorkoutHistory(limit = 40): Promise<HistorySession[]> {
  const { data: auth } = await supabase.auth.getSession();
  const userId = auth.session?.user.id;
  if (!userId) return [];
  const { data, error } = await supabase
    .from("workout_sessions")
    .select(
      "id, session_date, status, started_at, completed_at, completed_working_sets, completed_exercise_count, prescribed_exercise_count",
    )
    .eq("user_id", userId)
    .order("session_date", { ascending: false })
    .order("started_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return ((data ?? []) as Array<Record<string, unknown>>).map((row) => ({
    id: String(row.id),
    sessionDate: String(row.session_date),
    status: String(row.status ?? ""),
    startedAt: (row.started_at as string | null) ?? null,
    completedAt: (row.completed_at as string | null) ?? null,
    completedWorkingSets: (row.completed_working_sets as number | null) ?? null,
    completedExerciseCount: (row.completed_exercise_count as number | null) ?? null,
    prescribedExerciseCount: (row.prescribed_exercise_count as number | null) ?? null,
  }));
}

export async function fetchSessionSets(
  session: Pick<HistorySession, "id" | "sessionDate">,
): Promise<HistorySet[]> {
  const { data: auth } = await supabase.auth.getSession();
  const userId = auth.session?.user.id;
  if (!userId) return [];
  const { data, error } = await supabase
    .from("workout_set_logs")
    .select(
      "exercise_external_id, set_number, actual_load, weight_kg, actual_reps, reps, actual_duration_seconds, effort_v2, effort, notes, actual_rest_seconds, skipped, workout_session_id, created_at",
    )
    .eq("user_id", userId)
    .eq("session_date", session.sessionDate)
    .order("created_at", { ascending: true });
  if (error) throw error;
  const rows = ((data ?? []) as Array<Record<string, unknown>>).filter(
    (row) => !row.workout_session_id || row.workout_session_id === session.id,
  );
  const ids = [...new Set(rows.map((row) => String(row.exercise_external_id)))];
  const names = new Map<string, string>();
  if (ids.length) {
    const { data: exercises } = await supabase
      .from("exercises")
      .select("external_id, name_ar")
      .in("external_id", ids);
    (exercises ?? []).forEach((row) => names.set(String(row.external_id), String(row.name_ar)));
  }
  return rows.map((row) => {
    const effortV2 = row.effort_v2 as TrainingV2Effort | null;
    return {
      exerciseExternalId: String(row.exercise_external_id),
      exerciseName: names.get(String(row.exercise_external_id)) ?? String(row.exercise_external_id),
      setNumber: Number(row.set_number),
      load: (row.actual_load as number | null) ?? (row.weight_kg as number | null) ?? null,
      reps: (row.actual_reps as number | null) ?? (row.reps as number | null) ?? null,
      durationSeconds: (row.actual_duration_seconds as number | null) ?? null,
      effort: effortV2 ? V2_EFFORT_LABELS_AR[effortV2] : ((row.effort as string | null) ?? null),
      notes: String(row.notes ?? ""),
      restSeconds: (row.actual_rest_seconds as number | null) ?? null,
      skipped: Boolean(row.skipped),
    };
  });
}

/** Group sets by exercise, keeping the order they were done in. */
export function groupSetsByExercise(sets: HistorySet[]) {
  const groups: Array<{ id: string; name: string; sets: HistorySet[] }> = [];
  for (const set of sets) {
    let group = groups.find((item) => item.id === set.exerciseExternalId);
    if (!group) {
      group = { id: set.exerciseExternalId, name: set.exerciseName, sets: [] };
      groups.push(group);
    }
    group.sets.push(set);
  }
  groups.forEach((group) => group.sets.sort((a, b) => a.setNumber - b.setNumber));
  return groups;
}
