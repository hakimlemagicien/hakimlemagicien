import { supabase } from "@/integrations/supabase/client";
import { ADMIN_LIBRARY_MAX_PAGE_SIZE, clampAdminLibraryLimit } from "./admin-libraries";
import { hydrateProgramBuilder } from "./admin-program-builder";
import { buildSevenDayWeek } from "./admin-program-ops";

export type AdminProgramListItem = {
  id: string;
  slug: string;
  name_ar: string;
  name_en: string | null;
  goal: string | null;
  level: string | null;
  duration_weeks: number;
  days_per_week: number;
  version: number;
  is_published: boolean;
  archived_at: string | null;
  assignment_count: number;
  updated_at: string;
  training_location: string | null;
  /** Phase 5: list RPC may return template_contract projection. */
  metadata?: Record<string, unknown> | null;
  template_contract?: Record<string, unknown> | null;
  primary_strategy?: string | null;
  library_readiness?: string | null;
};

export type AdminProgramExercise = {
  id?: string;
  exercise_id: string;
  sort_order: number;
  sets: number;
  reps_min: number | null;
  reps_max: number | null;
  reps_label: string | null;
  rest_seconds: number;
  suggested_weight_kg: number | null;
  notes_ar: string | null;
  exercise_name_ar?: string;
  exercise_name_en?: string;
  exercise_external_id?: string;
  /** Client-facing alias — does not change library exercise name. */
  client_label_ar?: string | null;
  /** Client-facing thumbnail override URL. */
  client_thumb_url?: string | null;
  /** Storage path of an uploaded FEMALE video (preview plays it first for female programs). */
  female_video_path?: string | null;
  rir?: number | null;
  tempo?: string | null;
  role?: "warmup" | "main" | "accessory" | "finisher";
  /** Phase 5+ richer activity role (warmup ≠ ramp-up ≠ power ≠ cardio). */
  activity_role?: string | null;
  pattern?: "none" | "superset" | "circuit" | "dropset";
  pattern_group?: string | null;
  alternatives?: Array<{
    exercise_id: string;
    name_ar: string;
    name_en?: string;
    external_id: string;
  }>;
};

export type AdminProgramDay = {
  id?: string;
  day_number: number;
  day_type: string;
  title_ar: string;
  muscle_focus: string | null;
  estimated_minutes: number | null;
  estimated_calories: number | null;
  notes_ar?: string | null;
  exercises: AdminProgramExercise[];
};

export type AdminProgramWeek = {
  id?: string;
  week_number: number;
  title_ar: string | null;
  notes_ar: string | null;
  days: AdminProgramDay[];
};

export type AdminProgramDetail = AdminProgramListItem & {
  description_ar: string | null;
  versioning_complete: boolean;
  session_minutes: number | null;
  equipment: string;
  metadata: Record<string, unknown>;
  weeks: AdminProgramWeek[];
};

function mapList(row: Record<string, unknown>): AdminProgramListItem {
  const templateContract =
    row.template_contract && typeof row.template_contract === "object"
      ? (row.template_contract as Record<string, unknown>)
      : null;
  const metadata = templateContract ? { template_contract: templateContract } : null;
  return {
    id: String(row.id),
    slug: String(row.slug),
    name_ar: String(row.name_ar),
    name_en: (row.name_en as string | null) ?? null,
    goal: (row.goal as string | null) ?? null,
    level: (row.level as string | null) ?? null,
    duration_weeks: Number(row.duration_weeks ?? 12),
    days_per_week: Number(row.days_per_week ?? 4),
    version: Number(row.version ?? 1),
    is_published: Boolean(row.is_published),
    archived_at: (row.archived_at as string | null) ?? null,
    assignment_count: Number(row.assignment_count ?? 0),
    updated_at: String(row.updated_at),
    training_location: (row.training_location as string | null) ?? null,
    metadata,
    template_contract: templateContract,
    primary_strategy: (row.primary_strategy as string | null) ?? null,
    library_readiness: (row.library_readiness as string | null) ?? null,
  };
}

export async function listAdminProgramTemplates(opts: {
  query?: string;
  goal?: string | null;
  level?: string | null;
  status?: string | null;
  offset?: number;
  /** Defaults to max page (50) so V1 canonical set (37) fits one Admin page when filters are clear. */
  limit?: number;
}) {
  const { data, error } = await supabase.rpc("admin_list_program_templates", {
    p_query: opts.query?.trim() || null,
    p_goal: opts.goal || null,
    p_level: opts.level || null,
    p_status: opts.status || null,
    p_limit: clampAdminLibraryLimit(opts.limit ?? ADMIN_LIBRARY_MAX_PAGE_SIZE, ADMIN_LIBRARY_MAX_PAGE_SIZE),
    p_offset: Math.max(opts.offset ?? 0, 0),
  });
  if (error) throw error;
  const rows = ((data ?? []) as Record<string, unknown>[]).map(mapList);
  return {
    rows,
    totalCount: Number((data as Array<{ total_count?: number }> | null)?.[0]?.total_count ?? rows.length),
  };
}

export async function getAdminProgramTemplate(id: string): Promise<AdminProgramDetail> {
  const { data, error } = await supabase.rpc("admin_get_program_template", { p_id: id });
  if (error) throw error;
  const row = data as Record<string, unknown>;
  const metadata = (row.metadata as Record<string, unknown> | null) ?? {};
  const detail: AdminProgramDetail = {
    ...mapList({
      ...row,
      training_location: row.training_location ?? metadata.training_location ?? null,
    }),
    description_ar: (row.description_ar as string | null) ?? "",
    versioning_complete: Boolean(row.versioning_complete),
    session_minutes:
      typeof metadata.session_minutes === "number" ? metadata.session_minutes : Number(metadata.session_minutes) || null,
    equipment: typeof metadata.equipment === "string" ? metadata.equipment : "",
    metadata,
    weeks: ((row.weeks as AdminProgramWeek[]) ?? []).map((week) => ({
      ...week,
      days: (week.days ?? []).map((day) => ({
        ...day,
        notes_ar: day.notes_ar ?? null,
        exercises: day.exercises ?? [],
      })),
    })),
  };
  return hydrateProgramBuilder(detail);
}

export async function saveAdminProgramTemplate(
  payload: Record<string, unknown>,
  expectedUpdatedAt: string | null,
): Promise<AdminProgramDetail> {
  const { data, error } = await supabase.rpc("admin_save_program_template", {
    p_payload: payload,
    p_expected_updated_at: expectedUpdatedAt,
  });
  if (error) throw error;
  return getAdminProgramTemplate(String((data as { id: string }).id));
}

export async function publishAdminProgramTemplate(id: string): Promise<AdminProgramDetail> {
  const { error } = await supabase.rpc("admin_publish_program_template", { p_id: id });
  if (error) throw error;
  return getAdminProgramTemplate(id);
}

export async function archiveAdminProgramTemplate(id: string): Promise<AdminProgramDetail> {
  const { error } = await supabase.rpc("admin_archive_program_template", { p_id: id });
  if (error) throw error;
  return getAdminProgramTemplate(id);
}

export async function cloneAdminProgramTemplate(
  id: string,
  mode: "duplicate" | "new_version",
): Promise<AdminProgramDetail> {
  const { data, error } = await supabase.rpc("admin_clone_program_template", {
    p_id: id,
    p_mode: mode,
  });
  if (error) throw error;
  return getAdminProgramTemplate(String((data as { id: string }).id));
}

export function emptyProgramExercise(exercise?: {
  id: string;
  name_ar: string;
  name_en: string;
  external_id: string;
}): AdminProgramExercise {
  return {
    exercise_id: exercise?.id ?? "",
    sort_order: 0,
    sets: 3,
    reps_min: 8,
    reps_max: 12,
    reps_label: "",
    rest_seconds: 90,
    suggested_weight_kg: null,
    notes_ar: "",
    exercise_name_ar: exercise?.name_ar,
    exercise_name_en: exercise?.name_en,
    exercise_external_id: exercise?.external_id,
    client_label_ar: "",
    client_thumb_url: "",
    rir: 2,
    tempo: "",
    role: "main",
    pattern: "none",
    pattern_group: null,
    alternatives: [],
  };
}

export function emptyProgramDay(dayNumber = 1): AdminProgramDay {
  return {
    day_number: dayNumber,
    day_type: "workout",
    title_ar: `اليوم ${dayNumber}`,
    muscle_focus: "",
    estimated_minutes: 45,
    estimated_calories: null,
    notes_ar: "",
    exercises: [],
  };
}

export function emptyProgramWeek(weekNumber = 1, daysPerWeek = 3): AdminProgramWeek {
  return {
    week_number: weekNumber,
    title_ar: `الأسبوع ${weekNumber}`,
    notes_ar: "",
    days: buildSevenDayWeek(daysPerWeek),
  };
}

export function emptyProgramDraft(): AdminProgramDetail {
  return {
    id: "",
    slug: "",
    name_ar: "",
    name_en: "",
    goal: "fitness",
    level: "beginner",
    duration_weeks: 12,
    days_per_week: 3,
    version: 1,
    is_published: false,
    archived_at: null,
    assignment_count: 0,
    updated_at: "",
    training_location: "GYM",
    description_ar: "",
    versioning_complete: false,
    session_minutes: 45,
    equipment: "",
    metadata: { training_location: "GYM", session_minutes: 45 },
    weeks: [emptyProgramWeek(1, 3)],
  };
}

export const PROGRAM_COVER_BUCKET = "program-covers";
export const PROGRAM_COVER_MAX_BYTES = 5 * 1024 * 1024;
export const PROGRAM_COVER_MIME = ["image/jpeg", "image/png", "image/webp"] as const;

export function validateProgramCoverFile(file: File): string | null {
  if (!file.size) return "الملف فارغ.";
  if (file.size > PROGRAM_COVER_MAX_BYTES) return "حجم الصورة أكبر من 5 ميغابايت.";
  if (!PROGRAM_COVER_MIME.includes(file.type as (typeof PROGRAM_COVER_MIME)[number])) {
    return "الصيغة المسموحة: JPG أو PNG أو WebP.";
  }
  return null;
}

function programCoverExtension(file: File): "jpg" | "png" | "webp" {
  if (file.type === "image/png") return "png";
  if (file.type === "image/webp") return "webp";
  return "jpg";
}

/** Uploads a cover image and returns its public URL for metadata.builder.cover_image_url. */
export async function uploadProgramCoverImage(input: {
  file: File;
  templateId?: string | null;
}): Promise<string> {
  const validation = validateProgramCoverFile(input.file);
  if (validation) throw new Error(validation);

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) throw new Error("يجب تسجيل الدخول لرفع الصورة.");

  const folder = input.templateId?.trim() || `drafts/${user.id}`;
  const ext = programCoverExtension(input.file);
  const path = `${folder}/${Date.now()}.${ext}`;

  const { error: uploadError } = await supabase.storage.from(PROGRAM_COVER_BUCKET).upload(path, input.file, {
    upsert: true,
    contentType: input.file.type || undefined,
    cacheControl: "3600",
  });
  if (uploadError) {
    throw new Error(
      uploadError.message.includes("Bucket not found") || uploadError.message.includes("not found")
        ? "مخزن صور البرامج غير مفعّل بعد. طبّق هجرة program-covers ثم أعد المحاولة."
        : "فشل رفع الصورة. أعد المحاولة.",
    );
  }

  const { data } = supabase.storage.from(PROGRAM_COVER_BUCKET).getPublicUrl(path);
  if (!data.publicUrl) throw new Error("تعذر الحصول على رابط الصورة بعد الرفع.");
  return data.publicUrl;
}

/** Client-facing exercise thumbnail override for program builder (alias art, not library thumb). */
export async function uploadProgramClientThumb(input: {
  file: File;
  templateId?: string | null;
}): Promise<string> {
  const validation = validateProgramCoverFile(input.file);
  if (validation) throw new Error(validation);

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) throw new Error("يجب تسجيل الدخول لرفع الصورة.");

  const folder = input.templateId?.trim() || `drafts/${user.id}`;
  const ext = programCoverExtension(input.file);
  const path = `${folder}/client-thumbs/${Date.now()}.${ext}`;

  const { error: uploadError } = await supabase.storage.from(PROGRAM_COVER_BUCKET).upload(path, input.file, {
    upsert: true,
    contentType: input.file.type || undefined,
    cacheControl: "3600",
  });
  if (uploadError) {
    throw new Error(
      uploadError.message.includes("Bucket not found") || uploadError.message.includes("not found")
        ? "مخزن صور البرامج غير مفعّل بعد. طبّق هجرة program-covers ثم أعد المحاولة."
        : "فشل رفع الصورة. أعد المحاولة.",
    );
  }

  const { data } = supabase.storage.from(PROGRAM_COVER_BUCKET).getPublicUrl(path);
  if (!data.publicUrl) throw new Error("تعذر الحصول على رابط الصورة بعد الرفع.");
  return data.publicUrl;
}
