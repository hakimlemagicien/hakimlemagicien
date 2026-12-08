import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { createPortal } from "react-dom";
import {
  Check,
  ChevronRight,
  Circle,
  Layers,
  LoaderCircle,
  Play,
  RefreshCcw,
  Timer,
  Weight,
} from "lucide-react";
import type { WorkoutPlayerState } from "@/hooks/useWorkoutPlayer";
import { useMembership } from "@/hooks/useMembership";
import { useWorkoutCoachMessage } from "@/hooks/useWorkoutCoachMessage";
import coachAvatar from "@/assets/coach-avatar-320.webp";
import { isTrainingPreviewMode } from "@/lib/platform/entitlements";
import { ExerciseMedia } from "@/components/platform/exercises/ExerciseMedia";
import { ExerciseStageGuide } from "@/components/platform/exercises/ExerciseStageGuide";
import { ExerciseThumbnail } from "@/components/platform/exercises/ExerciseThumbnail";
import { OptimizedImage } from "@/components/ui/optimized-image";
import { getExerciseStageCover, getExerciseStageGuide } from "@/lib/platform/exercise-stage-media";
import { resolvePreferredExerciseStillThumb } from "@/lib/platform/exercise-media-variants";
import { exerciseHasRealMotionVideo } from "@/lib/platform/exercise-real-motion-video";
import { readMediaVariantsMap } from "@/lib/platform/exercise-media-variants/metadata";

/** FEMALE video uploaded from the admin (READY), if any. */
function femaleVideoStoragePath(
  metadata: Record<string, unknown> | null | undefined,
): string | null {
  const video = readMediaVariantsMap(metadata ?? null).FEMALE?.VIDEO;
  return video?.status === "READY" && video.path ? video.path : null;
}
import { formatExerciseVolume } from "@/lib/platform/workout-session";
import { cn } from "@/lib/utils";
import { useWorkoutIdentity } from "@/hooks/useWorkoutIdentity";
import { fetchNextMotivation } from "@/lib/platform/coach-motivation";
import { setWorkoutMode } from "@/lib/platform/workout-runtime/workout-mode";
import { primeWorkoutVoice } from "@/lib/platform/workout-runtime/workout-voice";
import { endEnterWorkout } from "@/lib/platform/workout-runtime/enter-workout";
import { beginSessionWater } from "@/lib/platform/workout-runtime/session-water";
import { formatDurationAr, parseTimedVolume } from "@/lib/platform/workout-runtime/timed-exercise";
import { TimedExerciseTimer, useExerciseTimer } from "./TimedExerciseTimer";
import { WorkoutGoCountdown } from "./WorkoutGoCountdown";
import { WorkoutIntroOverlay } from "./WorkoutIntroOverlay";
import { AnimatedMetricValue, AnimatedRepRange } from "./AnimatedMetricValue";
import { SetLogBottomSheet } from "./SetLogBottomSheet";
import { WorkoutCompleteScreen } from "./WorkoutCompleteScreen";
import { WorkoutExerciseOptions } from "./WorkoutExerciseOptions";
import {
  progressSegments,
  remainingSets,
  type ProgressSegment,
} from "@/lib/platform/workout-runtime/session-tools";

/** «المجموعات» cell: sets still to do (4 → 3 → 2 → 1), «مكتمل» once all are logged. */
function setsLeftCell(total: number, done: number) {
  const left = remainingSets(total, done);
  if (done <= 0) return { label: "المجموعات", value: total, done: false };
  if (left <= 0) return { label: "المجموعات", value: 0, done: true };
  return { label: left === 1 ? "الأخيرة" : "متبقية", value: left, done: false };
}

/** Full reveal window for RX strip count-up + card/icon motion. */
const RX_REVEAL_SECONDS = 5;

function parseRepRange(reps: string): { min: number; max: number } | null {
  const match = reps.match(/(\d+(?:\.\d+)?)\s*[-–—]\s*(\d+(?:\.\d+)?)/);
  if (!match) return null;
  const min = Number(match[1]);
  const max = Number(match[2]);
  if (!Number.isFinite(min) || !Number.isFinite(max)) return null;
  return { min, max };
}

function ExerciseRxStrip({
  sets,
  setsDone = 0,
  reps,
  weightKg,
  hideWeight,
  restSeconds,
  motionKey,
  isTimed,
  showWeight = true,
}: {
  sets: number;
  /** Sets already logged for this exercise: the cell counts down what is left. */
  setsDone?: number;
  reps: string;
  weightKg: number;
  hideWeight: boolean;
  restSeconds: number;
  /** Changes on next set / next exercise to replay 0→value count-up. */
  motionKey: string;
  isTimed?: boolean;
  /** Bodyweight resistance: no weight cell at all (Training V2 phase 3). */
  showWeight?: boolean;
}) {
  const reduceMotion = useReducedMotion();
  const [revealing, setRevealing] = useState(true);
  const repRange = !isTimed ? parseRepRange(reps) : null;
  const timedSeconds = isTimed ? Number.parseInt(reps, 10) : NaN;
  const valueClass =
    "mt-1.5 max-w-full truncate text-[14px] font-black leading-none tracking-tight text-foreground tabular-nums";

  useEffect(() => {
    if (reduceMotion) {
      setRevealing(false);
      return;
    }
    setRevealing(true);
    const id = window.setTimeout(() => setRevealing(false), RX_REVEAL_SECONDS * 1000);
    return () => window.clearTimeout(id);
  }, [motionKey, reduceMotion]);

  const setsCell = setsLeftCell(sets, setsDone);
  const cells = [
    {
      icon: Layers,
      label: setsCell.label,
      node: setsCell.done ? (
        <p className={cn(valueClass, "text-primary")}>مكتمل</p>
      ) : revealing && setsDone === 0 ? (
        <AnimatedMetricValue
          key={`${motionKey}-sets`}
          value={setsCell.value}
          initial={0}
          duration={RX_REVEAL_SECONDS}
          className={valueClass}
        />
      ) : (
        <motion.p
          key={`sets-left-${setsCell.value}`}
          className={valueClass}
          initial={{ opacity: 0, y: -6, scale: 1.2 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        >
          {setsCell.value}
        </motion.p>
      ),
    },
    {
      icon: RefreshCcw,
      label: isTimed ? "المدة" : "التكرارات",
      node: revealing ? (
        repRange ? (
          <AnimatedRepRange
            key={`${motionKey}-reps`}
            min={repRange.min}
            max={repRange.max}
            initialMin={0}
            initialMax={0}
            duration={RX_REVEAL_SECONDS}
            className={valueClass}
          />
        ) : Number.isFinite(timedSeconds) ? (
          <AnimatedMetricValue
            key={`${motionKey}-timed`}
            value={timedSeconds}
            initial={0}
            suffix=" ث"
            duration={RX_REVEAL_SECONDS}
            className={valueClass}
          />
        ) : (
          <p className={valueClass}>{reps}</p>
        )
      ) : repRange ? (
        <p className={valueClass}>
          {repRange.min}–{repRange.max}
        </p>
      ) : Number.isFinite(timedSeconds) ? (
        <p className={valueClass}>{timedSeconds} ث</p>
      ) : (
        <p className={valueClass}>{reps}</p>
      ),
    },
    {
      icon: Weight,
      label: "الوزن",
      node:
        hideWeight || weightKg <= 0 ? (
          <p className={valueClass}>—</p>
        ) : revealing ? (
          <AnimatedMetricValue
            key={`${motionKey}-weight`}
            value={weightKg}
            initial={0}
            decimals={weightKg % 1 === 0 ? 0 : 1}
            suffix=" كغ"
            duration={RX_REVEAL_SECONDS}
            className={valueClass}
          />
        ) : (
          <p className={valueClass}>{weightKg % 1 === 0 ? weightKg : weightKg.toFixed(1)} كغ</p>
        ),
    },
    {
      icon: Timer,
      label: "الراحة",
      node:
        restSeconds <= 0 ? (
          <p className={valueClass}>—</p>
        ) : revealing ? (
          <AnimatedMetricValue
            key={`${motionKey}-rest`}
            value={restSeconds}
            initial={0}
            suffix=" ثانية"
            duration={RX_REVEAL_SECONDS}
            className={valueClass}
          />
        ) : (
          <p className={valueClass}>{restSeconds} ثانية</p>
        ),
    },
  ];
  const visibleCells = showWeight ? cells : cells.filter((cell) => cell.icon !== Weight);

  return (
    <motion.div
      key={motionKey}
      className="rounded-[20px] bg-muted/90 px-2 py-3.5 [perspective:900px]"
      initial={false}
      animate={
        reduceMotion
          ? { boxShadow: "inset 0 0 0 0 rgba(249,115,22,0)" }
          : revealing
            ? {
                boxShadow: [
                  "inset 0 0 0 0 rgba(249,115,22,0)",
                  "inset 0 0 0 1.5px rgba(249,115,22,0.42)",
                  "inset 0 0 0 1.5px rgba(249,115,22,0.28)",
                  "inset 0 0 0 0 rgba(249,115,22,0)",
                ],
              }
            : { boxShadow: "inset 0 0 0 0 rgba(249,115,22,0)" }
      }
      transition={
        revealing && !reduceMotion
          ? { duration: RX_REVEAL_SECONDS, ease: "easeOut", times: [0, 0.22, 0.55, 1] }
          : { duration: 0.3 }
      }
    >
      <div className={cn("grid gap-1.5", showWeight ? "grid-cols-4" : "grid-cols-3")}>
        {visibleCells.map((stat, index) => {
          const Icon = stat.icon;
          return (
            <motion.div
              key={`${motionKey}-${stat.label}`}
              className="flex min-w-0 flex-col items-center text-center [transform-style:preserve-3d]"
              initial={reduceMotion ? false : { opacity: 0, rotateX: -65, y: 10 }}
              animate={{ opacity: 1, rotateX: 0, y: 0 }}
              transition={{
                duration: reduceMotion ? 0.2 : 0.9,
                delay: reduceMotion ? 0 : index * 0.12,
                ease: [0.22, 1, 0.36, 1],
              }}
            >
              <motion.span
                className="grid place-items-center text-primary"
                animate={
                  reduceMotion || !revealing
                    ? { y: 0, scale: 1 }
                    : { y: [0, -2, 0, -1.5, 0], scale: [1, 1.08, 1, 1.05, 1] }
                }
                transition={
                  revealing && !reduceMotion
                    ? {
                        duration: RX_REVEAL_SECONDS,
                        ease: "easeInOut",
                        delay: index * 0.12,
                        times: [0, 0.25, 0.5, 0.75, 1],
                      }
                    : { duration: 0.25 }
                }
              >
                <Icon className="h-5 w-5 shrink-0" strokeWidth={1.85} />
              </motion.span>
              <p className="mt-1.5 text-[11px] font-medium leading-none text-foreground/70">
                {stat.label}
              </p>
              {stat.node}
            </motion.div>
          );
        })}
      </div>
    </motion.div>
  );
}


/** Timed exercises: rounds, duration and rest — no reps or weight (Training V2). */
function TimedRxStrip({
  rounds,
  roundsDone = 0,
  durationLabel,
  restSeconds,
}: {
  rounds: number;
  roundsDone?: number;
  durationLabel: string;
  restSeconds: number;
}) {
  const left = setsLeftCell(rounds, roundsDone);
  const cells = [
    {
      icon: Layers,
      label: left.label === "المجموعات" ? "الجولات" : left.label,
      value: left.done ? "مكتمل" : String(left.value),
    },
    { icon: Timer, label: "المدة", value: durationLabel },
    { icon: RefreshCcw, label: "الراحة", value: restSeconds > 0 ? `${restSeconds} ثانية` : "—" },
  ];
  return (
    <div className="rounded-[20px] bg-muted/90 px-2 py-3.5">
      <div className="grid grid-cols-3 gap-1.5">
        {cells.map((cell) => {
          const Icon = cell.icon;
          return (
            <div key={cell.label} className="flex min-w-0 flex-col items-center text-center">
              <Icon className="h-5 w-5 shrink-0 text-primary" strokeWidth={1.85} />
              <p className="mt-1.5 text-[11px] font-medium leading-none text-foreground/70">
                {cell.label}
              </p>
              <p className="mt-1.5 max-w-full truncate text-[14px] font-black leading-none text-foreground tabular-nums">
                {cell.value}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}

type PlayerExercise = NonNullable<WorkoutPlayerState["currentExercise"]>;

function ExerciseHeader({
  currentExercise,
  kindLabel,
  exerciseIndex,
  totalExercises,
  currentSetNumber,
  sessionProgressPct,
  segments,
  options,
}: {
  currentExercise: PlayerExercise;
  kindLabel: string;
  exerciseIndex: number;
  totalExercises: number;
  currentSetNumber: number;
  sessionProgressPct: number;
  /** One per exercise in session order: done, current (share of sets), skipped, upcoming. */
  segments: ProgressSegment[];
  options: ReactNode;
}) {
  return (
    <header className="space-y-2 px-1 pt-1">
      <div className="flex items-center justify-between gap-2">
        <Link
          to="/app/program/workout"
          data-preview-safe
          aria-label="رجوع"
          className="grid h-9 w-9 place-items-center rounded-2xl border border-border/70 bg-card text-foreground transition-transform duration-[120ms] active:scale-95"
        >
          <ChevronRight className="h-5 w-5" />
        </Link>
        <div className="min-w-0 flex-1 text-center">
          <h1 className="truncate text-[15px] font-black text-foreground">{currentExercise.name}</h1>
          <p className="text-[10px] font-bold text-muted-foreground">
            {kindLabel} · {exerciseIndex + 1} من {totalExercises}{" "}
            · الجولة {currentSetNumber} من {currentExercise.sets}
          </p>
        </div>
        {options}
      </div>
      {/* One piece per exercise, first exercise on the right (RTL); each fills right → left.
          Done = full orange, current = share of its sets, skipped = hatched grey, next = empty. */}
      <div
        dir="rtl"
        className="flex h-1.5 gap-[3px]"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={sessionProgressPct}
        aria-label={`${segments.filter((item) => item.state === "done").length} من ${segments.length} تمارين مكتملة`}
      >
        {segments.map((segment, index) => (
          <div
            key={index}
            className={cn(
              "relative h-full flex-1 overflow-hidden rounded-full bg-muted",
              segment.state === "current" && "ring-1 ring-primary/40",
            )}
          >
            {segment.state === "skipped" ? (
              <div
                aria-hidden
                className="absolute inset-0 rounded-full bg-foreground/25 [background-image:repeating-linear-gradient(135deg,transparent_0_3px,rgba(255,255,255,0.55)_3px_5px)]"
              />
            ) : (
              <motion.div
                className="absolute inset-y-0 right-0 rounded-full bg-primary"
                initial={false}
                animate={{ width: `${Math.round(segment.fill * 100)}%` }}
                transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
              />
            )}
          </div>
        ))}
      </div>
    </header>
  );
}

/**
 * Square 1:1 video frame (Training V2). The frame never changes size or position; only
 * its content cross-fades when the exercise changes, so nothing jumps between exercises.
 */
function ExerciseVideoFrame({
  sessionActive,
  currentExercise,
  heroKey,
  videoAutoPlay,
  videoPaused,
  onStart,
  reveal,
}: {
  sessionActive: boolean;
  currentExercise: PlayerExercise;
  heroKey: string;
  videoAutoPlay: boolean;
  videoPaused: boolean;
  onStart: () => void;
  reveal: boolean;
}) {
  const reduceMotion = useReducedMotion();
  const hasRealVideo = exerciseHasRealMotionVideo({
    externalId: currentExercise.external_id,
    videoStatus: currentExercise.videoStatus,
  });
  const femaleStill = resolvePreferredExerciseStillThumb({
    externalId: currentExercise.external_id,
    preferredVariant: currentExercise.preferredMediaVariant ?? "STANDARD",
    metadata: currentExercise.mediaVariantsMetadata,
  });
  const stageCover = getExerciseStageCover(currentExercise.external_id);
  const stillPoster = hasRealVideo
    ? null
    : femaleStill
      ? { src: femaleStill, alt: currentExercise.name }
      : stageCover;

  return (
    <motion.div
      className="relative aspect-square w-full overflow-hidden rounded-[24px] border border-border/60 bg-muted"
      initial={reveal && !reduceMotion ? { opacity: 0, scale: 0.94 } : false}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
    >
      <AnimatePresence initial={false}>
        <motion.div
          key={`hero-${heroKey}`}
          className="absolute inset-0"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.3 }}
        >
          {sessionActive ? (
            <ExerciseMedia
              status={currentExercise.videoStatus}
              path={currentExercise.videoPath}
              externalId={currentExercise.external_id}
              preferredVariant={currentExercise.preferredMediaVariant ?? "STANDARD"}
              fallbackImageSrc={femaleStill ?? stageCover?.src ?? null}
              femaleStoragePath={femaleVideoStoragePath(currentExercise.mediaVariantsMetadata)}
              kind="exercise"
              title={currentExercise.name}
              label="فيديو التمرين"
              autoPlay={videoAutoPlay && !videoPaused}
              paused={videoPaused}
              loop
              aspect="square"
              showCaption={false}
              className="absolute inset-0 h-full w-full rounded-[24px] border-0 shadow-none"
            />
          ) : (
            <button
              type="button"
              onClick={onStart}
              className="relative flex h-full w-full items-center justify-center"
            >
              {stillPoster ? (
                <OptimizedImage
                  src={stillPoster.src}
                  alt={stillPoster.alt}
                  width={960}
                  height={960}
                  sizes="(max-width: 430px) 100vw, 390px"
                  objectFit="cover"
                  className="absolute inset-0 h-full w-full"
                  fallback={
                    <ExerciseThumbnail
                      signedUrl={currentExercise.thumbnailUrl}
                      status={currentExercise.videoStatus}
                      mediaPath={currentExercise.videoPath}
                      alt={currentExercise.name}
                      className="absolute inset-0 h-full w-full object-cover"
                    />
                  }
                />
              ) : (
                <ExerciseThumbnail
                  signedUrl={currentExercise.thumbnailUrl}
                  status={currentExercise.videoStatus}
                  mediaPath={currentExercise.videoPath}
                  alt={currentExercise.name}
                  className="absolute inset-0 h-full w-full object-cover"
                />
              )}
              <span className="relative grid h-14 w-14 place-items-center rounded-full bg-primary text-primary-foreground transition-transform duration-[120ms] active:scale-95">
                <Play className="h-6 w-6 fill-current" />
              </span>
              <span className="absolute bottom-3 start-3 rounded-lg bg-card/95 px-2 py-1 text-[10px] font-bold text-foreground">
                شاهد الأداء الصحيح
              </span>
            </button>
          )}
        </motion.div>
      </AnimatePresence>
    </motion.div>
  );
}

function ExerciseInstructions({ currentExercise }: { currentExercise: PlayerExercise }) {
  const stageGuide = getExerciseStageGuide(currentExercise.external_id);
  return (
    <>
      {stageGuide ? (
        <div className="mt-3">
          <ExerciseStageGuide
            guide={stageGuide}
            variant="session"
            muscles={{ primary: currentExercise.muscle, secondary: [] }}
          />
        </div>
      ) : null}
      <section className="mt-3 rounded-[24px] border border-border/60 bg-card p-4">
        <p className="text-center text-[10px] font-bold text-primary">طريقة الأداء الصحيح</p>
        <h2 className="mt-1 text-center text-[16px] font-black leading-snug text-foreground">
          {currentExercise.name}
        </h2>
        <p className="mt-2 text-[12px] leading-relaxed text-muted-foreground">
          {currentExercise.coachNotes?.trim() ||
            "حافظ على التحكم في الحركة، لا تتعجل التكرار، وتنفّس بثبات مع كل عدة. شاهد الفيديو أعلاه واستعن بصور الشرح والأخطاء."}
        </p>
      </section>
    </>
  );
}

type ExercisePlayerViewProps = {
  player: WorkoutPlayerState;
  /** Opened from «ابدأ تمرين»: play the dark intro before the first set. */
  autoIntro?: boolean;
  onIntroConsumed?: () => void;
};

export function ExercisePlayerView({ player, autoIntro = false, onIntroConsumed }: ExercisePlayerViewProps) {
  const { entitlements } = useMembership();
  const showFreeConversion = isTrainingPreviewMode(entitlements);
  const navigate = useNavigate();
  const identity = useWorkoutIdentity();
  const {
    meta,
    exercises,
    exerciseIndex,
    currentExercise,
    currentSetNumber,
    progress,
    phase,
    sessionProgressPct,
    videoOpen,
    videoAutoPlay,
    openVideo,
    beginSet,
    heroKey,
    primaryActionLabel,
    handlePrimaryAction,
    jumpToExercise,
    currentSetTargets,
    runtimeMode,
    prescription,
    isTimed,
    isBodyweight,
    v2Targets,
    finishWorkoutEarly,
    editLastSet,
    syncStatus,
    setLogs,
    setSetDraft,
    openSetSheet,
    startAfterGo,
    restUpcoming,
  } = player;

  const coach = useWorkoutCoachMessage(player);
  const sessionActive = videoOpen || player.setInProgress;
  const showBrief = !sessionActive && phase === "exercise" && coach?.moment === "brief";
  const videoPaused = phase === "rest" || phase === "set-sheet" || phase === "go";
  const isBlocked = phase === "rest" || phase === "complete" || phase === "set-sheet" || phase === "go";
  const sessionFresh = setLogs.length === 0 && !player.setInProgress && phase === "exercise";

  const [introOpen, setIntroOpen] = useState(false);
  const [introMessage, setIntroMessage] = useState<string | null>(null);
  const [revealStage, setRevealStage] = useState(false);
  const introRequestedRef = useRef(false);

  // New exercise or set: bring the name and video back into view (no half-scrolled frame).
  useEffect(() => {
    if (typeof window === "undefined") return;
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [heroKey, currentSetNumber]);

  // Water logged from now on counts in this session's summary.
  useEffect(() => {
    if (player.sessionStartedAt) beginSessionWater(player.sessionStartedAt);
  }, [player.sessionStartedAt]);

  // Workout mode: hide the bottom nav while the player is open.
  useEffect(() => {
    setWorkoutMode({ active: true, minimized: false });
    return () => setWorkoutMode({ active: false, minimized: false });
  }, []);

  const openIntro = useCallback(() => {
    if (introRequestedRef.current) return;
    introRequestedRef.current = true;
    primeWorkoutVoice();
    setIntroMessage(null);
    setIntroOpen(true);
    void fetchNextMotivation({
      gender: identity.gender,
      goalId: identity.goalId,
      name: identity.name,
    }).then((result) => setIntroMessage(result.text));
  }, [identity.gender, identity.goalId, identity.name]);

  useEffect(() => {
    if (!autoIntro || !currentExercise || !sessionFresh || !identity.ready) return;
    openIntro();
  }, [autoIntro, currentExercise, identity.ready, openIntro, sessionFresh]);

  // Lift the «ابدأ تمرين» curtain once the intro covers the screen, or right away when
  // the player opens without an intro (session already started, resume).
  const needsIntro = autoIntro && sessionFresh;
  useEffect(() => {
    if (!currentExercise) return undefined;
    if (needsIntro && !introOpen) return undefined;
    const id = window.setTimeout(endEnterWorkout, introOpen ? 400 : 0);
    return () => window.clearTimeout(id);
  }, [currentExercise, introOpen, needsIntro]);

  const startSession = useCallback(() => {
    beginSet();
    openVideo();
  }, [beginSet, openVideo]);

  const finishIntro = useCallback(() => {
    setIntroOpen(false);
    setRevealStage(true);
    onIntroConsumed?.();
    startSession();
  }, [onIntroConsumed, startSession]);

  const cancelIntro = useCallback(() => {
    setIntroOpen(false);
    onIntroConsumed?.();
    void navigate({ to: "/app/program/workout" });
  }, [navigate, onIntroConsumed]);

  const timedTarget = player.timedTargetSeconds;
  const timer = useExerciseTimer(
    timedTarget,
    `${heroKey}-${currentExercise?.id ?? "x"}-${currentSetNumber}`,
    (elapsed) => {
      setSetDraft((draft) => ({ ...draft, durationSeconds: elapsed }));
      openSetSheet();
    },
    currentExercise ? `${currentExercise.assignmentExerciseId ?? currentExercise.id}-${currentSetNumber}` : undefined,
  );

  const finishSet = useCallback(() => {
    if (isTimed && timer.elapsedSeconds > 0) {
      if (timer.status === "running") timer.pause();
      setSetDraft((draft) => ({ ...draft, durationSeconds: timer.elapsedSeconds }));
    }
    handlePrimaryAction();
  }, [handlePrimaryAction, isTimed, setSetDraft, timer]);

  if (!currentExercise) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <LoaderCircle className="h-7 w-7 animate-spin text-primary" />
      </div>
    );
  }

  const volumeLabel = formatExerciseVolume(currentExercise);
  const timedVolume = parseTimedVolume(currentExercise.reps);
  const durationLabel = timedVolume
    ? formatDurationAr(timedVolume.minSeconds, timedVolume.maxSeconds)
    : formatDurationAr(timedTarget);
  const onStartTap = sessionFresh ? openIntro : startSession;

  const goLabel = (() => {
    if (!restUpcoming) return currentExercise.name;
    if (restUpcoming.kind === "exercise") return `التمرين القادم · ${restUpcoming.exercise.name}`;
    return `الجولة ${restUpcoming.setNumber} من ${restUpcoming.totalSets} · ${restUpcoming.exercise.name}`;
  })();

  return (
    <div className="workout-v2">
      <div className="relative pb-40" dir="rtl">
        <ExerciseHeader
          currentExercise={currentExercise}
          kindLabel={player.exerciseKind.label}
          exerciseIndex={exerciseIndex}
          totalExercises={meta.totalExercises}
          currentSetNumber={currentSetNumber}
          sessionProgressPct={sessionProgressPct}
          segments={progressSegments(
            progress,
            exercises.map((exercise) => exercise.sets),
            exerciseIndex,
          )}
          options={<WorkoutExerciseOptions player={player} gender={identity.gender} />}
        />

        <div className="pt-2">
          <ExerciseVideoFrame
            sessionActive={sessionActive}
            currentExercise={currentExercise}
            heroKey={String(heroKey)}
            videoAutoPlay={videoAutoPlay}
            videoPaused={videoPaused}
            onStart={onStartTap}
            reveal={revealStage}
          />
        </div>

        <motion.div
          key={`info-${revealStage ? "reveal" : "plain"}`}
          className="pt-3"
          initial={revealStage ? { opacity: 0, y: 14 } : false}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: revealStage ? 0.18 : 0 }}
        >
          {isTimed ? (
            <TimedRxStrip
              rounds={currentExercise.sets}
              roundsDone={player.currentProgress.completedSets}
              durationLabel={durationLabel}
              restSeconds={v2Targets.restSeconds ?? currentExercise.restSeconds}
            />
          ) : sessionActive ? (
            <ExerciseRxStrip
              motionKey={`${heroKey}-${currentSetNumber}-${currentExercise.id}-live`}
              sets={currentExercise.sets}
              setsDone={player.currentProgress.completedSets}
              reps={`${currentSetTargets.repsMin} - ${currentSetTargets.repsMax}`}
              weightKg={currentSetTargets.weightKg}
              hideWeight={isBodyweight || (runtimeMode === "v2" && !v2Targets.loadKnown)}
              showWeight={player.exerciseKind.requiresLoad}
              restSeconds={v2Targets.restSeconds ?? currentExercise.restSeconds}
            />
          ) : (
            <ExerciseRxStrip
              motionKey={`${heroKey}-${currentExercise.id}-preview`}
              sets={currentExercise.sets}
              setsDone={player.currentProgress.completedSets}
              reps={volumeLabel}
              weightKg={currentExercise.suggestedWeightKg}
              hideWeight={
                runtimeMode === "v2" &&
                (isBodyweight || prescription?.status === "CALIBRATION_REQUIRED")
              }
              showWeight={player.exerciseKind.requiresLoad}
              restSeconds={currentExercise.restSeconds}
            />
          )}

          {sessionActive &&
          prescription?.prescribed_load != null &&
          prescription.assigned?.suggested_weight_kg != null &&
          prescription.prescribed_load !== prescription.assigned.suggested_weight_kg ? (
            <p className="mt-2 text-center text-[11px] font-bold text-primary">
              تم تحديث هدفك للجلسة القادمة
            </p>
          ) : null}

          {isTimed && sessionActive ? (
            <div className="mt-3">
              <TimedExerciseTimer timer={timer} />
            </div>
          ) : null}

          <ExerciseInstructions currentExercise={currentExercise} />

          {!sessionActive ? (
            <section className="mt-4">
              <h2 className="mb-2 text-[10px] font-black text-foreground">تمارين الحصة</h2>
              <div className="overflow-hidden rounded-2xl border border-border/60 bg-card">
                {exercises.map((exercise, index) => {
                  const item = progress[index];
                  const isCurrent = index === exerciseIndex;
                  const isSkipped = Boolean(item?.skipped);
                  const isDone = item?.status === "done" && !isSkipped;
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
                  return (
                    <button
                      key={exercise.id}
                      type="button"
                      onClick={() => jumpToExercise(index)}
                      className={cn(
                        "flex w-full items-center gap-2 border-b border-border/50 px-3 py-2.5 text-right transition-colors duration-150 last:border-b-0 active:bg-muted/30",
                        isCurrent && "bg-primary/5",
                      )}
                    >
                      <span
                        className={cn(
                          "grid h-6 w-6 shrink-0 place-items-center rounded-full text-[10px] font-black",
                          isDone
                            ? "bg-primary text-white"
                            : isCurrent
                              ? "border border-primary text-primary"
                              : "border border-border text-muted-foreground",
                        )}
                      >
                        {index + 1}
                      </span>
                      <div className="aspect-square size-16 shrink-0 overflow-hidden rounded-2xl border border-border/60 bg-card">
                        {stillThumb ? (
                          <OptimizedImage
                            src={stillThumb}
                            alt=""
                            width={112}
                            height={112}
                            sizes="64px"
                            objectFit="cover"
                            className="h-full w-full object-cover object-center"
                            fallback={
                              <ExerciseThumbnail
                                signedUrl={exercise.thumbnailUrl}
                                status={exercise.videoStatus}
                                mediaPath={exercise.videoPath}
                                alt={exercise.name}
                                className="h-full w-full object-cover"
                              />
                            }
                          />
                        ) : (
                          <ExerciseThumbnail
                            signedUrl={exercise.thumbnailUrl}
                            status={exercise.videoStatus}
                            mediaPath={exercise.videoPath}
                            alt={exercise.name}
                            className="h-full w-full object-cover"
                          />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p
                          className={cn(
                            "truncate text-[11px] font-black",
                            isCurrent ? "text-primary" : "text-foreground",
                          )}
                        >
                          {exercise.name}
                        </p>
                        <p className="text-[8px] text-muted-foreground">
                          {item?.completedSets ?? 0}/{exercise.sets} مجموعات
                          {isSkipped ? " · متخطى" : ""}
                        </p>
                      </div>
                      {isDone ? (
                        <Check className="h-4 w-4 shrink-0 text-success" strokeWidth={3} />
                      ) : (
                        <Circle className="h-4 w-4 shrink-0 text-border" strokeWidth={1.6} />
                      )}
                    </button>
                  );
                })}
              </div>
            </section>
          ) : null}
        </motion.div>
      </div>

      {phase === "rest" || phase === "set-sheet" || phase === "complete" || phase === "go" ? null : (
        <div className="pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+12px)] z-40 mx-auto max-w-[var(--platform-frame-w)] px-[var(--platform-gutter)]">
          <div className="space-y-2 rounded-[22px] bg-background/92 p-1.5 backdrop-blur-md">
            <AnimatePresence>
              {showBrief && coach ? (
                <motion.div
                  key="coach-brief"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 6 }}
                  transition={{ duration: 0.3, delay: 0.4 }}
                  className="pointer-events-auto flex items-start gap-2.5 rounded-2xl border border-border/60 bg-card p-2.5"
                >
                  <img
                    src={coachAvatar}
                    alt="الكوتش حكيم"
                    width={36}
                    height={36}
                    className="size-9 shrink-0 rounded-full object-cover"
                  />
                  <p className="min-w-0 flex-1 text-[12px] font-bold leading-relaxed text-foreground">
                    {coach.text}
                    {coach.hint ? (
                      <span className="block text-[11px] font-medium text-muted-foreground">
                        {coach.hint}
                      </span>
                    ) : null}
                  </p>
                </motion.div>
              ) : null}
            </AnimatePresence>
            {syncStatus === "PENDING_SYNC" ? (
              <p className="pointer-events-auto text-center text-[10px] font-bold text-muted-foreground">
                سيتم حفظ النتيجة عند عودة الاتصال
              </p>
            ) : null}
            <button
              type="button"
              disabled={isBlocked}
              onClick={sessionActive ? finishSet : onStartTap}
              className="pointer-events-auto flex h-12 w-full items-center justify-center rounded-2xl bg-primary text-sm font-black text-primary-foreground transition-transform duration-[120ms] active:scale-[0.97] disabled:opacity-50"
            >
              {sessionActive ? primaryActionLabel : "ابدأ الجولة"}
            </button>
            {sessionActive ? (
              <div className="pointer-events-auto grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={editLastSet}
                  className="flex h-10 items-center justify-center rounded-2xl border border-border/60 bg-card text-[11px] font-bold text-foreground"
                >
                  تعديل آخر مجموعة
                </button>
                <button
                  type="button"
                  onClick={finishWorkoutEarly}
                  className="flex h-10 items-center justify-center rounded-2xl border border-border/60 bg-card text-[11px] font-bold text-foreground"
                >
                  إنهاء الحصة
                </button>
              </div>
            ) : null}
          </div>
        </div>
      )}

      {/* Phase 10: warm the next exercise's video (signed URL + metadata) so it opens at once. */}
      {sessionActive && player.nextExercise ? (
        <div aria-hidden className="pointer-events-none fixed -left-[9999px] top-0 h-px w-px overflow-hidden opacity-0">
          <ExerciseMedia
            status={player.nextExercise.videoStatus}
            path={player.nextExercise.videoPath}
            externalId={player.nextExercise.external_id}
            preferredVariant={player.nextExercise.preferredMediaVariant ?? "STANDARD"}
            femaleStoragePath={femaleVideoStoragePath(player.nextExercise.mediaVariantsMetadata)}
            kind="exercise"
            title={player.nextExercise.name}
            label="فيديو التمرين"
            aspect="square"
            showCaption={false}
          />
        </div>
      ) : null}

      {typeof document !== "undefined"
        ? createPortal(
            <div className="workout-v2">
              <SetLogBottomSheet player={player} identity={identity} />
              <WorkoutCompleteScreen player={player} showFreeConversion={showFreeConversion} identity={identity} />
              <WorkoutGoCountdown open={phase === "go"} label={goLabel} onDone={startAfterGo} />
              <AnimatePresence>
                {introOpen ? (
                  <WorkoutIntroOverlay
                    key="intro"
                    message={introMessage}
                    firstExerciseName={currentExercise.name}
                    onDone={finishIntro}
                    onCancel={cancelIntro}
                  />
                ) : null}
              </AnimatePresence>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
