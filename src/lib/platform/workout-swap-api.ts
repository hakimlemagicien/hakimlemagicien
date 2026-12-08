/**
 * Alternatives for «استبدال التمرين» inside the session (2026-12-09).
 * Reads the active library only; ranking and the gender / place rules live in session-tools.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { fetchExercisesByExternalIds } from "@/lib/platform/exercise-library";
import { readMediaVariantsMap } from "@/lib/platform/exercise-media-variants/metadata";
import { buildSessionExercise } from "@/hooks/useTodayWorkout";
import type { WorkoutSessionExercise } from "@/lib/platform/workout-session";
import {
  nameStem,
  rankSwapCandidates,
  sessionEnvironment,
  type SwapAudience,
  type SwapCandidateRow,
} from "@/lib/platform/workout-runtime/session-tools";

const database = supabase as unknown as SupabaseClient;

const SELECT =
  "id,external_id,name_ar,exercise_type,substitution_group,primary_movement_role,primary_muscle_canonical,muscle_group_id,location_compatibility,video_status,sort_order,metadata";

type Row = Omit<SwapCandidateRow, "hasFemaleVideo"> & { metadata: Record<string, unknown> | null };

function toCandidate(row: Row): SwapCandidateRow {
  const female = readMediaVariantsMap(row.metadata ?? null).FEMALE?.VIDEO;
  return { ...row, hasFemaleVideo: female?.status === "READY" && Boolean(female.path) };
}

/** PostgREST `or` value: quote and escape so Arabic names and commas are safe. */
function quoted(value: string) {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

export async function fetchSessionSwapOptions(input: {
  current: WorkoutSessionExercise;
  sessionExercises: WorkoutSessionExercise[];
  audience: SwapAudience;
  limit?: number;
}): Promise<WorkoutSessionExercise[]> {
  const ids = [...new Set(input.sessionExercises.map((item) => item.external_id))];
  const { data: sessionRows, error: sessionError } = await database
    .from("exercises")
    .select(SELECT)
    .in("external_id", ids);
  if (sessionError) throw sessionError;
  const sessionCandidates = ((sessionRows ?? []) as Row[]).map(toCandidate);
  const current = sessionCandidates.find((row) => row.external_id === input.current.external_id);
  if (!current) return [];

  const filters: string[] = [];
  if (current.substitution_group) filters.push(`substitution_group.eq.${quoted(current.substitution_group)}`);
  if (current.primary_movement_role) filters.push(`primary_movement_role.eq.${quoted(current.primary_movement_role)}`);
  if (current.primary_muscle_canonical) filters.push(`primary_muscle_canonical.eq.${quoted(current.primary_muscle_canonical)}`);
  if (current.muscle_group_id) filters.push(`muscle_group_id.eq.${current.muscle_group_id}`);
  const stem = nameStem(current.name_ar);
  if (stem) filters.push(`name_ar.like.${quoted(`${stem}*`)}`);
  if (!filters.length) return [];

  let query = database
    .from("exercises")
    .select(SELECT)
    .eq("is_active", true)
    .eq("video_status", "ready")
    .or(filters.join(","))
    .limit(120);
  if (current.exercise_type) query = query.eq("exercise_type", current.exercise_type);
  const { data, error } = await query;
  if (error) throw error;

  const ranked = rankSwapCandidates({
    current,
    candidates: ((data ?? []) as Row[]).map(toCandidate),
    sessionExternalIds: ids,
    environment: sessionEnvironment(sessionCandidates.map((row) => row.location_compatibility)),
    audience: input.audience,
    limit: input.limit ?? 6,
  });
  if (!ranked.length) return [];

  const details = await fetchExercisesByExternalIds(ranked.map((row) => row.external_id));
  const byId = new Map(details.map((row) => [row.external_id, row]));
  const built = await Promise.all(
    ranked.map(async (row) => {
      const detail = byId.get(row.external_id);
      if (!detail) return null;
      try {
        return await buildSessionExercise(
          {
            external_id: row.external_id,
            sets: input.current.sets,
            reps: input.current.reps ?? undefined,
            duration_seconds: input.current.durationSeconds ?? undefined,
            rest_seconds: input.current.restSeconds,
            assignmentId: input.current.assignmentId,
            assignmentExerciseId: input.current.assignmentExerciseId,
            assignmentDayId: input.current.assignmentDayId,
            activity_role: input.current.activityRole ?? null,
          },
          detail,
          input.audience === "female" ? "FEMALE" : (input.current.preferredMediaVariant ?? "STANDARD"),
        );
      } catch {
        return null;
      }
    }),
  );
  return built.filter((item): item is WorkoutSessionExercise => item !== null);
}
