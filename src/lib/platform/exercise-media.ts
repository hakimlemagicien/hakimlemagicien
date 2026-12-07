import { signedMedia } from "@/lib/storage/signed-media";

export const EXERCISE_MEDIA_BUCKET = "exercise-media";
export const SIGNED_MEDIA_URL_TTL_SECONDS = 60 * 60;

/** CEO-approved shared placeholder paths (single copy in Storage). */
export const SHARED_EXERCISE_PLACEHOLDER_PATH =
  "exercises/placeholders/default-exercise.mp4";

export const SHARED_INSTRUCTIONS_PLACEHOLDER_PATH =
  "exercises/placeholders/default-instructions.mp4";

export type ExerciseMediaStatus =
  | "placeholder"
  | "ready"
  | "missing"
  | "review_required"
  | "rejected";

export type ExerciseMediaKind = "exercise" | "instructions";

export type ExerciseMediaSource = {
  storagePath: string | null;
  useSharedPlaceholder: boolean;
  showUnavailable: boolean;
};

function sharedPlaceholderPath(kind: ExerciseMediaKind): string {
  return kind === "instructions"
    ? SHARED_INSTRUCTIONS_PLACEHOLDER_PATH
    : SHARED_EXERCISE_PLACEHOLDER_PATH;
}

/**
 * Resolves which Storage object to fetch for playback.
 * Exercise metadata (name, muscles, etc.) is independent — only status + path matter here.
 */
export function resolveExerciseMediaSource(input: {
  status: ExerciseMediaStatus;
  path: string | null | undefined;
  kind: ExerciseMediaKind;
}): ExerciseMediaSource {
  const path = input.path?.trim() || null;

  if (input.status === "ready" && path) {
    return {
      storagePath: path,
      useSharedPlaceholder: false,
      showUnavailable: false,
    };
  }

  // No shared placeholder clip any more (owner library, 2026-12-04): without a real video the UI shows its
  // own "coming soon" card instead of a temporary video.
  return {
    storagePath: null,
    useSharedPlaceholder: false,
    showUnavailable: true,
  };
}

export function buildRealExerciseVideoPath(externalId: string): string {
  return `exercises/${externalId}/exercise.mp4`;
}

export function buildRealInstructionsVideoPath(externalId: string): string {
  return `exercises/${externalId}/instructions.mp4`;
}

export type ThumbnailExtension = "webp" | "jpg" | "png";

export function buildRealThumbnailPath(externalId: string, ext: ThumbnailExtension = "webp"): string {
  return `exercises/${externalId}/thumbnail.${ext}`;
}

export function normalizeStorageObjectPath(path: string): string {
  return path
    .replace(/^\/+/, "")
    .replace(new RegExp(`^${EXERCISE_MEDIA_BUCKET}/`), "");
}

export async function fetchExerciseMediaUrl(path: string | null): Promise<string | null> {
  const value = path?.trim();
  if (!value) return null;
  if (/^https?:\/\//i.test(value)) return value;
  // Public Vite assets (female/standard packs under /public/exercises/...)
  if (value.startsWith("/exercises/")) return value;

  const objectPath = normalizeStorageObjectPath(value);

  // Stable URL (reused for days) so the browser cache serves repeat views — see stable-signed-url.ts.
  const url = await signedMedia.getOne(EXERCISE_MEDIA_BUCKET, objectPath);
  if (!url) throw new Error("exercise_media_sign_failed");
  return url;
}

/**
 * Still picture for an uploaded standard exercise video: the upload flow stores a frame of the same clip as
 * `exercises/<code>/thumbnail.webp`. Lists show it instead of loading the whole video (egress + speed,
 * 2026-12-07). Female clips have no own thumbnail, so they return null and keep the video frame.
 */
export function exerciseVideoPosterPath(videoPath: string | null | undefined): string | null {
  const value = videoPath ? normalizeStorageObjectPath(videoPath.trim()) : "";
  const match = /^exercises\/([^/]+)\/exercise\.mp4$/.exec(value);
  return match ? buildRealThumbnailPath(match[1]) : null;
}

export async function fetchResolvedExerciseMediaUrl(input: {
  status: ExerciseMediaStatus;
  path: string | null | undefined;
  kind: ExerciseMediaKind;
}): Promise<string | null> {
  const source = resolveExerciseMediaSource(input);
  if (!source.storagePath) return null;

  try {
    return await fetchExerciseMediaUrl(source.storagePath);
  } catch {
    if (source.useSharedPlaceholder && input.status === "missing") {
      return null;
    }
    if (!source.useSharedPlaceholder) {
      try {
        return await fetchExerciseMediaUrl(sharedPlaceholderPath(input.kind));
      } catch {
        return null;
      }
    }
    return null;
  }
}

export function exerciseMediaQueryKey(input: {
  status: ExerciseMediaStatus;
  path: string | null | undefined;
  kind: ExerciseMediaKind;
}): string {
  const source = resolveExerciseMediaSource(input);
  return [input.kind, input.status, source.storagePath ?? "none"].join(":");
}

export function resolveExerciseListMediaPath(input: {
  status: ExerciseMediaStatus;
  thumbnailPath: string | null | undefined;
  videoPath: string | null | undefined;
}): { status: ExerciseMediaStatus; path: string | null; kind: ExerciseMediaKind } {
  // Real motion videos use the video itself as the list/session thumbnail —
  // never a temporary still when the exercise video is ready.
  if (input.status === "ready" && input.videoPath?.trim()) {
    return {
      status: "ready",
      path: input.videoPath.trim(),
      kind: "exercise",
    };
  }

  if (input.thumbnailPath?.trim()) {
    return {
      status: "ready",
      path: input.thumbnailPath,
      kind: "exercise",
    };
  }

  const source = resolveExerciseMediaSource({
    status: input.status,
    path: input.videoPath,
    kind: "exercise",
  });

  return {
    status: input.status,
    path: source.storagePath,
    kind: "exercise",
  };
}
