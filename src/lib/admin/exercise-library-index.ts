/**
 * Exercise library redesign (owner request 2026-12-01): the whole library is loaded once (≈320 rows) and
 * searched / filtered / grouped on the phone, so every tap answers instantly.
 *
 * Video truth per gender:
 *  - men (STANDARD): uploaded + ready in the DB, or a real bundled demo → "ready"; otherwise "missing".
 *  - women (FEMALE): uploaded from the admin (metadata FEMALE VIDEO READY) → "ready"; a bundled female clip is a
 *    4-second clip made from photos → "temporary" (still needs a real recording); otherwise "missing".
 */
import { supabase } from "@/integrations/supabase/client";
import { bundledVariantVideoUrl, exerciseHasRealMotionVideo } from "@/lib/platform/exercise-real-motion-video";

export type LibraryGender = "male" | "female";
/** fallback = women's programs play the men's real video (no women's upload). */
export type VideoState = "ready" | "fallback" | "temporary" | "missing";

export type LibraryExercise = {
  id: string;
  external_id: string;
  name_ar: string;
  name_en: string;
  muscle_group_id: string;
  muscle_code: string;
  muscle_name_ar: string;
  exercise_type: string;
  difficulty: string | null;
  equipment: string | null;
  required_equipment: string[];
  location_compatibility: string[];
  is_active: boolean;
  video_status: string;
  video_path: string | null;
  thumbnail_path: string | null;
  female_video_status: string | null;
  female_video_path: string | null;
  media_variants: Record<string, unknown>;
  /** Extra types / muscle codes besides the primary ones (filters only; the engine reads the primary). */
  also_types: string[];
  also_muscles: string[];
  programs: number;
  female_programs: number;
  updated_at: string;
};

export async function fetchExerciseLibraryIndex(): Promise<LibraryExercise[]> {
  type RpcCaller = (name: string) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
  const { data, error } = await (supabase.rpc as unknown as RpcCaller)("admin_exercise_library_index");
  if (error) throw error;
  return ((data ?? []) as Record<string, unknown>[]).map(mapRow);
}

function mapRow(row: Record<string, unknown>): LibraryExercise {
  const list = (v: unknown) => (Array.isArray(v) ? v.map(String) : []);
  const str = (v: unknown) => (v == null || v === "" ? null : String(v));
  return {
    id: String(row.id),
    external_id: String(row.external_id ?? ""),
    name_ar: String(row.name_ar ?? ""),
    name_en: String(row.name_en ?? ""),
    muscle_group_id: String(row.muscle_group_id ?? ""),
    muscle_code: String(row.muscle_code ?? ""),
    muscle_name_ar: String(row.muscle_name_ar ?? ""),
    exercise_type: String(row.exercise_type ?? "strength"),
    difficulty: str(row.difficulty),
    equipment: str(row.equipment),
    required_equipment: list(row.required_equipment),
    location_compatibility: list(row.location_compatibility),
    is_active: Boolean(row.is_active),
    video_status: String(row.video_status ?? "placeholder"),
    video_path: str(row.video_path),
    thumbnail_path: str(row.thumbnail_path),
    female_video_status: str(row.female_video_status),
    female_video_path: str(row.female_video_path),
    media_variants: (row.media_variants as Record<string, unknown>) ?? {},
    also_types: list(row.also_types),
    also_muscles: list(row.also_muscles),
    programs: Number(row.programs ?? 0),
    female_programs: Number(row.female_programs ?? 0),
    updated_at: String(row.updated_at ?? ""),
  };
}

// ---------------------------------------------------------------- labels (Arabic, owner-facing)

export const TYPE_LABEL_AR: Record<string, string> = {
  warmup: "إحماء",
  strength: "قوة",
  cardio: "كارديو",
  mobility: "مرونة",
};

export const DIFFICULTY_LABEL_AR: Record<string, string> = {
  beginner: "مبتدئ",
  intermediate: "متوسط",
  advanced: "متقدم",
};

export const EQUIPMENT_LABEL_AR: Record<string, string> = {
  NO_EQUIPMENT: "بدون معدات",
  MAT: "سجادة",
  DUMBBELLS: "دمبل",
  RESISTANCE_BAND: "شريط مقاومة",
  KETTLEBELL: "كيتل بيل",
  BARBELL: "بار",
  WEIGHT_PLATE: "قرص وزن",
  MACHINE: "آلة",
  SMITH_MACHINE: "آلة سميث",
  CABLE_STATION: "كابل",
  PULL_UP_BAR: "عقلة",
  PARALLEL_BARS: "متوازي",
  ASSISTED_PULL_UP_MACHINE: "آلة عقلة مساعدة",
  BENCH: "بنش",
  TREADMILL: "سير",
  BIKE: "دراجة",
  ELLIPTICAL: "أوبتيكال",
  ROWER: "تجديف",
  SKI_ERG: "سكي إرج",
  STAIR_CLIMBER: "درج",
  VERSA_CLIMBER: "فيرسا كلايمبر",
  JUMP_ROPE: "حبل قفز",
  BATTLE_ROPES: "حبال قتال",
  SLED: "زلاجة",
  AB_WHEEL: "عجلة بطن",
  FOAM_ROLLER: "فوم رولر",
  GRIP_IMPLEMENT: "أداة قبضة",
  WEIGHTED_VEST: "سترة أوزان",
  POOL: "مسبح",
};

export function equipmentLabelAr(key: string | null | undefined): string {
  if (!key) return "بدون معدات";
  return EQUIPMENT_LABEL_AR[key] ?? key;
}

// ---------------------------------------------------------------- video state

export function maleVideoState(ex: Pick<LibraryExercise, "external_id" | "video_status">): VideoState {
  return exerciseHasRealMotionVideo({ externalId: ex.external_id, videoStatus: ex.video_status }) ? "ready" : "missing";
}

export function femaleVideoState(
  ex: Pick<LibraryExercise, "external_id" | "female_video_status" | "female_video_path">,
): VideoState {
  if (ex.female_video_status === "READY" && ex.female_video_path) return "ready";
  return bundledVariantVideoUrl(ex.external_id, "FEMALE") ? "temporary" : "missing";
}

export function videoStateFor(ex: LibraryExercise, gender: LibraryGender): VideoState {
  if (gender === "male") return maleVideoState(ex);
  const female = femaleVideoState(ex);
  if (female === "ready") return "ready";
  // Women's programs play a real men's video before the temporary clip (2026-12-01).
  return maleVideoState(ex) === "ready" ? "fallback" : female;
}

/** Clients of this gender get a real video (their own, or the men's one for women). */
export function hasRealVideoFor(ex: LibraryExercise, gender: LibraryGender): boolean {
  const state = videoStateFor(ex, gender);
  return state === "ready" || state === "fallback";
}

// ---------------------------------------------------------------- filtering

export type LibraryFilters = {
  query: string;
  gender: LibraryGender;
  place: "" | "home" | "gym";
  missingVideo: boolean;
  /** Only exercises used in this gender's published programs (banner shortcut). */
  inPrograms: boolean;
  muscles: string[]; // muscle codes
  difficulties: string[];
  equipment: string[];
  types: string[];
  status: "active" | "archived" | "all";
};

export const EMPTY_LIBRARY_FILTERS: LibraryFilters = {
  query: "",
  gender: "male",
  place: "",
  missingVideo: false,
  inPrograms: false,
  muscles: [],
  difficulties: [],
  equipment: [],
  types: [],
  status: "active",
};

/** Home = the engine's own truth (location_compatibility contains HOME). */
export function isHomeExercise(ex: Pick<LibraryExercise, "location_compatibility">): boolean {
  return ex.location_compatibility.includes("HOME");
}

/** Arabic search that ignores hamza / ta-marbuta / alef-maqsura and diacritics, so "اندفاع" finds "إندفاع". */
export function normalizeArabic(text: string): string {
  return text
    .toLowerCase()
    .replace(/[ً-ْـ]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .trim();
}

export function matchesLibraryFilters(ex: LibraryExercise, f: LibraryFilters, skip?: keyof LibraryFilters): boolean {
  const q = normalizeArabic(f.query);
  if (q) {
    const hay = normalizeArabic(`${ex.name_ar} ${ex.name_en} ${ex.external_id}`);
    if (!q.split(/\s+/).every((word) => hay.includes(word))) return false;
  }
  if (f.status !== "all" && ex.is_active !== (f.status === "active")) return false;
  if (f.place === "home" && !isHomeExercise(ex)) return false;
  if (f.place === "gym" && !ex.location_compatibility.includes("GYM")) return false;
  if (f.missingVideo && hasRealVideoFor(ex, f.gender)) return false;
  if (f.inPrograms && programsFor(ex, f.gender) === 0) return false;
  if (skip !== "muscles" && f.muscles.length && !musclesOf(ex).some((m) => f.muscles.includes(m))) return false;
  if (skip !== "difficulties" && f.difficulties.length && !f.difficulties.includes(ex.difficulty ?? "")) return false;
  if (skip !== "equipment" && f.equipment.length && !f.equipment.includes(ex.equipment ?? "NO_EQUIPMENT")) return false;
  if (skip !== "types" && f.types.length && !typesOf(ex).some((t) => f.types.includes(t))) return false;
  return true;
}

/** Primary + extra muscle codes / types of an exercise. */
export function musclesOf(ex: Pick<LibraryExercise, "muscle_code" | "also_muscles">): string[] {
  return [ex.muscle_code, ...(ex.also_muscles ?? []).filter((m) => m !== ex.muscle_code)];
}
export function typesOf(ex: Pick<LibraryExercise, "exercise_type" | "also_types">): string[] {
  return [ex.exercise_type, ...(ex.also_types ?? []).filter((t) => t !== ex.exercise_type)];
}

export function filterLibrary(rows: LibraryExercise[], f: LibraryFilters): LibraryExercise[] {
  return rows.filter((ex) => matchesLibraryFilters(ex, f));
}

/** How many results each option would give with the other filters kept (shown beside every choice). */
export function optionCounts(
  rows: LibraryExercise[],
  f: LibraryFilters,
  key: "muscles" | "difficulties" | "equipment" | "types",
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const ex of rows) {
    if (!matchesLibraryFilters(ex, f, key)) continue;
    const values =
      key === "muscles" ? musclesOf(ex)
      : key === "difficulties" ? [ex.difficulty ?? ""]
      : key === "equipment" ? [ex.equipment ?? "NO_EQUIPMENT"]
      : typesOf(ex);
    for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return counts;
}

export function activeFilterCount(f: LibraryFilters): number {
  return (
    f.muscles.length + f.difficulties.length + f.equipment.length + f.types.length +
    (f.status !== "active" ? 1 : 0) + (f.inPrograms ? 1 : 0)
  );
}

/** Sections in a fixed, meaningful order: warm-ups first, then muscles, then cardio / mobility. */
const SECTION_ORDER = [
  "warm_up", "glutes", "legs", "back", "chest", "shoulders", "biceps", "triceps", "abs",
  "calves", "forearms", "cardio", "mobility",
];

export function sortMusclesForLibrary(codes: string[]): string[] {
  const rank = (code: string) => {
    const i = SECTION_ORDER.indexOf(code);
    return i === -1 ? SECTION_ORDER.length : i;
  };
  return [...codes].sort((a, b) => rank(a) - rank(b));
}

export function groupLibrarySections(rows: LibraryExercise[]): Array<{ code: string; title: string; items: LibraryExercise[] }> {
  const map = new Map<string, { code: string; title: string; items: LibraryExercise[] }>();
  for (const ex of rows) {
    const section = map.get(ex.muscle_code) ?? { code: ex.muscle_code, title: ex.muscle_name_ar || ex.muscle_code, items: [] };
    section.items.push(ex);
    map.set(ex.muscle_code, section);
  }
  const rank = (code: string) => {
    const i = SECTION_ORDER.indexOf(code);
    return i === -1 ? SECTION_ORDER.length : i;
  };
  return [...map.values()]
    .sort((a, b) => rank(a.code) - rank(b.code) || a.title.localeCompare(b.title, "ar"))
    .map((s) => ({ ...s, items: s.items.sort((a, b) => b.programs - a.programs || a.external_id.localeCompare(b.external_id)) }));
}

/** Published programs of this gender that use the exercise (women's programs prefer the FEMALE media). */
export function programsFor(ex: Pick<LibraryExercise, "programs" | "female_programs">, gender: LibraryGender): number {
  return gender === "female" ? ex.female_programs : Math.max(0, ex.programs - ex.female_programs);
}

/** Banner: exercises used in this gender's published programs that still lack a real video for that gender. */
export function missingVideoInPrograms(rows: LibraryExercise[], gender: LibraryGender): LibraryExercise[] {
  return rows
    .filter((ex) => ex.is_active && programsFor(ex, gender) > 0 && !hasRealVideoFor(ex, gender))
    .sort((a, b) => programsFor(b, gender) - programsFor(a, gender));
}
