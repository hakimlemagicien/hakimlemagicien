import { useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeftRight, LoaderCircle, MoreHorizontal, SkipForward, X } from "lucide-react";
import type { WorkoutPlayerState } from "@/hooks/useWorkoutPlayer";
import { ExerciseThumbnail } from "@/components/platform/exercises/ExerciseThumbnail";
import { fetchSessionSwapOptions } from "@/lib/platform/workout-swap-api";
import { formatExerciseVolume, localizeVolumeUnits } from "@/lib/platform/workout-session";

type Sheet = null | "menu" | "swap" | "skip";

/**
 * «⋯» in the exercise header (2026-12-09): swap or skip the current exercise without
 * leaving the session. One small menu, one thumb's reach, nothing else on screen.
 */
export function WorkoutExerciseOptions({
  player,
  gender,
}: {
  player: WorkoutPlayerState;
  gender: "male" | "female" | null;
}) {
  const [sheet, setSheet] = useState<Sheet>(null);
  const { currentExercise, phase, exercises } = player;
  const disabled = !currentExercise || phase !== "exercise";
  const audience =
    gender === "female" || currentExercise?.preferredMediaVariant === "FEMALE" ? "female" : "male";

  const options = useQuery({
    queryKey: ["workout-swap-options", currentExercise?.external_id, audience, exercises.map((item) => item.external_id).join(",")],
    queryFn: () =>
      fetchSessionSwapOptions({ current: currentExercise!, sessionExercises: exercises, audience }),
    enabled: sheet === "swap" && Boolean(currentExercise),
    staleTime: 10 * 60 * 1000,
  });

  const close = () => setSheet(null);
  const done = player.currentProgress.completedSets;

  return (
    <>
      <button
        type="button"
        aria-label="خيارات التمرين"
        disabled={disabled}
        onClick={() => setSheet("menu")}
        className="grid h-9 w-9 place-items-center rounded-2xl border border-border/70 bg-card text-foreground transition-transform duration-[120ms] active:scale-95 disabled:opacity-40"
      >
        <MoreHorizontal className="h-5 w-5" />
      </button>

      {typeof document !== "undefined"
        ? createPortal(
            <AnimatePresence>
              {sheet ? (
                <motion.div
                  key="options-backdrop"
                  className="workout-v2 fixed inset-0 z-[120] flex items-end justify-center bg-black/45"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onClick={close}
                >
                  <motion.div
                    dir="rtl"
                    className="max-h-[82vh] w-full max-w-[var(--platform-frame-w,430px)] overflow-y-auto rounded-t-[28px] bg-card px-4 pb-[calc(env(safe-area-inset-bottom)+16px)] pt-3"
                    initial={{ y: 40, opacity: 0.6 }}
                    animate={{ y: 0, opacity: 1 }}
                    exit={{ y: 40, opacity: 0 }}
                    transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                    onClick={(event) => event.stopPropagation()}
                  >
                    <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-muted" />
                    {sheet === "menu" ? (
                      <div className="space-y-2">
                        <p className="truncate text-center text-[13px] font-black text-foreground">
                          {currentExercise?.name}
                        </p>
                        <button
                          type="button"
                          onClick={() => setSheet("swap")}
                          className="flex h-14 w-full items-center gap-3 rounded-2xl bg-muted/60 px-4 text-right active:scale-[0.98]"
                        >
                          <ArrowLeftRight className="h-5 w-5 text-primary" />
                          <span className="flex-1">
                            <span className="block text-[13px] font-black text-foreground">استبدال التمرين</span>
                            <span className="block text-[10px] font-medium text-muted-foreground">
                              بديل لنفس العضلة بنفس الجولات والتكرارات
                            </span>
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setSheet("skip")}
                          className="flex h-14 w-full items-center gap-3 rounded-2xl bg-muted/60 px-4 text-right active:scale-[0.98]"
                        >
                          <SkipForward className="h-5 w-5 -scale-x-100 text-foreground/70" />
                          <span className="flex-1">
                            <span className="block text-[13px] font-black text-foreground">تخطي هذا التمرين</span>
                            <span className="block text-[10px] font-medium text-muted-foreground">
                              ينتقل مباشرة إلى التمرين التالي
                            </span>
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={close}
                          className="h-11 w-full rounded-2xl text-[12px] font-bold text-muted-foreground"
                        >
                          إلغاء
                        </button>
                      </div>
                    ) : null}

                    {sheet === "skip" ? (
                      <div className="space-y-3 text-center">
                        <p className="text-[14px] font-black text-foreground">تخطي «{currentExercise?.name}»؟</p>
                        <p className="text-[11px] leading-relaxed text-muted-foreground">
                          {done > 0
                            ? `ستُحفظ ${done === 1 ? "الجولة التي أنجزتها" : `الجولات الـ${done} التي أنجزتها`}، ويُسجَّل الباقي كمتخطى.`
                            : "يُسجَّل التمرين كمتخطى، وليس كمكتمل."}
                        </p>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={close}
                            className="h-12 rounded-2xl border border-border/70 text-[12px] font-bold text-foreground"
                          >
                            رجوع
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              close();
                              player.skipExercise();
                            }}
                            className="h-12 rounded-2xl bg-primary text-[12px] font-black text-primary-foreground active:scale-[0.97]"
                          >
                            تخطي
                          </button>
                        </div>
                      </div>
                    ) : null}

                    {sheet === "swap" ? (
                      <div>
                        <div className="mb-3 flex items-center justify-between">
                          <p className="text-[14px] font-black text-foreground">اختر بديلاً</p>
                          <button
                            type="button"
                            aria-label="إغلاق"
                            onClick={close}
                            className="grid h-8 w-8 place-items-center rounded-full bg-muted text-foreground"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                        {options.isLoading ? (
                          <div className="flex h-40 items-center justify-center">
                            <LoaderCircle className="h-6 w-6 animate-spin text-primary" />
                          </div>
                        ) : options.isError ? (
                          <p className="py-8 text-center text-[12px] font-bold text-muted-foreground">
                            تعذّر تحميل البدائل. تأكد من الاتصال وحاول مجدداً.
                          </p>
                        ) : !options.data?.length ? (
                          <p className="py-8 text-center text-[12px] font-bold text-muted-foreground">
                            لا يوجد بديل مناسب لهذا التمرين حالياً.
                          </p>
                        ) : (
                          <div className="space-y-2">
                            {options.data.map((option) => (
                              <button
                                key={option.external_id}
                                type="button"
                                onClick={() => {
                                  player.swapExercise(option);
                                  close();
                                }}
                                className="flex w-full items-center gap-3 rounded-2xl border border-border/60 bg-background p-2 text-right transition-transform active:scale-[0.98]"
                              >
                                <div className="size-16 shrink-0 overflow-hidden rounded-xl bg-muted">
                                  <ExerciseThumbnail
                                    signedUrl={option.thumbnailUrl}
                                    status={option.videoStatus}
                                    mediaPath={option.videoPath}
                                    alt={option.name}
                                    className="h-full w-full object-cover"
                                  />
                                </div>
                                <div className="min-w-0 flex-1">
                                  <p className="truncate text-[13px] font-black text-foreground">{option.name}</p>
                                  <p className="mt-0.5 text-[10px] font-medium text-muted-foreground">
                                    {option.muscle} · {localizeVolumeUnits(formatExerciseVolume(option))}
                                  </p>
                                </div>
                              </button>
                            ))}
                          </div>
                        )}
                        <p className="mt-3 text-center text-[10px] font-medium text-muted-foreground">
                          الاستبدال لهذه الحصة فقط — برنامجك لا يتغير.
                        </p>
                      </div>
                    ) : null}
                  </motion.div>
                </motion.div>
              ) : null}
            </AnimatePresence>,
            document.body,
          )
        : null}
    </>
  );
}
