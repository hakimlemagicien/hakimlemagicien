import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Dumbbell, SkipForward } from "lucide-react";
import type { WorkoutPlayerState } from "@/hooks/useWorkoutPlayer";
import { ExerciseThumbnail } from "@/components/platform/exercises/ExerciseThumbnail";
import { OptimizedImage } from "@/components/ui/optimized-image";
import { exerciseHasRealMotionVideo } from "@/lib/platform/exercise-real-motion-video";
import { resolvePreferredExerciseStillThumb } from "@/lib/platform/exercise-media-variants";
import {
  formatExerciseVolume,
  formatSetsCountAr,
  localizeVolumeUnits,
} from "@/lib/platform/workout-session";
import { cn } from "@/lib/utils";

type RowState = "done" | "current" | "todo" | "skipped";

function rowState(player: WorkoutPlayerState, index: number): RowState {
  const item = player.progress[index];
  if (item?.skipped) return "skipped";
  if (item?.status === "done" || (item?.completedSets ?? 0) >= (player.exercises[index]?.sets ?? 1))
    return "done";
  if (index === player.exerciseIndex) return "current";
  return "todo";
}

/**
 * Session exercises as a vertical progress timeline (owner spec 2026-12-09), same look as the
 * day page: orange line on the right grows to the current exercise as the session really moves.
 * Tapping a row previews it in place — the running exercise and the session never change.
 */
export function WorkoutSessionTimeline({ player }: { player: WorkoutPlayerState }) {
  const [preview, setPreview] = useState<number | null>(null);
  const { exercises } = player;
  if (!exercises.length) return null;

  const states = exercises.map((_, index) => rowState(player, index));
  // Line reaches the middle of the current row; full when every exercise is closed.
  const reached = states.findIndex((state) => state === "current");
  const allClosed = states.every((state) => state === "done" || state === "skipped");
  const fillPct = allClosed
    ? 100
    : reached >= 0
      ? ((reached + 0.5) / exercises.length) * 100
      : (states.filter((state) => state !== "todo").length / exercises.length) * 100;
  const doneCount = states.filter((state) => state === "done").length;

  return (
    <section className="mt-4" dir="rtl">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="inline-flex items-center gap-1.5 text-[12px] font-black text-foreground">
          <Dumbbell className="h-4 w-4 text-primary" />
          تمارين الحصة
        </h2>
        <span className="text-[10px] font-bold text-muted-foreground tabular-nums">
          {doneCount} من {exercises.length}
        </span>
      </div>

      <div className="relative overflow-hidden rounded-2xl border border-border/60 bg-card shadow-[0_8px_24px_-14px_rgba(15,23,42,0.14)]">
        <div
          aria-hidden
          className="pointer-events-none absolute top-6 bottom-6 z-0 w-0.5 rounded-full bg-primary/15"
          style={{ insetInlineStart: "25px" }}
        >
          <motion.div
            className="w-full rounded-full bg-primary"
            initial={false}
            animate={{ height: `${fillPct}%` }}
            transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          />
        </div>

        {exercises.map((exercise, index) => {
          const state = states[index]!;
          const isCurrent = state === "current";
          const open = preview === index;
          const preferVideoThumb = exerciseHasRealMotionVideo({
            externalId: exercise.external_id,
            videoStatus: exercise.videoStatus,
          });
          const stillThumb = preferVideoThumb
            ? null
            : resolvePreferredExerciseStillThumb({
                externalId: exercise.external_id,
                preferredVariant: exercise.preferredMediaVariant ?? "STANDARD",
                metadata: exercise.mediaVariantsMetadata,
              });
          const thumb = (
            <ExerciseThumbnail
              signedUrl={exercise.thumbnailUrl}
              status={exercise.videoStatus}
              mediaPath={exercise.videoPath}
              alt={exercise.name}
              className="h-full w-full object-cover"
            />
          );
          return (
            <div
              key={`${exercise.id}-${index}`}
              className={cn(
                "relative border-b border-border/40 last:border-b-0",
                isCurrent && "bg-primary/[0.06]",
              )}
            >
              <button
                type="button"
                onClick={() => setPreview(open ? null : index)}
                aria-expanded={open}
                className="flex w-full items-center gap-2.5 px-3 py-3 text-right active:bg-muted/25"
              >
                <span className="relative z-[1] grid w-7 shrink-0 place-items-center">
                  <span
                    className={cn(
                      "grid h-7 w-7 place-items-center rounded-full text-[11px] font-black transition-colors duration-300",
                      state === "done" && "bg-primary text-white",
                      state === "current" &&
                        "bg-primary text-white shadow-[0_4px_10px_-4px_rgba(249,115,22,0.6)]",
                      state === "todo" && "border-[1.5px] border-primary bg-card text-primary",
                      state === "skipped" && "bg-muted-foreground/35 text-white",
                    )}
                  >
                    {state === "done" ? (
                      <Check className="h-4 w-4" strokeWidth={3} />
                    ) : state === "skipped" ? (
                      <SkipForward className="h-3.5 w-3.5 -scale-x-100" />
                    ) : (
                      index + 1
                    )}
                  </span>
                </span>
                <div
                  className={cn(
                    "relative aspect-square shrink-0 overflow-hidden rounded-md border bg-card",
                    isCurrent ? "size-[72px] border-primary/70" : "size-[60px] border-border/60",
                    state === "skipped" && "opacity-55 grayscale",
                  )}
                >
                  {stillThumb ? (
                    <OptimizedImage
                      src={stillThumb}
                      alt=""
                      width={144}
                      height={144}
                      sizes="72px"
                      objectFit="cover"
                      className="h-full w-full"
                      fallback={thumb}
                    />
                  ) : (
                    thumb
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p
                    className={cn(
                      "truncate font-black text-foreground",
                      isCurrent ? "text-[13px]" : "text-[12px]",
                      state === "skipped" && "text-muted-foreground",
                    )}
                  >
                    {index + 1}. {exercise.name}
                  </p>
                  {exercise.activityRoleLabel ? (
                    <p className="mt-0.5 text-[10px] font-bold text-primary/90">
                      {exercise.activityRoleLabel}
                    </p>
                  ) : null}
                  {isCurrent ? (
                    <p className="mt-0.5 text-[10px] font-black text-primary">التمرين الحالي</p>
                  ) : null}
                  {state === "skipped" ? (
                    <p className="mt-0.5 text-[10px] font-bold text-muted-foreground">متخطى</p>
                  ) : null}
                  <p className="mt-0.5 text-[10px] font-medium text-muted-foreground">
                    {formatSetsCountAr(exercise.sets)} ×{" "}
                    {localizeVolumeUnits(formatExerciseVolume(exercise))}
                    {exercise.restSeconds > 0 ? ` · راحة ${exercise.restSeconds} ث` : ""}
                  </p>
                </div>
              </button>
              <AnimatePresence initial={false}>
                {open ? (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.24 }}
                    className="overflow-hidden"
                  >
                    <div className="flex gap-3 px-3 pb-3 ps-12">
                      <div className="aspect-square w-28 shrink-0 overflow-hidden rounded-xl border border-border/60 bg-muted">
                        {thumb}
                      </div>
                      <div className="min-w-0 flex-1 space-y-1 text-[11px]">
                        <p className="font-black text-foreground">{exercise.muscle}</p>
                        <p className="text-muted-foreground">
                          {formatSetsCountAr(exercise.sets)} ·{" "}
                          {localizeVolumeUnits(formatExerciseVolume(exercise))}
                        </p>
                        {exercise.restSeconds > 0 ? (
                          <p className="font-bold text-primary">راحة {exercise.restLabel}</p>
                        ) : null}
                        <p className="text-[10px] text-muted-foreground">
                          {state === "done"
                            ? "مكتمل"
                            : state === "skipped"
                              ? "متخطى"
                              : state === "current"
                                ? "تعمل عليه الآن"
                                : "معاينة فقط — يأتي دوره بالترتيب"}
                        </p>
                      </div>
                    </div>
                  </motion.div>
                ) : null}
              </AnimatePresence>
            </div>
          );
        })}
      </div>
    </section>
  );
}
