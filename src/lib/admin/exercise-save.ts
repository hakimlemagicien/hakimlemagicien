import { supabase } from "@/integrations/supabase/client";
import { validateExerciseDraft, validateExerciseV2Draft } from "@/lib/admin/admin-libraries";
import {
  getAdminExercise,
  saveAdminExercise,
  setAdminExerciseActive,
  type AdminExerciseDetail,
} from "@/lib/admin/admin-exercises-api";

export type ExerciseDraft = Omit<AdminExerciseDetail, "updated_at"> & { updated_at: string | null };

/** Same checks as before the redesign (name, muscle, type, V2 completeness when APPROVED). */
export function validateFullExerciseDraft(draft: ExerciseDraft): Record<string, string> {
  return {
    ...validateExerciseDraft({
      external_id: draft.external_id,
      name_ar: draft.name_ar,
      name_en: draft.name_en,
      muscle_group_id: draft.muscle_group_id,
      exercise_type: draft.exercise_type,
      difficulty: draft.difficulty,
      duration_seconds: Number(draft.duration_seconds),
    }),
    ...validateExerciseV2Draft({
      v2_metadata_status: draft.v2_metadata_status,
      primary_muscle_canonical: draft.primary_muscle_canonical,
      primary_movement_role: draft.primary_movement_role,
      equipment_state: draft.equipment_state,
      required_equipment: draft.required_equipment,
      mechanics: draft.mechanics,
      is_bodyweight: draft.is_bodyweight,
      is_unilateral: draft.is_unilateral,
      prescription_mode: draft.prescription_mode,
      supports_timed_prescription: draft.supports_timed_prescription,
    }),
  };
}

/** Payload for admin_save_exercise (unchanged contract). */
export function buildExercisePayload(draft: ExerciseDraft): Record<string, unknown> {
  return {
    id: draft.id || null,
    external_id: draft.external_id || null,
    slug: draft.slug || null,
    name_ar: draft.name_ar,
    name_en: draft.name_en,
    muscle_group_id: draft.muscle_group_id,
    equipment: draft.equipment,
    difficulty: draft.difficulty,
    exercise_type: draft.exercise_type,
    primary_muscle: draft.primary_muscle,
    secondary_muscles: draft.secondary_muscles,
    coach_notes: draft.coach_notes,
    duration_seconds: Number(draft.duration_seconds),
    youtube_url: draft.youtube_url,
    video_path: draft.video_path,
    instructions_video_path: draft.instructions_video_path,
    thumbnail_path: draft.thumbnail_path,
    video_status: draft.video_status,
    instructions_status: draft.instructions_status,
    sort_order: draft.sort_order,
    v2_metadata_status: draft.v2_metadata_status,
    primary_muscle_canonical: draft.primary_muscle_canonical,
    secondary_muscles_canonical: draft.secondary_muscles_canonical,
    primary_movement_role: draft.primary_movement_role,
    secondary_movement_roles: draft.secondary_movement_roles,
    substitution_group: draft.substitution_group,
    mechanics: draft.mechanics,
    loading_type: draft.loading_type,
    required_equipment: draft.required_equipment,
    equipment_state: draft.equipment_state,
    location_compatibility: draft.location_compatibility,
    is_bodyweight: draft.is_bodyweight,
    is_unilateral: draft.is_unilateral,
    execution_sides: draft.execution_sides,
    supports_timed_prescription: draft.supports_timed_prescription,
    prescription_mode: draft.prescription_mode,
    conditioning_class: draft.conditioning_class,
    complexity: draft.complexity,
    beginner_eligible: draft.beginner_eligible,
  };
}

/**
 * The database only accepts v2_metadata_status = APPROVED on an ACTIVE exercise (exercise_v2_is_eligible
 * requires is_active), and re-checks it on every update. So:
 *  - drafts (inactive) are kept complete but REVIEW_REQUIRED;
 *  - activating = activate, then approve (the engine only uses APPROVED exercises);
 *  - archiving an approved exercise = mark REVIEW_REQUIRED, then deactivate (otherwise the DB refuses it).
 */
export async function activateAndApproveExercise(id: string): Promise<{ detail: AdminExerciseDetail; approved: boolean }> {
  const active = await setAdminExerciseActive(id, true);
  if (active.v2_metadata_status === "APPROVED") return { detail: active, approved: true };
  const candidate: ExerciseDraft = { ...active, v2_metadata_status: "APPROVED" };
  if (Object.keys(validateFullExerciseDraft(candidate)).length) return { detail: active, approved: false };
  try {
    const approved = await saveAdminExercise(buildExercisePayload(candidate), active.updated_at);
    return { detail: approved, approved: true };
  } catch {
    return { detail: active, approved: false };
  }
}

export async function archiveExercise(id: string): Promise<AdminExerciseDetail> {
  const current = await getAdminExercise(id);
  if (current.v2_metadata_status === "APPROVED") {
    await saveAdminExercise(buildExercisePayload({ ...current, v2_metadata_status: "REVIEW_REQUIRED" }), current.updated_at);
  }
  return setAdminExerciseActive(id, false);
}

/** Extra types / muscles («يصلح أيضاً كـ» / «يستهدف أيضاً») — admin filters only. */
export async function setExerciseTags(id: string, types: string[], muscles: string[]): Promise<void> {
  type RpcCaller = (n: string, a: Record<string, unknown>) => PromiseLike<{ error: { message: string } | null }>;
  const { error } = await (supabase.rpc as unknown as RpcCaller)("admin_set_exercise_tags", {
    p_id: id,
    p_types: types,
    p_muscles: muscles,
  });
  if (error) throw error;
}
