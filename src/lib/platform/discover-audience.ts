export const DISCOVER_AUDIENCES = ["female", "male", "all"] as const;
export type DiscoverAudience = (typeof DISCOVER_AUDIENCES)[number];

/** Legacy CMS value `food` maps to `all` (everyone). */
export const DISCOVER_AUDIENCE_OPTIONS: Array<{ id: DiscoverAudience; label: string; hint: string }> = [
  { id: "female", label: "بنات", hint: "يظهر للعملاء الإناث فقط" },
  { id: "male", label: "ذكور", hint: "يظهر للعملاء الذكور فقط" },
  { id: "all", label: "الكل", hint: "يظهر لجميع العملاء بغض النظر عن الجنس" },
];

export const CONTENT_COVER_SIZE = { width: 1080, height: 1350, ratio: "4:5" } as const;

export function parseDiscoverAudience(value: unknown): DiscoverAudience | null {
  if (value === "female" || value === "male" || value === "all") return value;
  if (value === "food") return "all";
  return null;
}

export function contentVisibleToAudience(
  audience: DiscoverAudience | null | undefined,
  gender: "male" | "female" | null,
): boolean {
  if (!audience || audience === "all") return true;
  if (!gender) return false;
  return audience === gender;
}

export function parseGalleryImages(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
    .map((item) => item.trim());
}

export function contentGalleryImages(input: {
  coverImage?: string | null;
  galleryImages?: string[] | null;
}): string[] {
  const cover = input.coverImage?.trim() || "";
  const gallery = (input.galleryImages ?? []).map((item) => item.trim()).filter(Boolean);
  const ordered = cover ? [cover, ...gallery.filter((item) => item !== cover)] : gallery;
  return [...new Set(ordered)];
}

/**
 * Goal targeting (owner request 2026-12-07): a post can be limited to some quiz goals (e.g. «glutes»,
 * «muscle»). An empty list means every goal. Stored in discover_content.type_payload.goals.
 */
const CANONICAL_TO_QUIZ_GOAL: Record<string, string> = {
  muscle_growth: "muscle",
  muscle_gain: "muscle",
  glute_growth: "glutes",
  slim_toned_waist: "waist",
  toned_arms_upper_body: "tone",
  feminine_balanced_body: "body",
  fat_loss: "fat",
  healthy_weight_gain: "gain",
  athletic_physique: "athletic",
  body_reshape: "shape",
  fitness_energy: "fitness",
};

export function normalizeQuizGoalId(value: string | null | undefined): string | null {
  const key = value?.trim().toLowerCase() ?? "";
  if (!key) return null;
  return CANONICAL_TO_QUIZ_GOAL[key] ?? key;
}

export function parseDiscoverGoals(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [
    ...new Set(
      value
        .filter((item): item is string => typeof item === "string")
        .map((item) => normalizeQuizGoalId(item))
        .filter((item): item is string => Boolean(item)),
    ),
  ];
}

/** Visible when the post targets every goal, or the viewer's goal is one of its goals. */
export function contentVisibleToGoal(goals: string[] | null | undefined, viewerGoal: string | null): boolean {
  if (!goals || goals.length === 0) return true;
  const goal = normalizeQuizGoalId(viewerGoal);
  return goal !== null && goals.includes(goal);
}
