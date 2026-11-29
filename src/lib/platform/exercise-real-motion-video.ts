import { bundledExerciseMedia } from "@/lib/platform/exercise-media-manifest.generated";

/**
 * Exercises with a real motion video (not shared placeholder).
 * Sources: DB `video_status = ready`, plus bundled `video/exercise.mp4` in the repo.
 */

const assetVideoModules = import.meta.glob<string>(
  "../../assets/content/core-100-exercises/*/video/exercise.mp4",
  { eager: true, query: "?url", import: "default" },
);

/**
 * Do not glob `public/exercises/**`. Vite throws if those files are imported from JS,
 * which crashed `/admin/programs` (AdminExercisePicker lives in the programs bundle).
 * Public copies are addressed by URL (`/exercises/<id>/video/exercise.mp4`) at runtime.
 */
const PUBLIC_REAL_MOTION_VIDEO_FALLBACK_IDS = ["AB-001", "BI-002", "CH-015", "LE-015"] as const;

function externalIdFromVideoPath(path: string): string | null {
  const normalized = path.replace(/\\/g, "/");
  const assetMatch = normalized.match(/core-100-exercises\/([^/]+)\/video\/exercise\.mp4$/i);
  if (assetMatch?.[1]) return assetMatch[1]!;
  const publicMatch = normalized.match(/\/exercises\/([^/]+)\/video\/exercise\.mp4$/i);
  return publicMatch?.[1] ?? null;
}

const BUNDLED_REAL_MOTION_VIDEO_IDS = new Set<string>(PUBLIC_REAL_MOTION_VIDEO_FALLBACK_IDS);

for (const path of Object.keys(assetVideoModules)) {
  const id = externalIdFromVideoPath(path);
  if (id) BUNDLED_REAL_MOTION_VIDEO_IDS.add(id);
}

export function listBundledRealMotionVideoIds(): string[] {
  return [...BUNDLED_REAL_MOTION_VIDEO_IDS].sort((a, b) => a.localeCompare(b));
}

/** True when the exercise has a real motion video in Storage/CMS or bundled in the project. */
export function exerciseHasRealMotionVideo(input: {
  externalId: string;
  videoStatus?: string | null;
}): boolean {
  if (String(input.videoStatus ?? "").toLowerCase() === "ready") return true;
  return BUNDLED_REAL_MOTION_VIDEO_IDS.has(input.externalId);
}

const ASSET_VIDEO_URL_BY_ID = new Map<string, string>();
for (const [path, url] of Object.entries(assetVideoModules)) {
  const id = externalIdFromVideoPath(path);
  if (id && typeof url === "string") ASSET_VIDEO_URL_BY_ID.set(id.toUpperCase(), url);
}

/**
 * URL of a real motion video bundled with the app (no Storage round-trip), or null.
 * Order: preferred variant first (FEMALE for female-preference programs), then the other variant —
 * a real demo of either version beats the "coming soon" placeholder.
 */
export function bundledExerciseVideoUrl(
  externalId: string,
  preferredVariant: "STANDARD" | "FEMALE" = "STANDARD",
): string | null {
  const id = externalId.trim().toUpperCase();
  if (!id) return null;
  const media = bundledExerciseMedia(id);
  const standard =
    ASSET_VIDEO_URL_BY_ID.get(id) ?? (media.video ? `/exercises/${id}/video/exercise.mp4` : null);
  const female = media.femaleVideo ? `/exercises/${id}/female/video/exercise.mp4` : null;
  return preferredVariant === "FEMALE" ? (female ?? standard) : (standard ?? female);
}

/** Strict per-variant bundled video URL (no fallback to the other variant). */
export function bundledVariantVideoUrl(externalId: string, variant: "STANDARD" | "FEMALE"): string | null {
  const id = externalId.trim().toUpperCase();
  if (!id) return null;
  const media = bundledExerciseMedia(id);
  if (variant === "FEMALE") return media.femaleVideo ? `/exercises/${id}/female/video/exercise.mp4` : null;
  return ASSET_VIDEO_URL_BY_ID.get(id) ?? (media.video ? `/exercises/${id}/video/exercise.mp4` : null);
}
