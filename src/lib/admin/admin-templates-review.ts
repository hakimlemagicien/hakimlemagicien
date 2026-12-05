/**
 * Admin template review: who receives each training template (same matching rules as the server
 * `_finalize_customer_journey` fallback path), which exercises it contains and their media status,
 * plus safe video upload (standard or female) that never touches exercise names / ids.
 */
import { supabase } from "@/integrations/supabase/client";
import { validateExerciseMediaFile } from "@/lib/admin/admin-exercise-media-contract";
import { bundledExerciseMedia } from "@/lib/platform/exercise-media-manifest.generated";
import { EXERCISE_MEDIA_BUCKET } from "@/lib/platform/exercise-media";
import { ensureCompressedVideo } from "@/lib/admin/video-compress";

export type ReviewExercise = {
  id: string;
  external_id: string;
  name_ar: string;
  role: string | null;
  sets: number | null;
  reps: string | null;
  reps_min?: number | null;
  reps_max?: number | null;
  rest_seconds?: number | null;
  notes_ar?: string | null;
  movement?: string | null;
  places?: string[] | null;
  video_status: string | null;
  female_video: string | null;
};

export type ReviewSession = {
  day: number;
  title: string | null;
  type: string;
  exercises: ReviewExercise[] | null;
};

export type ConversionChange = {
  day: number;
  day_title: string | null;
  role: string | null;
  from_id: string;
  from_name: string;
  to_id: string | null;
  to_name: string | null;
};

export type ReviewTemplate = {
  id: string;
  slug: string;
  name_ar: string;
  description_ar: string | null;
  strategy: string | null;
  environment: string;
  level: string;
  days: number;
  gender: string;
  weeks: number;
  updated_at?: string | null;
  /** Phase 4: an unpublished draft (e.g. a gym version converted for home) waiting for approval. */
  draft?: boolean;
  pending_cell?: {
    gender: "male" | "female";
    goal_id: string;
    environment: "HOME" | "GYM";
    level: "BEGINNER" | "INTERMEDIATE" | "ADVANCED";
    days: number;
  } | null;
  conversion_report?: ConversionChange[] | null;
  female_media: boolean;
  active_clients: number;
  sessions: ReviewSession[] | null;
};

type Rpc = {
  rpc: (
    name: string,
    args?: Record<string, unknown>,
  ) => Promise<{ data: unknown; error: { message?: string } | null }>;
};
const db = supabase as unknown as Rpc;

export async function fetchTemplatesReview(): Promise<ReviewTemplate[]> {
  const { data, error } = await db.rpc("admin_get_templates_review");
  if (error) throw new Error(error.message || "templates_review_failed");
  return (data ?? []) as ReviewTemplate[];
}

/* ───────── who gets this template (mirror of server matching) ───────── */

type QuizGoal = { gender: "male" | "female"; goalId: string; label: string; strategy: string };

export const QUIZ_GOALS: QuizGoal[] = [
  { gender: "male", goalId: "fat", label: "خسارة الدهون", strategy: "FAT_LOSS" },
  { gender: "male", goalId: "muscle", label: "بناء العضلات", strategy: "MUSCLE_GAIN" },
  { gender: "male", goalId: "fitness", label: "تحسين اللياقة", strategy: "GENERAL_FITNESS" },
  {
    gender: "male",
    goalId: "athletic",
    label: "جسم رياضي ومتناسق",
    strategy: "ATHLETIC_PERFORMANCE",
  },
  { gender: "male", goalId: "shape", label: "تغيير شكل الجسم", strategy: "BODY_RECOMPOSITION" },
  { gender: "male", goalId: "gain", label: "زيادة وزن صحي", strategy: "MUSCLE_GAIN" },
  { gender: "female", goalId: "fat", label: "خسارة الدهون", strategy: "FAT_LOSS" },
  { gender: "female", goalId: "glutes", label: "تكبير المؤخرة", strategy: "GLUTE_FOCUS" },
  { gender: "female", goalId: "waist", label: "خصر أنحف", strategy: "BODY_RECOMPOSITION" },
  { gender: "female", goalId: "body", label: "شد الجزء السفلي", strategy: "BODY_RECOMPOSITION" },
  { gender: "female", goalId: "fit", label: "تحسين القوام", strategy: "GENERAL_FITNESS" },
  { gender: "female", goalId: "tone", label: "شد الصدر والظهر", strategy: "BODY_RECOMPOSITION" },
];

const RELATED: Record<string, string[]> = {
  GLUTE_FOCUS: ["BODY_RECOMPOSITION", "GENERAL_FITNESS"],
  BODY_RECOMPOSITION: ["FAT_LOSS", "GENERAL_FITNESS"],
  FAT_LOSS: ["BODY_RECOMPOSITION", "GENERAL_FITNESS"],
  MUSCLE_GAIN: ["BODY_RECOMPOSITION", "STRENGTH"],
  ATHLETIC_PERFORMANCE: ["GENERAL_FITNESS"],
  GENERAL_FITNESS: ["BODY_RECOMPOSITION"],
};

const LEVELS = ["BEGINNER", "INTERMEDIATE", "ADVANCED"] as const;
const LEVEL_RANK: Record<string, number> = { BEGINNER: 1, INTERMEDIATE: 2, ADVANCED: 3 };
const ENVS = ["HOME", "GYM"] as const;
const DAYS = [2, 3, 4, 5, 6];

export type AudienceProfile = {
  goal: QuizGoal;
  env: (typeof ENVS)[number];
  level: (typeof LEVELS)[number];
  days: number;
  exactGoal: boolean;
};

function pickTemplate(
  templates: ReviewTemplate[],
  p: Omit<AudienceProfile, "exactGoal">,
): ReviewTemplate | null {
  const related = RELATED[p.goal.strategy] ?? [];
  const candidates = templates.filter((t) => {
    if (!t.sessions?.length || !t.strategy) return false;
    if (!(t.gender === "all" || t.gender === p.goal.gender)) return false;
    if (!(t.strategy === p.goal.strategy || related.includes(t.strategy))) return false;
    if (p.env === "HOME" && t.environment !== "HOME") return false;
    return (LEVEL_RANK[t.level] ?? 1) <= LEVEL_RANK[p.level];
  });
  const key = (t: ReviewTemplate) => [
    t.strategy === p.goal.strategy ? 0 : 1 + related.indexOf(t.strategy ?? ""),
    Math.abs(t.days - p.days),
    t.days > p.days ? 1 : 0,
    t.level === p.level ? 0 : 1,
    t.environment === p.env ? 0 : 1,
    t.gender === p.goal.gender ? 0 : 1,
  ];
  candidates.sort((a, b) => {
    const ka = key(a);
    const kb = key(b);
    for (let i = 0; i < ka.length; i += 1) if (ka[i] !== kb[i]) return ka[i] - kb[i];
    return a.slug.localeCompare(b.slug);
  });
  return candidates[0] ?? null;
}

/** Every quiz profile → template, grouped per template id. */
export function buildAudienceMap(templates: ReviewTemplate[]): Map<string, AudienceProfile[]> {
  const map = new Map<string, AudienceProfile[]>();
  for (const goal of QUIZ_GOALS)
    for (const env of ENVS)
      for (const level of LEVELS)
        for (const days of DAYS) {
          const t = pickTemplate(templates, { goal, env, level, days });
          if (!t) continue;
          const list = map.get(t.id) ?? [];
          list.push({ goal, env, level, days, exactGoal: t.strategy === goal.strategy });
          map.set(t.id, list);
        }
  return map;
}

const LEVEL_AR: Record<string, string> = {
  BEGINNER: "مبتدئ",
  INTERMEDIATE: "متوسط",
  ADVANCED: "متقدم",
};
const ENV_AR: Record<string, string> = { HOME: "منزل", GYM: "صالة" };

export type AudienceLine = {
  gender: "رجال" | "نساء";
  goal: string;
  detail: string;
  fallback: boolean;
};

/** Readable summary: one line per (gender, goal), e.g. «نساء · تكبير المؤخرة — منزل · مبتدئ/متوسط · 2–4 أيام». */
export function summarizeAudience(profiles: AudienceProfile[]): AudienceLine[] {
  const groups = new Map<string, AudienceProfile[]>();
  for (const p of profiles) {
    const k = `${p.goal.gender}:${p.goal.goalId}`;
    groups.set(k, [...(groups.get(k) ?? []), p]);
  }
  return [...groups.values()].map((list) => {
    const g = list[0]!.goal;
    const envs = [...new Set(list.map((p) => ENV_AR[p.env]))].join(" و");
    const range = (days: number[]) => {
      const d = [...new Set(days)].sort((x, y) => x - y);
      return d.length > 1 ? `${d[0]}–${d[d.length - 1]}` : `${d[0]}`;
    };
    const perLevel = LEVELS.filter((l) => list.some((p) => p.level === l))
      .map(
        (l) => `${LEVEL_AR[l]} ${range(list.filter((p) => p.level === l).map((p) => p.days))} أيام`,
      )
      .join(" · ");
    return {
      gender: g.gender === "female" ? "نساء" : "رجال",
      goal: g.label,
      detail: `${envs} — ${perLevel}`,
      fallback: !list[0]!.exactGoal,
    };
  });
}

/* ───────── media status ───────── */

export type ExerciseMediaState = {
  standard: boolean;
  female: boolean;
  stills: boolean;
};

export function exerciseMediaState(
  ex: Pick<ReviewExercise, "external_id" | "video_status" | "female_video">,
): ExerciseMediaState {
  const b = bundledExerciseMedia(ex.external_id);
  return {
    standard: b.video || String(ex.video_status ?? "").toLowerCase() === "ready",
    female: b.femaleVideo || String(ex.female_video ?? "").toUpperCase() === "READY",
    stills: b.stills || b.femaleStills,
  };
}

export function templateVideoCoverage(t: ReviewTemplate): {
  total: number;
  withVideo: number;
  pct: number;
} {
  const all = (t.sessions ?? []).flatMap((s) => s.exercises ?? []);
  const withVideo = all.filter((ex) => {
    const m = exerciseMediaState(ex);
    return m.standard || m.female;
  }).length;
  return {
    total: all.length,
    withVideo,
    pct: all.length ? Math.round((withVideo / all.length) * 100) : 0,
  };
}

/* ───────── safe upload ───────── */

export type VideoVariantUpload = "standard" | "female";

/**
 * Uploads an mp4 to the exercise's fixed Storage path and marks it ready.
 * Only media fields change — the server guards external_id / names and audits the replacement.
 */
export async function uploadExerciseVideo(input: {
  exerciseId: string;
  externalId: string;
  variant: VideoVariantUpload;
  file: File;
}): Promise<void> {
  // Compressed to 720p H.264 before upload (owner request 2026-12-01); no-op if the UI already did it.
  const file = await ensureCompressedVideo(input.file);
  const invalid = validateExerciseMediaFile(file, "exercise_video");
  if (invalid) throw new Error(invalid.message);
  const id = input.externalId.trim().toUpperCase();
  const path =
    input.variant === "female"
      ? `exercises/${id}/female/exercise.mp4`
      : `exercises/${id}/exercise.mp4`;
  const { error: uploadError } = await supabase.storage
    .from(EXERCISE_MEDIA_BUCKET)
    .upload(path, file, {
      upsert: true,
      contentType: "video/mp4",
      cacheControl: "3600",
    });
  if (uploadError) throw new Error("فشل رفع الملف. تأكد من الاتصال وأعد المحاولة.");
  const { error } =
    input.variant === "female"
      ? await db.rpc("admin_set_exercise_variant_video", {
          p_id: input.exerciseId,
          p_variant: "FEMALE",
          p_path: path,
        })
      : await db.rpc("admin_replace_exercise_media", {
          p_id: input.exerciseId,
          p_asset: "exercise_video",
          p_path: path,
          p_expected_updated_at: null,
        });
  if (error) {
    throw new Error(
      String(error.message).includes("forbidden")
        ? "هذه العملية متاحة للمشرف فقط."
        : "رُفع الملف لكن تعذر تفعيله. أعد المحاولة.",
    );
  }
}

/* ───────── coach goal mapping (coach mode) ───────── */

export type GoalCell = {
  gender: "male" | "female";
  goal_id: string;
  environment: "HOME" | "GYM";
  level: "BEGINNER" | "INTERMEDIATE" | "ADVANCED";
  /** Training days of this version (a place × level cell can hold several versions). */
  days: number;
  template_id: string;
  /** seeded = suggested from the old automatic choice, not yet confirmed by the coach. */
  source: "coach" | "seeded";
};

export type GoalReview = { gender: "male" | "female"; goal_id: string; closed: boolean };

export async function fetchGoalMapping(): Promise<{ cells: GoalCell[]; reviews: GoalReview[] }> {
  const { data, error } = await db.rpc("admin_get_goal_mapping");
  if (error) throw new Error(error.message || "goal_mapping_failed");
  const d = (data ?? {}) as { cells?: GoalCell[]; reviews?: GoalReview[] };
  return { cells: d.cells ?? [], reviews: d.reviews ?? [] };
}

/** Sets (or, with replaceDays, replaces) one version of a place × level cell. */
export async function setGoalTemplate(
  cell: Omit<GoalCell, "source" | "days"> & { replaceDays?: number | null },
) {
  const { error } = await db.rpc("admin_set_goal_template", {
    p_gender: cell.gender,
    p_goal_id: cell.goal_id,
    p_environment: cell.environment,
    p_level: cell.level,
    p_template_id: cell.template_id,
    p_replace_days: cell.replaceDays ?? null,
  });
  if (error) {
    throw new Error(
      String(error.message).includes("gym_template_for_home")
        ? "لا يمكن تعيين قالب صالة لعميل يتدرب في المنزل."
        : "تعذر حفظ القالب لهذه الخانة.",
    );
  }
}

/** What one new client chose in the quiz (2026-12-06) — «طلبات العملاء» on «البرامج التدريبية». */
export type ProgramRequest = {
  user_id: string;
  name: string | null;
  created_at: string;
  gender: string;
  goal_id: string;
  environment: string;
  days: number | null;
  status: string | null;
  template_name: string | null;
};

export async function fetchProgramRequests(): Promise<ProgramRequest[]> {
  const { data, error } = await db.rpc("admin_program_requests");
  if (error) throw new Error(error.message || "program_requests_failed");
  return (data ?? []) as ProgramRequest[];
}

export async function setGoalReview(gender: string, goalId: string, closed: boolean) {
  const { error } = await db.rpc("admin_set_goal_review", {
    p_gender: gender,
    p_goal_id: goalId,
    p_closed: closed,
  });
  if (error) throw new Error(error.message || "goal_review_failed");
}

export async function copyTemplateForGoal(templateId: string, nameAr: string): Promise<string> {
  const { data, error } = await db.rpc("admin_copy_template_for_goal", {
    p_template_id: templateId,
    p_name_ar: nameAr,
  });
  if (error) throw new Error("تعذر إنشاء نسخة خاصة.");
  return String((data as { id: string }).id);
}

export const GOAL_LEVELS = ["BEGINNER", "INTERMEDIATE", "ADVANCED"] as const;
export const GOAL_ENVS = ["HOME", "GYM"] as const;
export const LEVEL_LABEL_AR: Record<string, string> = {
  BEGINNER: "مبتدئ",
  INTERMEDIATE: "متوسط",
  ADVANCED: "متقدم",
};
export const ENV_LABEL_AR: Record<string, string> = { HOME: "منزل", GYM: "صالة" };

/* ───────── phase 2: edit a program session ───────── */

export type ExerciseChoice = {
  id: string;
  external_id: string;
  name_ar: string;
  movement: string | null;
  group: string | null;
  muscle: string | null;
  equipment: string | null;
  places: string[] | null;
  beginner: boolean | null;
  timed: boolean;
  video_status: string | null;
  female_video: string | null;
  /** 2026-12-01: warmup | strength | cardio | mobility, muscle group and difficulty for picker filters. */
  type?: string | null;
  difficulty?: string | null;
  muscle_code?: string | null;
  muscle_name_ar?: string | null;
  /** Extra types / muscle codes set by the coach («يصلح أيضاً كـ» / «يستهدف أيضاً»). */
  also_types?: string[] | null;
  also_muscles?: string[] | null;
};

export async function fetchExerciseChoices(): Promise<ExerciseChoice[]> {
  const { data, error } = await db.rpc("admin_get_exercise_choices");
  if (error) throw new Error(error.message || "exercise_choices_failed");
  return (data ?? []) as ExerciseChoice[];
}

export type SessionRowInput = {
  exercise_id: string;
  activity_role: string;
  sets: number;
  reps_min: number | null;
  reps_max: number | null;
  reps_label: string | null;
  rest_seconds: number | null;
  notes_ar: string | null;
};

/** Saves one session (every week of the version). Reaches new clients only; returns the new updated_at. */
export async function saveProgramDay(input: {
  templateId: string;
  day: number;
  rows: SessionRowInput[];
  expectedUpdatedAt: string | null;
}): Promise<string> {
  const { data, error } = await db.rpc("admin_program_save_day", {
    p_template_id: input.templateId,
    p_day_number: input.day,
    p_exercises: input.rows,
    p_expected_updated_at: input.expectedUpdatedAt,
  });
  if (error) throw new Error(programSaveErrorAr(error.message ?? ""));
  return String((data as { updated_at?: string } | null)?.updated_at ?? "");
}

export function programSaveErrorAr(code: string): string {
  const [key, detail] = code.split(":");
  switch (key) {
    case "program_changed_elsewhere":
      return "تغيّرت هذه النسخة من مكان آخر. أغلق النافذة وافتحها من جديد ثم أعد التعديل.";
    case "gym_only_in_home":
      return `التمرين ${detail ?? ""} يحتاج جيم ولا يمكن وضعه في نسخة منزلية.`;
    case "duplicate_exercise":
      return `التمرين ${detail ?? ""} مكرر في نفس الحصة.`;
    case "no_main_exercise":
      return "الحصة تحتاج تمريناً رئيسياً واحداً على الأقل.";
    case "session_empty":
      return "لا يمكن حفظ حصة فارغة.";
    case "session_too_long":
      return "الحصة طويلة جداً (أكثر من 20 تمريناً).";
    case "invalid_sets":
      return "عدد المجموعات يجب أن يكون بين 1 و10.";
    case "invalid_reps":
      return "التكرارات غير صحيحة: أدخل مدى مثل 8-12 أو وقتاً مثل 40 ث.";
    case "invalid_rest":
      return "الراحة يجب أن تكون بين 0 و600 ثانية.";
    case "invalid_day_title":
      return "اسم الحصة طويل جداً (40 حرفاً كحد أقصى).";
    case "invalid_art":
      return "صورة العضلات غير معروفة.";
    case "invalid_art_name":
      return "اكتب اسماً للصورة (40 حرفاً كحد أقصى).";
    case "art_not_found":
      return "الصورة غير موجودة.";
    case "forbidden":
    case "staff_permission_required":
      return "ليست لديك صلاحية تعديل البرامج.";
    default:
      return "تعذر حفظ الحصة. أعد المحاولة.";
  }
}

/* ───────── phase 3: versions by training days ───────── */

/** Same rule as _finalize_customer_journey: exact days, else closest below, else smallest above. */
export function pickVersionForDays<T extends { days: number }>(
  versions: T[],
  days: number | null,
): T | null {
  if (!versions.length) return null;
  const req = days ?? 0;
  const below = versions.filter((v) => v.days <= req).sort((a, b) => b.days - a.days);
  if (below.length) return below[0]!;
  return [...versions].sort((a, b) => a.days - b.days)[0]!;
}

export const DAYS_LABEL_AR = (d: number) => (d === 1 ? "يوم واحد" : d === 2 ? "يومان" : `${d} أيام`);
/** Inside a sentence («نسخة يومين»، «يختار يومين»). */
export const DAYS_IN_SENTENCE_AR = (d: number) => (d === 2 ? "يومين" : `${d} أيام`);

export async function createProgramVersion(input: {
  gender: "male" | "female";
  goalId: string;
  goalLabel: string;
  environment: "HOME" | "GYM";
  level: "BEGINNER" | "INTERMEDIATE" | "ADVANCED";
  days: number;
  sourceTemplateId: string;
  /** Gym → home: replace gym-only exercises and keep the result as a draft for review. */
  convertGym?: boolean;
}): Promise<{ id: string; name_ar: string; draft?: boolean }> {
  const { data, error } = await db.rpc("admin_program_create_version", {
    p_gender: input.gender,
    p_goal_id: input.goalId,
    p_environment: input.environment,
    p_level: input.level,
    p_days: input.days,
    p_source_template_id: input.sourceTemplateId,
    p_goal_label: input.goalLabel,
    p_convert_gym: input.convertGym ?? false,
  });
  if (error) {
    const m = String(error.message ?? "");
    throw new Error(
      m.includes("version_exists")
        ? "توجد نسخة بنفس عدد الأيام لهذا الاختيار."
        : m.includes("draft_exists")
          ? "توجد مسودة لهذا الاختيار بانتظار اعتمادك."
          : m.includes("gym_only_in_home")
            ? "النسخة المصدر فيها تمارين جيم ولا يمكن نسخها للمنزل. اختر نسخة منزلية."
            : m.includes("not_enough_days_in_week")
              ? "لا يوجد أيام راحة كافية في الأسبوع لهذا العدد من الحصص."
              : m.includes("forbidden")
                ? "ليست لديك صلاحية تعديل البرامج."
                : "تعذر إنشاء النسخة. أعد المحاولة.",
    );
  }
  return data as { id: string; name_ar: string; draft?: boolean };
}

export async function removeProgramVersion(input: {
  gender: "male" | "female";
  goalId: string;
  environment: "HOME" | "GYM";
  level: "BEGINNER" | "INTERMEDIATE" | "ADVANCED";
  days: number;
}): Promise<void> {
  const { error } = await db.rpc("admin_program_remove_version", {
    p_gender: input.gender,
    p_goal_id: input.goalId,
    p_environment: input.environment,
    p_level: input.level,
    p_days: input.days,
  });
  if (error) {
    throw new Error(
      String(error.message).includes("last_version")
        ? "لا يمكن حذف النسخة الوحيدة لهذا الاختيار."
        : "تعذر حذف النسخة.",
    );
  }
}

/** Approve a draft: it becomes live and clients with that choice start receiving it. */
export async function publishProgramDraft(templateId: string): Promise<void> {
  const { error } = await db.rpc("admin_program_publish_draft", { p_template_id: templateId });
  if (error) {
    const m = String(error.message ?? "");
    throw new Error(
      m.includes("version_exists")
        ? "توجد نسخة منشورة لنفس الاختيار. احذفها أو غيّر عدد الأيام."
        : m.includes("gym_only_in_home")
          ? "المسودة ما زالت فيها تمارين جيم. استبدلها أولاً."
          : "تعذر اعتماد المسودة.",
    );
  }
}

export async function discardProgramDraft(templateId: string): Promise<void> {
  const { error } = await db.rpc("admin_program_discard_draft", { p_template_id: templateId });
  if (error) throw new Error("تعذر حذف المسودة.");
}

/** Anatomy illustrations a coach can pick for a session (same keys as the client's SessionAnatomyVisual). */
export const SESSION_ART_OPTIONS: Array<{ key: string; label: string }> = [
  { key: "chest", label: "صدر" },
  { key: "chest-triceps", label: "صدر وترايسبس" },
  { key: "back", label: "ظهر" },
  { key: "back-biceps", label: "ظهر وبايسبس" },
  { key: "shoulders", label: "أكتاف" },
  { key: "arms", label: "ذراعين" },
  { key: "legs", label: "أرجل" },
  { key: "glutes", label: "أرداف" },
  { key: "upper", label: "الجزء العلوي" },
  { key: "full-body", label: "الجسم كامل" },
  { key: "core", label: "بطن" },
];

export type SessionLook = { title: string | null; art: string | null };

/** The coach's session name and anatomy image (null = automatic from the exercises). */
export async function fetchSessionLook(templateId: string, day: number): Promise<SessionLook> {
  const { data, error } = await db.rpc("admin_program_get_day_look", {
    p_template_id: templateId,
    p_day_number: day,
  });
  if (error) throw new Error(programSaveErrorAr(error.message ?? ""));
  const look = (data ?? {}) as Partial<SessionLook>;
  return { title: look.title ?? null, art: look.art ?? null };
}

export async function saveSessionLook(input: {
  templateId: string;
  day: number;
  title: string | null;
  art: string | null;
}): Promise<void> {
  const { error } = await db.rpc("admin_program_set_day_look", {
    p_template_id: input.templateId,
    p_day_number: input.day,
    p_title: input.title,
    p_art: input.art,
  });
  if (error) throw new Error(programSaveErrorAr(error.message ?? ""));
}

/** Coach-uploaded anatomy images (2026-12-06), stored in the public program-covers bucket under session-art/. */
export type SessionArtImage = { id: string; name: string; path: string };
const SESSION_ART_BUCKET = "program-covers";

/** Value saved as the session's art for a gallery image. */
export const sessionArtImageValue = (path: string) => `img:${path}`;

export async function fetchSessionArtLibrary(): Promise<SessionArtImage[]> {
  const { data, error } = await db.rpc("admin_session_art_list");
  if (error) throw new Error(programSaveErrorAr(error.message ?? ""));
  return (Array.isArray(data) ? data : []) as SessionArtImage[];
}

/** Shrinks the image to 560 px wide (keeps transparency) so the client card stays light. */
async function shrinkSessionArt(file: File): Promise<{ blob: Blob; ext: "webp" | "png" }> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 560 / bitmap.width);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const encode = (type: string, quality?: number) =>
    new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
  const webp = await encode("image/webp", 0.8);
  if (webp && webp.type === "image/webp") return { blob: webp, ext: "webp" };
  const png = await encode("image/png");
  if (!png) throw new Error("تعذر قراءة الصورة.");
  return { blob: png, ext: "png" };
}

export async function uploadSessionArt(input: { file: File; name: string }): Promise<SessionArtImage> {
  const name = input.name.trim();
  if (!name || name.length > 40) throw new Error("اكتب اسماً للصورة (40 حرفاً كحد أقصى).");
  if (!/^image\/(png|jpeg|webp)$/.test(input.file.type)) throw new Error("الصيغة المسموحة: PNG أو JPG أو WebP.");
  if (input.file.size > 15 * 1024 * 1024) throw new Error("حجم الصورة كبير جداً.");
  const { blob, ext } = await shrinkSessionArt(input.file);
  const path = `session-art/${crypto.randomUUID()}.${ext}`;
  const { error: upErr } = await supabase.storage.from(SESSION_ART_BUCKET).upload(path, blob, {
    contentType: `image/${ext}`,
    cacheControl: "31536000",
    upsert: false,
  });
  if (upErr) throw new Error("فشل رفع الصورة. أعد المحاولة.");
  const { data, error } = await db.rpc("admin_session_art_add", { p_name: name, p_path: path });
  if (error) {
    await supabase.storage.from(SESSION_ART_BUCKET).remove([path]);
    throw new Error(programSaveErrorAr(error.message ?? ""));
  }
  return data as SessionArtImage;
}

/** Hides the image from the gallery; sessions already using it keep showing it. */
export async function removeSessionArt(id: string): Promise<void> {
  const { error } = await db.rpc("admin_session_art_remove", { p_id: id });
  if (error) throw new Error(programSaveErrorAr(error.message ?? ""));
}

/** Full session length the client sees on the card (minutes), saved for every week of the session. */
export async function saveSessionMinutes(templateId: string, day: number, minutes: number): Promise<void> {
  const { error } = await db.rpc("admin_program_set_day_minutes", {
    p_template_id: templateId,
    p_day_number: day,
    p_minutes: Math.min(240, Math.max(1, Math.round(minutes))),
  });
  if (error) throw new Error(programSaveErrorAr(error.message ?? ""));
}
