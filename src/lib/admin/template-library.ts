/**
 * Template library (owner request 2026-12-01): create, edit and delete training templates in one place;
 * «البرامج التدريبية» then picks one per goal × place × level × days with «تغيير».
 * Server rules (see migration 20261201230000_template_library.sql): library templates reach clients only
 * once assigned to a program; a template used by a program cannot be deleted or change its days.
 */
import { supabase } from "@/integrations/supabase/client";
import { QUIZ_GOALS, type ReviewSession } from "@/lib/admin/admin-templates-review";

export type LibraryTemplate = {
  id: string;
  slug: string;
  name_ar: string;
  description_ar: string | null;
  strategy: string | null;
  environment: "HOME" | "GYM" | string;
  level: "BEGINNER" | "INTERMEDIATE" | "ADVANCED" | string;
  days: number;
  gender: "male" | "female" | "all" | string;
  weeks: number;
  updated_at: string;
  created_at: string;
  published: boolean;
  library: boolean;
  /** The coach set the weekdays (day number = ISO weekday): new clients get them by default. */
  coach_weekdays?: boolean;
  /** Quiz goal chosen when the template was created in the library (e.g. «glutes»), or the program copy's goal. */
  goal_id: string | null;
  ready: boolean;
  female_media: boolean;
  active_clients: number;
  used_in: Array<{ gender: string; goal_id: string; environment: string; level: string; days: number }>;
  sessions: ReviewSession[] | null;
};

type Rpc = { rpc: (name: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: { message?: string } | null }> };
const db = supabase as unknown as Rpc;

export function templateLibraryErrorAr(message: string | undefined): string {
  const [key, detail] = String(message ?? "").split(":");
  switch (key) {
    case "template_in_use":
      return detail
        ? `هذا القالب مستخدم في ${Number(detail) === 1 ? "برنامج واحد" : `${detail} برامج`}. غيّره أولاً في «البرامج التدريبية» ثم احذفه.`
        : "هذا القالب مستخدم في برنامج، فلا يمكن تغيير عدد أيامه. انسخه وعدّل النسخة.";
    case "gym_only_in_home":
      return `القالب المصدر فيه ${detail ?? ""} تمارين تحتاج جيم. لنسخة منزلية اختر قالباً منزلياً أو ابدأ من الصفر.`;
    case "weekdays_count_mismatch":
      return `اختر ${detail ?? ""} أيام بالضبط، بعدد حصص القالب.`;
    case "invalid_weekdays":
      return "الأيام غير صحيحة. اختر أياماً مختلفة.";
    case "invalid_name":
      return "اكتب اسماً للقالب (90 حرفاً كحد أقصى).";
    case "invalid_day_title":
      return "اسم اليوم مطلوب (60 حرفاً كحد أقصى).";
    case "program_not_found":
      return "القالب غير موجود أو حُذف. حدّث الصفحة.";
    case "forbidden":
    case "staff_permission_required":
      return "ليست لديك صلاحية إدارة القوالب.";
    default:
      return "تعذر تنفيذ العملية. أعد المحاولة.";
  }
}

async function call<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.rpc(name, args);
  if (error) throw new Error(templateLibraryErrorAr(error.message));
  return data as T;
}

/** Links are mirrored to the three levels (2026-12-04), so a program is one gender × goal × place × days. */
export function uniqueTemplateUses(used: LibraryTemplate["used_in"]): LibraryTemplate["used_in"] {
  const seen = new Set<string>();
  return used.filter((u) => {
    const key = `${u.gender}|${u.goal_id}|${u.environment}|${u.days}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export const fetchTemplateLibrary = () =>
  call<LibraryTemplate[]>("admin_template_library_index").then((d) =>
    (d ?? []).map((t) => ({ ...t, used_in: uniqueTemplateUses(t.used_in ?? []) })),
  );

export const createLibraryTemplate = (input: {
  name: string;
  gender: "male" | "female";
  environment: "HOME" | "GYM";
  level: "BEGINNER" | "INTERMEDIATE" | "ADVANCED";
  days: number;
  strategy: string;
  goalId: string | null;
  sourceId: string | null;
}) =>
  call<{ id: string }>("admin_template_create", {
    p_name_ar: input.name,
    p_gender: input.gender,
    p_environment: input.environment,
    p_level: input.level,
    p_days: input.days,
    p_strategy: input.strategy,
    p_source_template_id: input.sourceId,
    p_goal_id: input.goalId,
  }).then((d) => d.id);

export const setLibraryTemplateDays = (id: string, days: number) =>
  call<{ ready: boolean }>("admin_template_set_days", { p_template_id: id, p_days: days });

export const updateLibraryTemplate = (id: string, name: string | null, dayTitles: Record<string, string> | null) =>
  call("admin_template_update", { p_template_id: id, p_name_ar: name, p_day_titles: dayTitles });

export const setLibraryTemplateWeekdays = (id: string, weekdays: number[]) =>
  call("admin_template_set_weekdays", { p_template_id: id, p_weekdays: weekdays });

/** ISO weekday (template day_number) → Arabic name. Ordered Monday first, like the sessions. */
export const WEEKDAYS_AR: Array<[number, string]> = [
  [1, "الإثنين"],
  [2, "الثلاثاء"],
  [3, "الأربعاء"],
  [4, "الخميس"],
  [5, "الجمعة"],
  [6, "السبت"],
  [7, "الأحد"],
];
export const weekdayNameAr = (n: number) => WEEKDAYS_AR.find(([d]) => d === n)?.[1] ?? `اليوم ${n}`;

/** Days clients get today when the template's days were not set by the coach (app automatic layout). */
const AUTO_WEEKDAYS: Record<number, number[]> = { 2: [2, 5], 3: [1, 3, 5], 4: [1, 2, 4, 6], 5: [1, 2, 3, 4, 5] };
export function automaticWeekdays(sessionDays: number[]): number[] {
  return AUTO_WEEKDAYS[sessionDays.length] ?? sessionDays;
}

export const archiveLibraryTemplate = (id: string) => call("admin_template_archive", { p_template_id: id });

/** Re-checks completeness; a finished template is linked to its goal when that slot is empty (linked = true). */
export const refreshLibraryTemplate = (id: string) =>
  call<{ ready: boolean; linked?: boolean }>("admin_template_refresh", { p_template_id: id });

// ───────────────────────── labels and filters ─────────────────────────

/** Goal types offered when creating a template (the template's training strategy). */
export const TEMPLATE_STRATEGIES: Array<{ key: string; label: string }> = [
  { key: "MUSCLE_GAIN", label: "بناء العضلات" },
  { key: "FAT_LOSS", label: "خسارة الدهون" },
  { key: "BODY_RECOMPOSITION", label: "شد وتنسيق الجسم" },
  { key: "GLUTE_FOCUS", label: "تكبير المؤخرة" },
  { key: "GENERAL_FITNESS", label: "لياقة عامة" },
  { key: "ATHLETIC_PERFORMANCE", label: "جسم رياضي" },
  { key: "STRENGTH", label: "قوة" },
];

export function strategyLabelAr(key: string | null | undefined): string {
  return TEMPLATE_STRATEGIES.find((s) => s.key === key)?.label ?? "عام";
}

/** The goals the owner sees in the quiz, per gender — the template's goal is chosen from these. */
export function goalsForGender(gender: "male" | "female") {
  return QUIZ_GOALS.filter((g) => g.gender === gender);
}

/** Goal shown for a template: its quiz goal when known, else its training strategy. */
export function templateGoalLabelAr(t: Pick<LibraryTemplate, "gender" | "goal_id" | "strategy">): string {
  const goal = t.goal_id ? QUIZ_GOALS.find((g) => g.goalId === t.goal_id && (g.gender === t.gender || t.gender === "all")) : null;
  return goal?.label ?? strategyLabelAr(t.strategy);
}

export function goalLabelAr(gender: string, goalId: string): string {
  return QUIZ_GOALS.find((g) => g.gender === gender && g.goalId === goalId)?.label ?? goalId;
}

export type TemplateStatus = "used" | "unused" | "incomplete";

export function templateStatus(t: Pick<LibraryTemplate, "used_in" | "ready">): TemplateStatus {
  if (!t.ready) return "incomplete";
  return t.used_in.length ? "used" : "unused";
}

export type TemplateFilters = {
  query: string;
  gender: "" | "male" | "female";
  place: "" | "HOME" | "GYM";
  level: string;
  days: number | null;
  status: "" | TemplateStatus;
};

export const EMPTY_TEMPLATE_FILTERS: TemplateFilters = { query: "", gender: "", place: "", level: "", days: null, status: "" };

const norm = (s: string) =>
  s.toLowerCase().replace(/[ً-ْـ]/g, "").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").trim();

export function filterTemplates(rows: LibraryTemplate[], f: TemplateFilters): LibraryTemplate[] {
  const q = norm(f.query);
  return rows.filter((t) => {
    if (q) {
      const exercises = (t.sessions ?? []).flatMap((s) => (s.exercises ?? []).map((e) => `${e.name_ar} ${e.external_id}`)).join(" ");
      const hay = norm(`${t.name_ar} ${templateGoalLabelAr(t)} ${exercises}`);
      if (!q.split(/\s+/).every((w) => hay.includes(w))) return false;
    }
    if (f.gender && t.gender !== f.gender && t.gender !== "all") return false;
    if (f.place && t.environment !== f.place) return false;
    if (f.level && t.level !== f.level) return false;
    if (f.days != null && t.days !== f.days) return false;
    if (f.status && templateStatus(t) !== f.status) return false;
    return true;
  });
}

/** Templates a new one can start from: same place (home only from home), same gender or unisex. */
export function copySources(rows: LibraryTemplate[], gender: string, environment: string): LibraryTemplate[] {
  return rows
    .filter((t) => (environment === "HOME" ? t.environment === "HOME" : true))
    .sort(
      (a, b) =>
        (a.gender === gender ? 0 : 1) - (b.gender === gender ? 0 : 1) ||
        (a.environment === environment ? 0 : 1) - (b.environment === environment ? 0 : 1) ||
        a.name_ar.localeCompare(b.name_ar, "ar"),
    );
}

export function mainExerciseCount(s: ReviewSession): number {
  return (s.exercises ?? []).filter(
    (e) => !["GENERAL_WARM_UP", "TARGETED_DYNAMIC_WARM_UP", "EXERCISE_SPECIFIC_RAMP_UP", "POST_WORKOUT_CARDIO"].includes(e.role ?? "MAIN_RESISTANCE"),
  ).length;
}

/** «حصة فارغة» / «حصتان فارغتان» / «3 حصص فارغة». */
export function emptySessionsAr(n: number): string {
  return n === 1 ? "حصة فارغة" : n === 2 ? "حصتان فارغتان" : `${n} حصص فارغة`;
}
