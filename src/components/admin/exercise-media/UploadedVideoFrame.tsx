import { Dumbbell } from "lucide-react";
import { useEffect, useState } from "react";
import { fetchExerciseMediaUrl } from "@/lib/platform/exercise-media";

/**
 * Exercise pictures in the admin: an uploaded video always wins over the bundled photo, so after the
 * coach replaces a temporary clip with a real recording, every thumbnail shows the new video's first
 * frame (owner report 2026-12-01). Same rule as the client player: a women's template prefers the
 * uploaded female video, a men's template only ever uses the men's (standard) upload.
 */
export function uploadedExerciseVideoPath(
  ex: { external_id: string; video_status?: string | null; female_video?: string | null },
  preferFemale: boolean,
): string | null {
  const id = ex.external_id.toUpperCase();
  if (preferFemale && String(ex.female_video ?? "").toUpperCase() === "READY") return `exercises/${id}/female/exercise.mp4`;
  if (String(ex.video_status ?? "").toLowerCase() === "ready") return `exercises/${id}/exercise.mp4`;
  return null;
}

/** First frame of an uploaded video (signed URL), with the still as fallback while loading/failing. */
export function UploadedVideoFrame({
  path,
  fallback,
  version,
}: {
  path: string;
  fallback: string | null;
  /** Change it after a re-upload to the same path so a fresh signed URL (new video) is fetched. */
  version: string | number;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    setFailed(false);
    void fetchExerciseMediaUrl(path)
      .then((u) => {
        if (!cancelled) setUrl(u);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [path, version]);
  if (url && !failed) {
    return (
      <video
        key={url}
        src={`${url}#t=0.1`}
        muted
        playsInline
        preload="metadata"
        aria-hidden
        onError={() => setFailed(true)}
      />
    );
  }
  return fallback ? <img src={fallback} alt="" loading="lazy" decoding="async" /> : <Dumbbell aria-hidden />;
}

/** Thumbnail for an exercise row: uploaded video frame first, else the bundled still. */
export function ExerciseThumbMedia({
  ex,
  preferFemale,
  still,
  version = 0,
}: {
  ex: { external_id: string; video_status?: string | null; female_video?: string | null };
  preferFemale: boolean;
  still: string | null;
  version?: string | number;
}) {
  const path = uploadedExerciseVideoPath(ex, preferFemale);
  if (path) return <UploadedVideoFrame path={path} fallback={still} version={version} />;
  return still ? <img src={still} alt="" loading="lazy" decoding="async" /> : <Dumbbell aria-hidden />;
}
