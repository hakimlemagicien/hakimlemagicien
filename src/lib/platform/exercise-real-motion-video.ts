/**
 * Real motion videos come only from Storage (owner library, 2026-12-04).
 *
 * The app used to bundle temporary clips (core-100 packs under `src/assets/content/core-100-exercises` and
 * `public/exercises`, plus 4-second female clips made from photos). The owner replaced them with real videos
 * uploaded to the `exercise-media` bucket and asked that nothing temporary remain, so the bundled packs were
 * removed. These helpers keep their signatures for callers but no longer return bundled media.
 */

export function listBundledRealMotionVideoIds(): string[] {
  return [];
}

/** True when the exercise has a real motion video in Storage (`video_status = ready`). */
export function exerciseHasRealMotionVideo(input: {
  externalId: string;
  videoStatus?: string | null;
}): boolean {
  return String(input.videoStatus ?? "").toLowerCase() === "ready";
}

/** Bundled videos were removed — always null; callers fall back to the Storage video. */
export function bundledExerciseVideoUrl(
  _externalId: string,
  _preferredVariant: "STANDARD" | "FEMALE" = "STANDARD",
): string | null {
  return null;
}

/** Bundled videos were removed — always null. */
export function bundledVariantVideoUrl(_externalId: string, _variant: "STANDARD" | "FEMALE"): string | null {
  return null;
}
