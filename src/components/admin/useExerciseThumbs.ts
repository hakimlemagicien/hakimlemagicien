import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { fetchExerciseThumbnailUrls } from "@/lib/admin/admin-exercise-media";
import { resolvePreferredExerciseStillThumb } from "@/lib/platform/exercise-media-variants/still-thumb";
import type { ExerciseMediaVariant } from "@/lib/platform/exercise-media-variants/types";

export type ExerciseThumb = { src: string | null; videoSrc: string | null };

type Row = {
  id: string;
  external_id: string;
  thumbnail_path: string | null;
  video_path: string | null;
  video_status: string | null;
  metadata: Record<string, unknown> | null;
};

/**
 * Same picture the exercise library shows: bundled still for the client's media variant,
 * else the uploaded thumbnail, else the first frame of the uploaded video.
 */
export function useExerciseThumbs(
  exerciseIds: Array<string | null | undefined>,
  variant: ExerciseMediaVariant | null = "STANDARD",
): Record<string, ExerciseThumb> {
  const [thumbs, setThumbs] = useState<Record<string, ExerciseThumb>>({});
  const requested = useRef(new Set<string>());
  const key = exerciseIds.filter(Boolean).sort().join(",");

  useEffect(() => {
    const ids = [...new Set(exerciseIds.filter((id): id is string => Boolean(id)))].filter(
      (id) => !requested.current.has(`${variant}:${id}`),
    );
    if (!ids.length) return;
    ids.forEach((id) => requested.current.add(`${variant}:${id}`));
    let cancelled = false;
    let done = false;

    void (async () => {
      const { data, error } = await supabase
        .from("exercises")
        .select("id, external_id, thumbnail_path, video_path, video_status, metadata")
        .in("id", ids);
      if (error || !data) {
        if (!cancelled) done = true;
        return;
      }
      const rows = data as unknown as Row[];
      const stills = new Map(
        rows.map((r) => [
          r.id,
          resolvePreferredExerciseStillThumb({
            externalId: r.external_id,
            preferredVariant: variant,
            metadata: r.metadata,
          }),
        ]),
      );
      const toSign = rows.flatMap((r) =>
        stills.get(r.id)
          ? []
          : [r.thumbnail_path, r.video_status === "ready" ? r.video_path : null].filter(
              (p): p is string => Boolean(p),
            ),
      );
      const signed = toSign.length ? await fetchExerciseThumbnailUrls(toSign) : {};
      if (cancelled) return;
      done = true;
      setThumbs((cur) => {
        const next = { ...cur };
        for (const r of rows) {
          const still =
            stills.get(r.id) ?? (r.thumbnail_path ? signed[r.thumbnail_path] : null) ?? null;
          const video =
            !still && r.video_status === "ready" && r.video_path
              ? (signed[r.video_path] ?? null)
              : null;
          next[r.id] = { src: still, videoSrc: video };
        }
        return next;
      });
    })();

    return () => {
      cancelled = true;
      // Let a later render request the ids this run did not finish.
      if (!done) ids.forEach((id) => requested.current.delete(`${variant}:${id}`));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, variant]);

  return thumbs;
}
