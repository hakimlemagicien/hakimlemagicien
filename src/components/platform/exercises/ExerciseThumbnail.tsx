import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Dumbbell } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import {
  EXERCISE_MEDIA_BUCKET,
  exerciseMediaQueryKey,
  exerciseVideoPosterPath,
  fetchResolvedExerciseMediaUrl,
  type ExerciseMediaKind,
  type ExerciseMediaStatus,
} from "@/lib/platform/exercise-media";
import { signedMedia } from "@/lib/storage/signed-media";
import { cn } from "@/lib/utils";

type ExerciseThumbnailProps = {
  signedUrl: string | null;
  status: ExerciseMediaStatus;
  mediaPath: string | null;
  kind?: ExerciseMediaKind;
  alt: string;
  className?: string;
};

export function ExerciseThumbnail({
  signedUrl,
  status,
  mediaPath,
  kind = "exercise",
  alt,
  className,
}: ExerciseThumbnailProps) {
  const mediaQuery = useQuery({
    queryKey: ["exercise-media", exerciseMediaQueryKey({ status, path: mediaPath, kind })],
    queryFn: () => fetchResolvedExerciseMediaUrl({ status, path: mediaPath, kind }),
    enabled: !signedUrl,
    staleTime: 50 * 60 * 1000,
    retry: 1,
  });

  // Lists show the still frame stored with the uploaded video instead of downloading the whole clip
  // (Supabase egress + speed, 2026-12-07). Falls back to the video frame if the still fails.
  const posterPath = exerciseVideoPosterPath(mediaPath);
  const [posterBroken, setPosterBroken] = useState(false);
  const posterQuery = useQuery({
    queryKey: ["exercise-poster", posterPath],
    queryFn: () => signedMedia.getOne(EXERCISE_MEDIA_BUCKET, posterPath),
    enabled: Boolean(posterPath),
    staleTime: 24 * 60 * 60 * 1000,
    retry: 1,
  });
  const posterUrl = posterBroken ? null : (posterQuery.data ?? null);

  const url = signedUrl ?? mediaQuery.data ?? null;

  if (posterUrl) {
    return (
      <img
        src={posterUrl}
        alt={alt}
        loading="lazy"
        decoding="async"
        onError={() => setPosterBroken(true)}
        className={cn("h-full w-full object-cover object-center", className)}
      />
    );
  }

  if ((mediaQuery.isLoading && !signedUrl) || (posterPath && posterQuery.isLoading)) {
    return (
      <Skeleton
        className={cn("rounded-none", className)}
        aria-label="جاري تحميل الوسائط"
      />
    );
  }

  if (url) {
    return (
      <video
        src={url}
        muted
        playsInline
        preload="metadata"
        aria-label={alt}
        className={cn("h-full w-full object-cover object-center", className)}
      />
    );
  }

  return (
    <div
      className={cn(
        "flex items-center justify-center bg-muted text-primary",
        className,
      )}
      aria-label={alt}
    >
      <Dumbbell className="h-4 w-4" strokeWidth={2.2} />
    </div>
  );
}
