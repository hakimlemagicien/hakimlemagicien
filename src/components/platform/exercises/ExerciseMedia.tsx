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
import { bundledVariantVideoUrl } from "@/lib/platform/exercise-real-motion-video";
import { fetchExerciseMediaUrl } from "@/lib/platform/exercise-media";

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
  /** Storage path of a FEMALE video uploaded from the admin (metadata.media_variants.FEMALE.VIDEO READY). */
  femaleStoragePath?: string | null;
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
  femaleStoragePath,
}: ExerciseMediaProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  // Real-video candidates in order, then the Storage placeholder.
  //   FEMALE: uploaded female → uploaded standard → bundled standard → bundled female. The bundled female
  //   clips are temporary 4-second clips made from photos, so a real men's video beats them (owner request
  //   2026-12-01: upload once as «فيديو رجالي» and women's programs use it).
  //   STANDARD: uploaded standard → bundled standard (never the female demonstrator — owner rule
  //   2026-11-30: men's programs show men's videos only; without one the still image is shown)
  const rawStandard = status === "ready" && path ? path : null;
  // A public «/female/» path here is the temporary clip chosen upstream — keep it as the last resort.
  const temporaryFemalePath = rawStandard && rawStandard.includes("/female/") ? rawStandard : null;
  const standardStorage = temporaryFemalePath ? null : rawStandard;
  const id = kind === "exercise" ? (externalId ?? "") : "";
  const female: Array<{ storage?: string | null; url?: string | null }> = [
    { storage: kind === "exercise" ? femaleStoragePath : null },
  ];
  const standard: Array<{ storage?: string | null; url?: string | null }> = [
    { storage: standardStorage },
    { url: id ? bundledVariantVideoUrl(id, "STANDARD") : null },
  ];
  const temporaryFemale: Array<{ storage?: string | null; url?: string | null }> = [
    { url: id ? bundledVariantVideoUrl(id, "FEMALE") : null },
    { url: temporaryFemalePath },
  ];
  const candidates = (
    preferredVariant === "FEMALE" ? [...female, ...standard, ...temporaryFemale] : standard
  ).filter((c) => c.storage || c.url);
  const mediaQuery = useQuery({
    queryKey: [
      "exercise-media",
      exerciseMediaQueryKey({ status, path, kind }),
      id,
      preferredVariant,
      femaleStoragePath ?? "",
    ],
    queryFn: async () => {
      for (const c of candidates) {
        if (c.url) return c.url;
        if (c.storage) {
          try {
            const url = await fetchExerciseMediaUrl(c.storage);
            if (url) return url;
          } catch {
            // try the next candidate
          }
        }
      }
      return fetchResolvedExerciseMediaUrl({ status, path, kind });
    },
    staleTime: 50 * 60 * 1000,
    retry: 1,
  });

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !mediaQuery.data) return;
    // React sets the muted property but not the attribute; iOS needs both to play inline
    // without interrupting the client's music.
    video.muted = true;
    video.defaultMuted = true;
    video.setAttribute("muted", "");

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
      {/* Exercise videos are always silent (2026-12-07): muted + no controls, so they never
          take the phone's audio away from the client's music (Spotify, Apple Music…).
          Tap toggles play/pause. */}
      <video
        ref={videoRef}
        key={mediaQuery.data}
        muted
        autoPlay={autoPlay && !paused}
        loop={loop}
        preload="metadata"
        playsInline
        disableRemotePlayback
        disablePictureInPicture
        controlsList="nodownload noremoteplayback noplaybackrate"
        onVolumeChange={(event) => {
          const video = event.currentTarget;
          if (!video.muted) video.muted = true;
        }}
        onClick={(event) => {
          const video = event.currentTarget;
          if (video.paused) void video.play().catch(() => undefined);
          else video.pause();
        }}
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
