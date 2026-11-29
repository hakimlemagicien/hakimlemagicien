import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { CirclePlay, Dumbbell, LoaderCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  exerciseMediaQueryKey,
  fetchResolvedExerciseMediaUrl,
  type ExerciseMediaKind,
  type ExerciseMediaStatus,
} from "@/lib/platform/exercise-media";
import { bundledExerciseVideoUrl } from "@/lib/platform/exercise-real-motion-video";

type ExerciseMediaProps = {
  status: ExerciseMediaStatus;
  path: string | null;
  kind: ExerciseMediaKind;
  title: string;
  label: string;
  autoPlay?: boolean;
  /** When true, pause playback (e.g. set report / rest overlays). */
  paused?: boolean;
  loop?: boolean;
  aspect?: "video" | "square";
  showCaption?: boolean;
  className?: string;
  /** When set, a real video bundled with the app is played directly (no Storage lookup). */
  externalId?: string | null;
  preferredVariant?: "STANDARD" | "FEMALE";
  /** Still image (exercise stage photo) shown when no video exists yet — better than an empty box. */
  fallbackImageSrc?: string | null;
};

export function ExerciseMedia({
  status,
  path,
  kind,
  title,
  label,
  autoPlay = false,
  paused = false,
  loop = false,
  aspect = "video",
  showCaption = true,
  className,
  externalId,
  preferredVariant = "STANDARD",
  fallbackImageSrc,
}: ExerciseMediaProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  // Storage video marked ready wins; otherwise a bundled real video; otherwise the Storage placeholder.
  const bundledUrl =
    kind === "exercise" && externalId && !(status === "ready" && path)
      ? bundledExerciseVideoUrl(externalId, preferredVariant)
      : null;
  const storageQuery = useQuery({
    queryKey: ["exercise-media", exerciseMediaQueryKey({ status, path, kind })],
    queryFn: () => fetchResolvedExerciseMediaUrl({ status, path, kind }),
    staleTime: 50 * 60 * 1000,
    retry: 1,
    enabled: !bundledUrl,
  });
  const mediaQuery = bundledUrl
    ? { data: bundledUrl, isLoading: false, isError: false }
    : storageQuery;

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !mediaQuery.data) return;

    if (paused) {
      video.pause();
      return;
    }

    if (!autoPlay) return;
    void video.play().catch(() => {
      // Autoplay may be blocked until user interacts — controls remain available.
    });
  }, [autoPlay, paused, mediaQuery.data]);

  const frameClass = aspect === "square" ? "aspect-square" : "aspect-video";

  if (mediaQuery.isLoading) {
    return (
      <div
        className={cn(
          "flex items-center justify-center rounded-2xl border border-border bg-muted",
          frameClass,
          className,
        )}
      >
        <LoaderCircle
          className="h-7 w-7 animate-spin text-primary"
          aria-label="جاري تحميل الفيديو"
        />
      </div>
    );
  }

  if ((!mediaQuery.data || mediaQuery.isError) && fallbackImageSrc) {
    return (
      <div
        className={cn(
          "relative overflow-hidden rounded-2xl border border-border bg-muted",
          frameClass,
          className,
        )}
      >
        <img
          src={fallbackImageSrc}
          alt={title}
          className="absolute inset-0 h-full w-full object-cover"
          decoding="async"
        />
        <span className="absolute bottom-2 start-2 rounded-full bg-black/55 px-2.5 py-1 text-[10px] font-bold text-white">
          صورة توضيحية · الفيديو قريباً
        </span>
      </div>
    );
  }

  if (!mediaQuery.data || mediaQuery.isError) {
    return (
      <div
        className={cn(
          "flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-muted px-6 text-center",
          frameClass,
          className,
        )}
      >
        <span className="grid h-14 w-14 place-items-center rounded-full bg-card text-primary shadow-sm">
          <Dumbbell className="h-6 w-6" />
        </span>
        <p className="mt-3 text-sm font-black text-foreground">{title}</p>
        <p className="mt-1 text-xs text-muted-foreground">
          {status === "review_required"
            ? `${label} قيد المراجعة — سيُعرض بعد الاعتماد.`
            : `سيتم إضافة ${label} قريباً.`}
        </p>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-2xl border border-border bg-muted shadow-sm",
        frameClass,
        className,
      )}
    >
      <video
        ref={videoRef}
        key={mediaQuery.data}
        controls
        autoPlay={autoPlay && !paused}
        loop={loop}
        preload="metadata"
        playsInline
        className="absolute inset-0 h-full w-full bg-muted object-cover"
        aria-label={`${label}: ${title}`}
      >
        <source src={mediaQuery.data} />
        متصفحك لا يدعم تشغيل الفيديو.
      </video>
      {showCaption ? (
        <div className="flex items-center gap-2 bg-card px-3 py-2 text-xs font-bold text-foreground">
          <CirclePlay className="h-4 w-4 text-primary" />
          <span>{label}</span>
        </div>
      ) : null}
    </div>
  );
}
