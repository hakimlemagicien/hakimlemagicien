/**
 * Client page (/admin/clients/$clientId): read-only view model of everything the client
 * entered in the quiz + profile, and the audited admin correction of intake fields.
 *
 * Edits go through existing RPCs where they exist:
 *  - goal → admin_set_client_training_goal (setAdminClientTrainingGoal)
 *  - age / height / weight / activity / body type → admin_set_client_nutrition_profile_inputs
 *  - place / days / injuries / challenge / target weight → admin_set_client_intake (this file)
 * Gender is read-only here on purpose (it decides which media the client may see).
 */
import { supabase } from "@/integrations/supabase/client";
import type { AdminClientOverview } from "@/lib/admin/admin-clients-api";
import { presentClientTrainingGoal } from "@/lib/admin/admin-client-goal";
import {
  QUIZ_ACTIVITY_LABELS_AR,
  QUIZ_BODY_TYPE_LABELS_AR,
  QUIZ_CHALLENGE_LABELS_AR,
  computeAgeFromBirthDateOrAge,
  normalizeQuizActivityLevel,
} from "@/lib/platform/client-quiz-answers";
import { STRATEGY_SUPPORTED_DAYS_PER_WEEK } from "@/lib/platform/strategy-matrix/constants";
import { formatAdminDate } from "@/lib/admin/admin-status";
import { directoryPlanLabelAr } from "@/lib/admin/admin-client-ops";

export const MISSING_AR = "لم يُدخل";

export const INTAKE_INJURY_LABELS_AR: Record<string, string> = {
  knee: "الركبة",
  shoulder: "الكتف",
  lower_back: "أسفل الظهر",
  ankle: "الكاحل",
  elbow: "المرفق",
};
export const INTAKE_INJURY_IDS = Object.keys(INTAKE_INJURY_LABELS_AR);

export const INTAKE_ENVIRONMENT_LABELS_AR: Record<"home" | "gym" | "anywhere", string> = {
  home: "المنزل",
  gym: "النادي الرياضي",
  anywhere: "المنزل والنادي",
};

export const INTAKE_DAYS_OPTIONS = STRATEGY_SUPPORTED_DAYS_PER_WEEK;

const LEVEL_LABELS_AR: Record<string, string> = {
  BEGINNER: "مبتدئ",
  INTERMEDIATE: "متوسط",
  ADVANCED: "متقدم",
  UNASSESSED: "لم يُقيَّم بعد",
  beginner: "مبتدئ",
  intermediate: "متوسط",
  advanced: "متقدم",
};

export function trainingLevelLabelAr(level: string | null | undefined): string {
  if (!level) return MISSING_AR;
  return LEVEL_LABELS_AR[level] ?? LEVEL_LABELS_AR[level.toUpperCase()] ?? MISSING_AR;
}

export function genderLabelAr(gender: string | null | undefined): string {
  if (gender === "female") return "أنثى";
  if (gender === "male") return "ذكر";
  return MISSING_AR;
}

export function environmentLabelAr(value: string | null | undefined): string {
  const key = value?.trim().toLowerCase() ?? "";
  if (key === "home" || key === "gym" || key === "anywhere") return INTAKE_ENVIRONMENT_LABELS_AR[key];
  if (key === "both") return INTAKE_ENVIRONMENT_LABELS_AR.anywhere;
  return MISSING_AR;
}

export type ClientIntakeRaw = {
  answers: Record<string, unknown>;
  trainingType: string | null;
  level: string | null;
  allergy: { status: string; knownAllergens: string[]; dislikedFoods: string[] } | null;
};

export type ClientIntakeValues = {
  gender: "male" | "female" | null;
  age: number | null;
  heightCm: number | null;
  weightKg: number | null;
  targetWeightKg: number | null;
  activityLevel: string | null;
  bodyType: string | null;
  challengeId: string | null;
  trainingEnvironment: "home" | "gym" | "anywhere" | null;
  /** Only when the client (or coach) set it explicitly; null means the product default applies. */
  trainingDaysPerWeek: number | null;
  injuryIds: string[];
  /** True when the client answered the injuries question with "none". */
  injuriesAnswered: boolean;
};

function num(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return null;
}

function str(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

export function parseClientIntakeValues(raw: ClientIntakeRaw): ClientIntakeValues {
  const a = raw.answers ?? {};
  const envRaw = (str(a.trainingEnvironment) ?? str(raw.trainingType))?.toLowerCase() ?? null;
  const env =
    envRaw === "home" || envRaw === "gym" || envRaw === "anywhere"
      ? envRaw
      : envRaw === "both"
        ? "anywhere"
        : null;
  const injuriesRaw = Array.isArray(a.injuryIds)
    ? a.injuryIds.filter((item): item is string => typeof item === "string")
    : null;
  const days = num(a.trainingDaysPerWeek) ?? num(a.training_days_per_week);
  return {
    gender: a.gender === "male" || a.gender === "female" ? a.gender : null,
    age: computeAgeFromBirthDateOrAge({
      birthDate: str(a.birthDate) ?? str(a.birth_date),
      age: num(a.age),
    }),
    heightCm: num(a.heightCm) ?? num(a.height_cm),
    weightKg: num(a.weightKg) ?? num(a.weight_kg),
    targetWeightKg: num(a.targetWeightKg) ?? num(a.target_weight_kg),
    activityLevel: normalizeQuizActivityLevel(str(a.activityLevel) ?? str(a.activity_level)),
    bodyType: str(a.bodyType) ?? str(a.body_type),
    challengeId: str(a.challengeId) ?? str(a.challenge_id),
    trainingEnvironment: env,
    trainingDaysPerWeek:
      days != null && (INTAKE_DAYS_OPTIONS as readonly number[]).includes(Math.round(days))
        ? Math.round(days)
        : null,
    injuryIds: (injuriesRaw ?? []).filter((id) => id !== "none"),
    injuriesAnswered: injuriesRaw != null && injuriesRaw.length > 0,
  };
}

export type InfoRow = { label: string; value: string; missing?: boolean; ltr?: boolean };
export type InfoSection = {
  id: "identity" | "body" | "goal" | "training" | "health" | "membership";
  title: string;
  rows: InfoRow[];
  editable: boolean;
};

function row(label: string, value: string | null | undefined, opts?: { ltr?: boolean }): InfoRow {
  const text = value?.toString().trim();
  return text
    ? { label, value: text, ltr: opts?.ltr }
    : { label, value: MISSING_AR, missing: true };
}

function fmtKg(value: number | null): string | null {
  return value == null ? null : `${Number(value.toFixed(1))} كجم`;
}

/** Builds the grouped, Arabic-only info sheet. Never returns raw codes. */
export function buildClientInfoSections(input: {
  overview: AdminClientOverview;
  values: ClientIntakeValues;
  level: string | null;
  allergy: ClientIntakeRaw["allergy"];
}): InfoSection[] {
  const { overview, values, level, allergy } = input;
  const goal = presentClientTrainingGoal(overview.goal);
  const plan = (overview.membership?.tier ?? "free").toLowerCase();
  const ends = overview.membership?.ends_at;

  const injuries = values.injuryIds.length
    ? values.injuryIds.map((id) => INTAKE_INJURY_LABELS_AR[id] ?? "إصابة أخرى").join("، ")
    : values.injuriesAnswered
      ? "لا توجد إصابات"
      : null;

  let allergyText: string | null = null;
  if (allergy?.status === "CONFIRMED_NONE") allergyText = "لا توجد حساسية";
  else if (allergy?.status === "KNOWN_ALLERGIES")
    allergyText = allergy.knownAllergens.length ? allergy.knownAllergens.join("، ") : "توجد حساسية (بدون تفاصيل)";
  const disliked = allergy?.dislikedFoods?.length ? allergy.dislikedFoods.join("، ") : null;

  return [
    {
      id: "identity",
      title: "الهوية والتواصل",
      editable: false,
      rows: [
        row("الاسم", overview.full_name),
        row("الجنس", values.gender ? genderLabelAr(values.gender) : null),
        row("العمر", values.age != null ? `${values.age} سنة` : null),
        row("الهاتف", overview.phone, { ltr: true }),
        row("البريد", overview.email, { ltr: true }),
        row("المدينة", overview.city),
        row("تاريخ التسجيل", formatAdminDate(overview.created_at)),
      ],
    },
    {
      id: "body",
      title: "الجسم",
      editable: true,
      rows: [
        row("الطول", values.heightCm != null ? `${values.heightCm} سم` : null),
        row("الوزن عند البداية", fmtKg(values.weightKg)),
        row("الوزن المستهدف", fmtKg(values.targetWeightKg)),
        row("نوع الجسم", values.bodyType ? QUIZ_BODY_TYPE_LABELS_AR[values.bodyType] : null),
      ],
    },
    {
      id: "goal",
      title: "الهدف",
      editable: true,
      rows: [
        row("الهدف", overview.goal ? goal.displayAr : null),
        row("التحدي الأكبر", values.challengeId ? QUIZ_CHALLENGE_LABELS_AR[values.challengeId] : null),
        row(
          "النشاط اليومي",
          values.activityLevel
            ? QUIZ_ACTIVITY_LABELS_AR[values.activityLevel as keyof typeof QUIZ_ACTIVITY_LABELS_AR]
            : null,
        ),
      ],
    },
    {
      id: "training",
      title: "التدريب",
      editable: true,
      rows: [
        row(
          "مكان التدريب",
          values.trainingEnvironment ? INTAKE_ENVIRONMENT_LABELS_AR[values.trainingEnvironment] : null,
        ),
        row(
          "أيام التدريب",
          values.trainingDaysPerWeek == null
            ? null
            : values.trainingDaysPerWeek === 2
              ? "يومان في الأسبوع"
              : `${values.trainingDaysPerWeek} أيام في الأسبوع`,
        ),
        row("المستوى", level ? trainingLevelLabelAr(level) : null),
      ],
    },
    {
      id: "health",
      title: "الصحة والتغذية",
      editable: true,
      rows: [
        row("الإصابات", injuries),
        row("الحساسية", allergyText),
        row("أطعمة لا يحبها", disliked),
      ],
    },
    {
      id: "membership",
      title: "العضوية",
      editable: false,
      rows: [
        row("الخطة", directoryPlanLabelAr(plan)),
        row(
          "حتى",
          plan === "free" ? "بدون تاريخ انتهاء" : ends ? formatAdminDate(ends) : null,
        ),
      ],
    },
  ];
}

export type ClientIntakePatch = {
  trainingEnvironment?: "home" | "gym" | "anywhere";
  trainingDaysPerWeek?: number;
  injuryIds?: string[];
  challengeId?: string | null;
  targetWeightKg?: number | null;
};

/** Only the fields that actually changed — the RPC refuses an empty patch. */
export function diffIntakePatch(before: ClientIntakeValues, next: ClientIntakePatch): ClientIntakePatch {
  const out: ClientIntakePatch = {};
  if (next.trainingEnvironment && next.trainingEnvironment !== before.trainingEnvironment)
    out.trainingEnvironment = next.trainingEnvironment;
  if (next.trainingDaysPerWeek != null && next.trainingDaysPerWeek !== before.trainingDaysPerWeek)
    out.trainingDaysPerWeek = next.trainingDaysPerWeek;
  if (next.injuryIds) {
    const a = [...next.injuryIds].sort().join(",");
    const b = [...before.injuryIds].sort().join(",");
    if (a !== b || !before.injuriesAnswered) out.injuryIds = next.injuryIds.length ? next.injuryIds : ["none"];
  }
  if (next.challengeId !== undefined && (next.challengeId ?? null) !== before.challengeId)
    out.challengeId = next.challengeId ?? null;
  if (next.targetWeightKg !== undefined && (next.targetWeightKg ?? null) !== before.targetWeightKg)
    out.targetWeightKg = next.targetWeightKg ?? null;
  return out;
}

/** Fields whose change means the training program should be rebuilt. */
export function patchAffectsProgram(patch: ClientIntakePatch): boolean {
  return (
    patch.trainingEnvironment !== undefined ||
    patch.trainingDaysPerWeek !== undefined ||
    patch.injuryIds !== undefined
  );
}

const INTAKE_ERRORS_AR: Record<string, string> = {
  reason_required: "اكتب سبب التعديل (5 أحرف على الأقل).",
  intake_environment_invalid: "مكان التدريب غير صالح.",
  intake_days_invalid: "عدد الأيام يجب أن يكون بين 2 و 5.",
  intake_injuries_invalid: "قائمة الإصابات غير صالحة.",
  intake_challenge_invalid: "التحدي غير صالح.",
  intake_target_weight_invalid: "الوزن المستهدف يجب أن يكون بين 35 و 300 كجم.",
  intake_nothing_to_update: "لا يوجد تغيير للحفظ.",
  nutrition_age_invalid: "العمر يجب أن يكون بين 13 و 90.",
  nutrition_height_invalid: "الطول يجب أن يكون بين 120 و 230 سم.",
  nutrition_weight_invalid: "الوزن يجب أن يكون بين 35 و 300 كجم.",
  nutrition_gender_required: "جنس العميل غير مسجّل — لا يمكن حفظ بيانات الجسم.",
  nutrition_activity_invalid: "اختر مستوى النشاط.",
  forbidden: "ليست لديك صلاحية لهذا التعديل.",
};

export function intakeErrorAr(error: unknown): string {
  const message = error instanceof Error ? error.message : String((error as { message?: string })?.message ?? error ?? "");
  for (const [code, text] of Object.entries(INTAKE_ERRORS_AR)) {
    if (message.includes(code)) return text;
  }
  return "تعذر الحفظ. حاول مرة أخرى.";
}

export async function fetchClientIntakeRaw(clientId: string): Promise<ClientIntakeRaw> {
  const db = supabase as unknown as {
    from: (t: string) => {
      select: (c: string) => {
        eq: (k: string, v: string) => {
          maybeSingle: () => Promise<{ data: Record<string, unknown> | null; error: { message: string } | null }>;
        };
      };
    };
  };
  const [profile, level, allergy] = await Promise.all([
    db.from("training_profiles").select("answers, training_type").eq("user_id", clientId).maybeSingle(),
    db.from("client_training_levels").select("training_level").eq("user_id", clientId).maybeSingle(),
    db
      .from("client_nutrition_profiles")
      .select("allergy_status, known_allergens, disliked_foods")
      .eq("client_id", clientId)
      .maybeSingle(),
  ]);
  if (profile.error) throw new Error(profile.error.message);
  let levelValue = level.error ? null : ((level.data?.training_level as string | undefined) ?? null);
  if (!levelValue) {
    // Same source as the client header (admin_get_client_experience_preview).
    try {
      const preview = await (
        supabase as unknown as {
          rpc: (
            fn: string,
            args: Record<string, unknown>,
          ) => PromiseLike<{ data: { client?: { level?: string | null } } | null }>;
        }
      ).rpc("admin_get_client_experience_preview", { p_client_id: clientId });
      levelValue = preview.data?.client?.level ?? null;
    } catch {
      levelValue = null;
    }
  }
  const al = allergy.error ? null : allergy.data;
  return {
    answers: ((profile.data?.answers as Record<string, unknown> | undefined) ?? {}) as Record<string, unknown>,
    trainingType: (profile.data?.training_type as string | null | undefined) ?? null,
    level: levelValue,
    allergy: al
      ? {
          status: String(al.allergy_status ?? "UNKNOWN"),
          knownAllergens: Array.isArray(al.known_allergens) ? (al.known_allergens as string[]) : [],
          dislikedFoods: Array.isArray(al.disliked_foods) ? (al.disliked_foods as string[]) : [],
        }
      : null,
  };
}

export async function setAdminClientIntake(input: {
  clientId: string;
  patch: ClientIntakePatch;
  reason: string;
}): Promise<void> {
  const { error } = await (
    supabase as unknown as {
      rpc: (fn: string, args: Record<string, unknown>) => Promise<{ error: { message: string } | null }>;
    }
  ).rpc("admin_set_client_intake", {
    p_client_id: input.clientId,
    p_patch: input.patch,
    p_reason: input.reason.trim(),
  });
  if (error) throw new Error(error.message);
}
