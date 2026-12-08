import { useEffect, useMemo, useState, type Ref } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { beginEnterWorkout, ENTER_WORKOUT_MS } from "@/lib/platform/workout-runtime/enter-workout";
import { useMutationState } from "@tanstack/react-query";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  CalendarDays,
  Check,
  ChevronLeft,
  Clock3,
  Dumbbell,
  Lock,
  Star,
  Target,
  Zap,
} from "lucide-react";
import { PlatformHeaderActions } from "@/components/platform/shared/PlatformHeaderActions";
import { PlatformStack } from "@/components/platform/layout/PlatformLayout";
import { WorkoutStickyStartBar } from "@/components/platform/workout/WorkoutStickyStartBar";
import {
  FreeSessionStructureLock,
} from "@/components/platform/workout/FreeTrainingMembershipPreview";
import { ProgramRevealCard } from "@/components/platform/workout/ProgramRevealCard";
import { WorkoutCalendarOverlay } from "@/components/platform/workout/WorkoutCalendarOverlay";
import {
  ExerciseLockedCard,
  ExerciseUnlockedStatusIcon,
} from "@/components/platform/workout/ExerciseLockedCard";
import { ExerciseThumbnail } from "@/components/platform/exercises/ExerciseThumbnail";
import { OptimizedImage } from "@/components/ui/optimized-image";
import { useUpgradeFlow } from "@/components/platform/upgrade/UpgradeContext";
import { useWorkoutDaySession } from "@/hooks/useTodayWorkout";
import { useMembership } from "@/hooks/useMembership";
import {
  isExerciseUnlockedByEntitlements,
  isTrainingPreviewMode,
} from "@/lib/platform/entitlements";
import { exerciseHasRealMotionVideo } from "@/lib/platform/exercise-real-motion-video";
import { usePlatformActivity } from "@/hooks/usePlatformActivity";
import { useAssignedTrainingRuntime } from "@/hooks/useAssignedTrainingRuntime";
import { useProgramContinuity } from "@/hooks/useProgramContinuity";
import { useFreeTrainingStrategyPreview } from "@/hooks/useFreeTrainingStrategyPreview";
import { PAID_TRAINING_AUTO_ASSIGN_KEY } from "@/hooks/usePaidTrainingAutoAssign";
import {
  runPaidTrainingAutoAssignment,
  type PaidTrainingAutoAssignResult,
} from "@/lib/platform/paid-training-auto-assign";
import { TRAINING_PRODUCT_COPY } from "@/lib/platform/training-product-copy";
import {
  buildWeeklySchedule,
  formatWorkoutDayLabel,
  getWeekdayIdFromDate,
  resolveWeekdayPlan,
  type WeekDayEntry,
  type WeekdayId,
} from "@/lib/platform/weekly-workout-schedule";
import { resolvePreferredExerciseStillThumb } from "@/lib/platform/exercise-media-variants";
import {
  formatExerciseVolume,
  formatSetsCountAr,
  type WorkoutSessionExercise,
} from "@/lib/platform/workout-session";
import {
  loadWorkoutProgress,
  peekStoredWorkoutSession,
  isStoredWorkoutInterrupted,
  getTodayWorkoutSessionKey,
} from "@/lib/platform/workout-progress-storage";
import { workoutFitsGoalCopy } from "@/lib/platform/home-hub";
import { resolveClientPresentationIdentity } from "@/lib/platform/client-presentation-identity";
import { PROFILE_TRAINING_KEY } from "@/hooks/useProfileExperience";
import { fetchMyTrainingProfile } from "@/lib/platform/profile-api";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { cn } from "@/lib/utils";
import { userScopedStorageKey } from "@/lib/platform/storage-owner";
import { readQuizProgress } from "@/lib/quiz-progress-storage";
import { HERO_GOAL_SETTINGS_CHANGED_EVENT } from "@/lib/platform/hero-goal-framing";
import {
  resolveWorkoutGoalHeroPhotos,
  type WorkoutGoalHeroPhoto,
} from "@/lib/platform/workout-goal-hero-images";
import { useHeroGoalSettings } from "@/hooks/useHeroGoalSettings";
import { ClientTrainingStrategySetupCard } from "@/components/platform/workout/ClientTrainingStrategySetupCard";
import { ProgramPreparationHoldCard } from "@/components/platform/workout/ProgramPreparationHoldCard";
import { useProgramPreparationHold } from "@/hooks/useProgramPreparationHold";
import { SessionAnatomyVisual } from "@/components/platform/workout/SessionAnatomyVisual";
import {
  resolveSessionAnatomyArtKey,
  type SessionAnatomyArtKey,
  resolveSessionPresentation,
} from "@/lib/platform/session-muscle-presentation";
import { isClientFixableStrategyReason } from "@/lib/platform/client-training-strategy-setup";
import { FREE_TRAINING_STRATEGY_PREVIEW_KEY } from "@/hooks/useFreeTrainingStrategyPreview";
import { useCustomerJourney } from "@/hooks/useCustomerJourney";
import { useTrainingPreview } from "@/hooks/useTrainingPreview";
import { TrainingDaysQuestion } from "@/components/platform/customer-journey/TrainingDaysQuestion";
import { MissingGoalPrompt } from "@/components/platform/customer-journey/MissingGoalPrompt";
import { previewToWeekdayPlans } from "@/lib/platform/assigned-program-api";
import {
  buildMissingGoalFallbackWorkoutPlans,
  hasClientGoal,
  MISSING_GOAL_FALLBACK_GOAL_ID,
  MISSING_GOAL_FALLBACK_GOAL_LABEL,
} from "@/lib/platform/missing-goal-fallback";

function WorkoutRouteError({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <div className="px-2 py-16 text-center">
      <h1 className="text-xl font-black text-foreground">تعذر فتح الصفحة</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        {error.message || "حدث خطأ أثناء تحميل التمارين. حاول مرة أخرى."}
      </p>
      <button
        type="button"
        onClick={reset}
        className="mt-6 inline-flex h-11 items-center justify-center rounded-full bg-primary px-5 text-sm font-bold text-primary-foreground"
      >
        إعادة المحاولة
      </button>
    </div>
  );
}

export const Route = createFileRoute("/_platform/app/program/workout/")({
  head: () => ({ meta: [{ title: "تمرين اليوم | MAAKFIT" }] }),
  component: WorkoutDayPage,
  errorComponent: WorkoutRouteError,
});

type SessionExerciseStatus = "active" | "done" | "pending";

type SessionExerciseView = WorkoutSessionExercise & {
  status: SessionExerciseStatus;
  completedSets: number;
};

function buildSessionExerciseViews(
  exercises: WorkoutSessionExercise[],
  applyStoredProgress: boolean,
): SessionExerciseView[] {
  const externalIds = exercises.map((item) => item.external_id);
  const stored = applyStoredProgress ? loadWorkoutProgress(exercises.length, externalIds) : null;
  return exercises.map((exercise, index) => {
    const saved = stored?.[index];
    return {
      ...exercise,
      completedSets: saved?.completedSets ?? 0,
      status: saved?.status ?? (index === 0 ? "active" : "pending"),
    };
  });
}

const STICKY_ACTION_CLASS =
  "inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-primary px-5 text-[13px] font-black text-primary-foreground shadow-[0_10px_22px_-10px_rgba(249,115,22,0.6)] transition-transform duration-[120ms] active:scale-[0.96]";

function exerciseCountLabel(n: number) {
  if (n === 1) return "تمرين واحد";
  if (n === 2) return "تمرينان";
  if (n >= 3 && n <= 10) return `${n} تمارين`;
  return `${n} تمريناً`;
}

const SELECTED_DAY_KEY_BASE = "hakim:workout-selected-day:v2";
/** Remember the tapped day only briefly (e.g. coming back from the player) — a fresh visit opens today. */
const SELECTED_DAY_TTL_MS = 30 * 60 * 1000;
const WEEKDAY_IDS: readonly WeekdayId[] = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

function readStoredSelectedDay(fallback: WeekdayId): WeekdayId {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.sessionStorage.getItem(userScopedStorageKey(SELECTED_DAY_KEY_BASE));
    const parsed = raw ? (JSON.parse(raw) as { day?: string; savedAt?: number }) : null;
    if (
      parsed?.day &&
      (WEEKDAY_IDS as readonly string[]).includes(parsed.day) &&
      typeof parsed.savedAt === "number" &&
      Date.now() - parsed.savedAt < SELECTED_DAY_TTL_MS
    ) {
      return parsed.day as WeekdayId;
    }
  } catch {
    // ignore
  }
  return fallback;
}

function writeStoredSelectedDay(dayId: WeekdayId) {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(
      userScopedStorageKey(SELECTED_DAY_KEY_BASE),
      JSON.stringify({ day: dayId, savedAt: Date.now() }),
    );
    window.sessionStorage.removeItem("hakim:workout-selected-day:v1");
  } catch {
    // ignore
  }
}

const WORKOUT_CARD_BLEED = "-mx-[var(--platform-gutter)] w-[calc(100%+2*var(--platform-gutter))]";

/** Visual gap ~11px between sections: stack gap (16px) minus 5px pull step. */
const WORKOUT_SECTION_PULL = {
  hero: "-translate-y-[20px]",
  step1: "-translate-y-[25px]",
} as const;

const workoutType = {
  cardTitle: "text-[10px] font-black leading-none text-foreground",
  cardAction: "text-[8px] font-bold leading-none text-primary",
  cardLabel: "text-[8px] font-bold leading-none text-muted-foreground",
  cardMeta: "text-[8px] leading-none text-muted-foreground",
  cardBody: "text-[8px] leading-snug text-muted-foreground",
  cardValue: "text-[10px] font-black leading-none text-foreground",
  cardNumber: "text-sm font-black leading-none text-foreground",
};

function WorkoutLockedPreviewOverlay({
  active,
  onUnlockClick,
  message = "محتوى مقفل — فعّل برنامجك",
  intensity = "medium",
}: {
  active: boolean;
  onUnlockClick: () => void;
  message?: string;
  intensity?: "light" | "medium" | "strong";
}) {
  if (!active) return null;

  return (
    <button
      type="button"
      onClick={onUnlockClick}
      className={cn(
        "absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 rounded-[inherit] transition active:scale-[0.995]",
        intensity === "strong" && "bg-white/62 backdrop-blur-[2px]",
        intensity === "medium" && "bg-white/48 backdrop-blur-[1px]",
        intensity === "light" && "bg-white/28",
      )}
      aria-label={message}
    >
      <span className="grid h-10 w-10 place-items-center rounded-full bg-primary/12 shadow-[0_8px_20px_-10px_rgba(249,115,22,0.45)] ring-1 ring-primary/30">
        <Lock className="h-4 w-4 text-primary" strokeWidth={2.3} />
      </span>
      <span className="rounded-full border border-border/60 bg-card/95 px-3 py-1 text-[9px] font-black text-foreground shadow-sm">
        {message}
      </span>
    </button>
  );
}

function WeekDayButton({
  entry,
  isSelected,
  onSelect,
}: {
  entry: WeekDayEntry;
  isSelected: boolean;
  onSelect: () => void;
}) {
  const kindLabel = entry.isRestDay ? "راحة" : "تمرين";

  return (
    <button
      type="button"
      data-preview-safe
      aria-pressed={isSelected}
      aria-label={`${entry.dayName} ${entry.dateLabel}`}
      onClick={onSelect}
      className="relative z-[1] flex w-full flex-col items-center gap-1.5 pt-0.5 transition active:scale-[0.98]"
    >
      <p className="h-[10px] w-full truncate text-center text-[9px] font-bold leading-none text-muted-foreground">
        {entry.shortName}
      </p>
      <span className="relative z-[1] grid h-9 w-9 place-items-center">
        <span
          className={cn(
            "grid place-items-center rounded-full font-black leading-none",
            isSelected
              ? "h-9 w-9 bg-primary text-[13px] text-white shadow-[0_4px_10px_-4px_rgba(249,115,22,0.7)]"
              : "h-8 w-8 border-[1.5px] border-primary bg-card text-[12px] text-foreground",
          )}
        >
          {entry.dateLabel}
        </span>
      </span>
      <p
        className={cn(
          "text-[8px] font-bold leading-none",
          isSelected ? "text-primary" : "text-foreground",
        )}
      >
        {kindLabel}
      </p>
      <span className="grid h-1.5 place-items-center">
        {isSelected ? (
          <span
            aria-hidden
            className="h-0 w-0 border-x-[4px] border-b-[5px] border-x-transparent border-b-primary"
          />
        ) : null}
      </span>
    </button>
  );
}

function TodayWorkoutStatCell({
  icon: Icon,
  value,
  label,
  iconClassName,
  valueClassName = "text-foreground",
  labelClassName = "text-muted-foreground",
}: {
  icon: typeof Clock3;
  value: string;
  label: string;
  iconClassName: string;
  valueClassName?: string;
  labelClassName?: string;
}) {
  return (
    <div className="flex min-w-0 flex-col items-center justify-center px-0 py-1 text-center">
      <Icon className={cn("h-3.5 w-3.5", iconClassName)} strokeWidth={2.1} />
      <p className={cn("mt-1 text-[12px] font-black leading-none", valueClassName)}>{value}</p>
      <p className={cn("mt-1 text-[8px] font-medium leading-none", labelClassName)}>{label}</p>
    </div>
  );
}

const GOAL_STACK_SLOTS = [
  { x: 0, y: 0, rotate: 0, scale: 1 },
  { x: 10, y: 8, rotate: 6.5, scale: 0.95 },
  { x: 18, y: 15, rotate: 12, scale: 0.9 },
] as const;

function GoalHeroPhotoStack({
  active,
  photos,
}: {
  active: number;
  photos: WorkoutGoalHeroPhoto[];
}) {
  const reduceMotion = useReducedMotion();
  const stack = photos.length >= 3 ? photos.slice(0, 3) : photos;
  if (stack.length === 0) {
    return <div className="workout-goal-stack animate-pulse rounded-[28px] bg-muted" aria-hidden />;
  }

  return (
    <div className="workout-goal-stack">
      {stack.map((photo, index) => {
        const slot = (index - active + stack.length) % stack.length;
        const pos = GOAL_STACK_SLOTS[slot]!;
        const isFront = slot === 0;

        return (
          <motion.div
            key={`${photo.src}-${index}`}
            className="workout-goal-stack__card"
            aria-hidden={!isFront}
            initial={false}
            animate={{
              x: pos.x,
              y: pos.y,
              rotate: pos.rotate,
              scale: pos.scale,
              zIndex: 3 - slot,
            }}
            transition={
              reduceMotion
                ? { duration: 0 }
                : { type: "spring", stiffness: 340, damping: 32, mass: 0.72 }
            }
            style={{ zIndex: 3 - slot }}
          >
            <img
              src={photo.src}
              alt={isFront ? photo.alt : ""}
              width={240}
              height={320}
              decoding="async"
              fetchPriority={isFront ? "high" : "low"}
            />
          </motion.div>
        );
      })}
    </div>
  );
}

/** Climbing ladder: one rung per program week, rising toward the goal photo (RTL: week 1 on the right). */
function GoalClimbLadder({
  current,
  total,
  fallbackProgress,
}: {
  current: number | null;
  total: number | null;
  /** Used when the client has no program weeks yet (free preview / not assigned). */
  fallbackProgress: number;
}) {
  const reduceMotion = useReducedMotion();
  const hasWeeks = Boolean(current && total && total > 1);
  const rungs = hasWeeks ? Math.min(total!, 12) : 8;
  const position = hasWeeks
    ? Math.min(Math.max(current!, 1), rungs)
    : Math.max(1, Math.round((Math.min(Math.max(fallbackProgress, 0), 100) / 100) * rungs));
  const [picked, setPicked] = useState<number | null>(null);

  useEffect(() => {
    if (picked == null) return;
    const id = window.setTimeout(() => setPicked(null), 2600);
    return () => window.clearTimeout(id);
  }, [picked]);

  const label = (() => {
    if (!hasWeeks) return picked ? `الدرجة ${picked} من ${rungs}` : `${fallbackProgress}% من الطريق`;
    const n = picked ?? position;
    if (n < position) return `الأسبوع ${n} ✓ تجاوزته`;
    if (n === position) return `الأسبوع ${n} من ${rungs}`;
    const gap = n - position;
    return `الأسبوع ${n} · بعد ${gap === 1 ? "أسبوع" : gap === 2 ? "أسبوعين" : `${gap} أسابيع`}`;
  })();

  return (
    <div className="workout-goal-hero__progress" dir="rtl">
      <div className="flex items-baseline justify-between gap-2">
        <p className="workout-goal-hero__progress-label shrink-0">سلّم هدفك</p>
        <AnimatePresence mode="wait" initial={false}>
          <motion.p
            key={label}
            initial={{ opacity: 0, y: 3 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="truncate text-[10px] font-bold text-white/85"
          >
            {label}
          </motion.p>
        </AnimatePresence>
      </div>
      <div className="mt-1 flex items-end gap-[3px]" style={{ height: 28 }} role="list">
        {Array.from({ length: rungs }, (_, index) => {
          const n = index + 1;
          const height = 6 + (index / Math.max(rungs - 1, 1)) * 16;
          const climbed = n < position;
          const isCurrent = n === position;
          return (
            <button
              key={n}
              type="button"
              role="listitem"
              aria-label={`الأسبوع ${n}`}
              onClick={() => setPicked(n)}
              className="relative flex-1"
              style={{ height: 28 }}
            >
              <motion.span
                className={cn(
                  "absolute inset-x-0 bottom-0 rounded-[3px]",
                  climbed && "bg-gradient-to-t from-orange-600 to-orange-300",
                  isCurrent && "bg-white",
                  !climbed && !isCurrent && "bg-white/20",
                  picked === n && "ring-2 ring-orange-300",
                )}
                initial={reduceMotion ? false : { height: 0 }}
                animate={{ height }}
                transition={{ delay: reduceMotion ? 0 : index * 0.06, type: "spring", stiffness: 180, damping: 18 }}
              />
              {isCurrent ? (
                <motion.span
                  aria-hidden
                  className="absolute left-1/2 h-2.5 w-2.5 -translate-x-1/2 rounded-full bg-orange-400"
                  style={{ bottom: height + 3, boxShadow: "0 0 10px rgba(249,115,22,.95)" }}
                  animate={reduceMotion ? undefined : { y: [0, -3, 0] }}
                  transition={{ duration: 1.2, repeat: Infinity, ease: "easeInOut" }}
                />
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function WorkoutGoalHero({
  overallProgress,
  goalLabel,
  photos,
  temporary = false,
  programWeek,
}: {
  overallProgress: number;
  goalLabel: string;
  photos: WorkoutGoalHeroPhoto[];
  temporary?: boolean;
  programWeek: { current: number | null; total: number | null };
}) {
  // One pinned goal photo — no rotation.
  const pinned = photos.slice(0, 1);

  return (
    <section
      className={cn("workout-goal-hero", WORKOUT_SECTION_PULL.hero)}
      style={{ height: "196px" }}
    >
      <div aria-hidden className="workout-goal-hero__fog">
        {pinned.map((photo) => (
          <img key={photo.src} src={photo.src} alt="" className="is-active" />
        ))}
      </div>
      <div aria-hidden className="workout-goal-hero__veil" />
      <div className="workout-goal-hero__body">
        <div className="workout-goal-hero__media">
          <GoalHeroPhotoStack active={0} photos={pinned} />
        </div>

        <div className="workout-goal-hero__copy" dir="rtl">
          <div className="text-right">
            <p className="workout-goal-hero__eyebrow">
              <Target className="h-3.5 w-3.5" strokeWidth={2.4} />
              {temporary ? "خطة البداية" : "هدفك"}
            </p>
            <h2 className="workout-goal-hero__title">{goalLabel}</h2>
            <p className="workout-goal-hero__desc">
              {temporary
                ? "برنامج 4 أيام في الجيم متاح الآن، وسنخصصه فور تحديد هدفك."
                : "برنامجك مصمم خصيصاً لك بناءً على بياناتك وسيتم تحديثه كل أسبوع."}
            </p>
          </div>

          <GoalClimbLadder
            current={programWeek.current}
            total={programWeek.total}
            fallbackProgress={overallProgress}
          />
        </div>
      </div>
    </section>
  );
}

/** «ابدأ تمرين» (Training V2): shrink the page, then open the player with its intro. */
function useEnterWorkout() {
  const navigate = useNavigate();
  return (search: { exerciseId?: string; index?: number; day: WeekdayId }) => {
    beginEnterWorkout();
    window.setTimeout(() => {
      void navigate({
        to: "/app/program/workout/exercise",
        search: { ...search, start: true },
      });
    }, ENTER_WORKOUT_MS);
  };
}

function TodayWorkoutBriefCard({
  dateLabel,
  muscleTitle,
  isRestDay,
  anatomyArtKey,
  anatomyGender,
  stats,
  dayId,
  startExerciseId,
  startIndex = 0,
  lockedPreview = false,
  lockedPreviewIntensity = "medium",
  onLockedClick,
  ctaLabel,
  notice,
  why,
  ctaAnchorRef,
  isToday = true,
}: {
  dateLabel: string;
  muscleTitle: string;
  isRestDay: boolean;
  /** Built-in illustration key, or `img:<path>` for an image the coach uploaded. */
  anatomyArtKey: SessionAnatomyArtKey | string;
  anatomyGender?: "male" | "female" | null;
  stats?: { exercises: number; minutes: number; points: number };
  dayId: WeekdayId;
  startExerciseId?: string;
  startIndex?: number;
  lockedPreview?: boolean;
  lockedPreviewIntensity?: "light" | "medium" | "strong";
  onLockedClick?: () => void;
  ctaLabel?: string;
  notice?: string;
  why?: string;
  ctaAnchorRef?: Ref<HTMLDivElement>;
  /** «تمرين اليوم» only for today; other days read «حصة • السبت 28». */
  isToday?: boolean;
}) {
  const fullyLocked = Boolean(lockedPreview);
  const enterWorkout = useEnterWorkout();
  const startClassName =
    "workout-start-cta relative flex h-12 w-full items-center justify-center gap-2 overflow-hidden rounded-2xl bg-primary text-sm font-black text-primary-foreground transition-transform duration-[120ms] active:scale-[0.97]";

  const startLabel = (
    <>
      <span
        aria-hidden
        className="workout-start-cta__streak pointer-events-none absolute inset-y-[-30%] left-0 w-[38%] bg-gradient-to-r from-transparent via-yellow-200/90 to-transparent"
      />
      {fullyLocked ? (
        <Lock className="relative h-4 w-4" strokeWidth={2.4} />
      ) : (
        <Zap className="workout-start-cta__zap relative h-4 w-4 fill-current" strokeWidth={2.4} />
      )}
      <span className="relative">
        {fullyLocked ? TRAINING_PRODUCT_COPY.upgradeCta : (ctaLabel ?? "ابدأ تمرين")}
      </span>
    </>
  );

  return (
    <div className="space-y-2.5">
      <article
        className={cn(
          "relative overflow-hidden rounded-3xl border border-border/60 bg-card shadow-[0_8px_24px_-14px_rgba(15,23,42,0.18)]",
          lockedPreview && lockedPreviewIntensity !== "light" && "opacity-95",
        )}
      >
        <div className="flex min-h-[148px] items-stretch" dir="rtl">
          <div className="relative w-[46%] min-w-[150px] shrink-0 self-stretch overflow-hidden bg-card">
            <SessionAnatomyVisual
              artKey={anatomyArtKey}
              gender={anatomyGender}
              isRestDay={isRestDay}
            />
            <span
              aria-hidden
              className="pointer-events-none absolute inset-y-0 end-0 w-[22%] bg-gradient-to-r from-card to-transparent"
            />
          </div>

          <div className="flex min-w-0 flex-1 flex-col items-center justify-between px-4 py-[27px] text-center">
            <p className="text-[11px] font-medium leading-none text-muted-foreground">
              {isRestDay ? "يوم راحة" : isToday ? "تمرين اليوم" : "حصة"} • {dateLabel}
            </p>

            <div className="flex flex-col items-center justify-center gap-2 py-2">
              <h3 className="text-[19px] font-black leading-[1.15] tracking-tight text-foreground">
                {muscleTitle}
              </h3>
              <span
                className={cn(
                  "inline-flex rounded-full px-2.5 py-1 text-[9px] font-bold leading-none",
                  isRestDay ? "bg-muted text-muted-foreground" : "bg-[#E8F5E9] text-[#2E7D32]",
                )}
              >
                {isRestDay ? "استشفاء ومرونة" : "المجموعة العضلية المستهدفة"}
              </span>
            </div>

            {!isRestDay && stats ? (
              <div
                className="grid w-full grid-cols-3 divide-x divide-border/55 border-t border-border/50 pt-2.5"
                dir="rtl"
              >
                <TodayWorkoutStatCell
                  icon={Dumbbell}
                  value={String(stats.exercises)}
                  label="تمارين"
                  iconClassName="text-primary"
                />
                <TodayWorkoutStatCell
                  icon={Clock3}
                  value={String(stats.minutes)}
                  label="دقيقة"
                  iconClassName="text-success"
                />
                <TodayWorkoutStatCell
                  icon={Star}
                  value={String(stats.points)}
                  label="نقطة"
                  iconClassName="fill-amber-400 text-amber-500"
                />
              </div>
            ) : (
              <p className="border-t border-border/50 pt-2.5 text-[10px] leading-snug text-muted-foreground">
                مشي خفيف أو تمدد كافٍ — عد غداً للتمرين.
              </p>
            )}
          </div>
        </div>

        {lockedPreview && onLockedClick ? (
          <WorkoutLockedPreviewOverlay
            active
            intensity={lockedPreviewIntensity}
            message={
              lockedPreviewIntensity === "light"
                ? TRAINING_PRODUCT_COPY.lockedOverlayLight
                : TRAINING_PRODUCT_COPY.lockedOverlayStrong
            }
            onUnlockClick={onLockedClick}
          />
        ) : null}
      </article>

      {isRestDay ? null : (
        <div ref={ctaAnchorRef}>
          {fullyLocked ? (
            <button type="button" onClick={onLockedClick} className={startClassName}>
              {startLabel}
            </button>
          ) : (
            <Link
              to="/app/program/workout/exercise"
              search={{ exerciseId: startExerciseId, index: startIndex, day: dayId }}
              className={startClassName}
              onClick={(event) => {
                event.preventDefault();
                enterWorkout({ exerciseId: startExerciseId, index: startIndex, day: dayId });
              }}
            >
              {startLabel}
            </Link>
          )}
        </div>
      )}
      {why && !isRestDay ? (
        <p className="rounded-2xl border border-border/50 bg-muted/30 px-3 py-2 text-center text-[11px] font-medium leading-relaxed text-muted-foreground">
          {why}
        </p>
      ) : null}
      {notice ? (
        <p className="text-center text-[11px] font-medium leading-relaxed text-muted-foreground">
          {notice}
        </p>
      ) : null}
    </div>
  );
}

function SessionExercisePathRow({
  index,
  exercise,
  orderIndex,
  dayId,
  freePreview,
  freeDayFullyLocked,
  entitlements,
  isLast,
  onLockedClick,
}: {
  index: number;
  exercise: SessionExerciseView;
  orderIndex: number;
  dayId: WeekdayId;
  freePreview: boolean;
  freeDayFullyLocked: boolean;
  entitlements: ReturnType<typeof useMembership>["entitlements"];
  isLast: boolean;
  onLockedClick: () => void;
}) {
  const volume = formatExerciseVolume(exercise);
  const isUnlocked =
    !freePreview ||
    (!freeDayFullyLocked &&
      isExerciseUnlockedByEntitlements(entitlements, orderIndex, { isToday: true }));
  const isDone = exercise.status === "done";
  const isActive = exercise.status === "active";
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

  const thumbClass = cn(
    "h-full w-full object-cover object-center",
    !isUnlocked && "opacity-45 saturate-50",
  );

  const thumbnail = stillThumb ? (
    <OptimizedImage
      src={stillThumb}
      alt=""
      width={176}
      height={176}
      sizes="88px"
      objectFit="cover"
      className={cn("h-full w-full", !isUnlocked && "opacity-45 saturate-50")}
      fallback={
        <ExerciseThumbnail
          signedUrl={exercise.thumbnailUrl}
          status={exercise.videoStatus}
          mediaPath={exercise.videoPath}
          alt={exercise.name}
          className={thumbClass}
        />
      }
    />
  ) : (
    <ExerciseThumbnail
      signedUrl={exercise.thumbnailUrl}
      status={exercise.videoStatus}
      mediaPath={exercise.videoPath}
      alt={exercise.name}
      className={thumbClass}
    />
  );

  if (!isUnlocked) {
    return (
      <ExerciseLockedCard
        index={index}
        isLast={isLast}
        isActive={isActive}
        onUnlock={onLockedClick}
      />
    );
  }

  const body = (
    <>
      <span className="relative z-[1] grid w-7 shrink-0 place-items-center">
        <span
          className={cn(
            "grid h-7 w-7 place-items-center rounded-full text-[11px] font-black",
            isDone || isActive
              ? "bg-primary text-white shadow-[0_4px_10px_-4px_rgba(249,115,22,0.55)]"
              : "border-[1.5px] border-primary bg-card text-primary",
          )}
        >
          {index}
        </span>
      </span>

      <div
        className={cn(
          "relative aspect-square shrink-0 overflow-hidden rounded-md border bg-card",
          isActive
            ? "workout-exercise-thumb--current size-[88px] border-primary/70"
            : "size-[74px] border-border/60",
        )}
      >
        {thumbnail}
      </div>

      <div className="min-w-0 flex-1 text-right">
        <p
          className={cn(
            "font-black leading-snug text-foreground",
            isActive ? "text-[13px]" : "text-[12px]",
          )}
        >
          {index}. {exercise.name}
        </p>
        {exercise.activityRoleLabel ? (
          <p className="mt-0.5 text-[10px] font-bold text-primary/90">
            {exercise.activityRoleLabel}
          </p>
        ) : null}
        {isActive ? (
          <p className="mt-0.5 text-[10px] font-black text-primary">التمرين الحالي</p>
        ) : null}
        <p className="mt-0.5 text-[10px] font-medium leading-snug text-muted-foreground">
          {formatSetsCountAr(exercise.sets)} × {volume}
        </p>
        {exercise.restSeconds > 0 ? (
          <p className="mt-0.5 text-[10px] font-bold leading-snug text-primary">
            راحة {exercise.restLabel}
          </p>
        ) : null}
      </div>

      <ExerciseUnlockedStatusIcon isDone={isDone} />
    </>
  );

  const rowClass = cn(
    "workout-exercise-row flex w-full items-center gap-2.5 px-3 py-3 text-right transition active:bg-muted/25",
    !isLast && "border-b border-border/40",
    isActive && "workout-exercise-row--current relative z-[1] py-3.5",
  );

  return (
    <Link
      to="/app/program/workout/exercise"
      search={{ exerciseId: exercise.id, index: orderIndex, day: dayId }}
      className={rowClass}
      dir="rtl"
    >
      {body}
    </Link>
  );
}

function SessionExercisesSection({
  exercises,
  dayId,
  freePreview,
  freeDayFullyLocked,
  entitlements,
  onLockedClick,
}: {
  exercises: SessionExerciseView[];
  dayId: WeekdayId;
  freePreview: boolean;
  freeDayFullyLocked: boolean;
  entitlements: ReturnType<typeof useMembership>["entitlements"];
  onLockedClick: () => void;
}) {
  if (exercises.length === 0) {
    return (
      <div className="space-y-2.5 border-t border-border/45 pt-3.5">
        <h2 className={cn("inline-flex items-center gap-1.5", workoutType.cardTitle)}>
          <Dumbbell className="h-3.5 w-3.5 text-primary" />
          تمارين الحصة
        </h2>
        <p className="text-[10px] font-medium text-muted-foreground">
          لا توجد تمارين متاحة في حصة اليوم حالياً.
        </p>
      </div>
    );
  }

  const activeIndex = exercises.findIndex((item) => item.status !== "done");
  const allDone = activeIndex === -1;
  const currentStep = allDone ? exercises.length : Math.max(activeIndex + 1, 1);
  const progressPct = allDone ? 100 : ((currentStep - 0.5) / exercises.length) * 100;

  return (
    <div className="space-y-2.5 border-t border-border/45 pt-3.5">
      <div className="flex items-center justify-between gap-3">
        <h2 className={cn("inline-flex items-center gap-1.5", workoutType.cardTitle)}>
          <Dumbbell className="h-3.5 w-3.5 text-primary" />
          تمارين الحصة
        </h2>
        {freePreview ? (
          <button
            type="button"
            onClick={onLockedClick}
            className={cn("inline-flex items-center gap-0.5", workoutType.cardAction)}
          >
            <Lock className="h-3 w-3" />
            فتح الكل
          </button>
        ) : null}
      </div>

      <div className="relative overflow-hidden rounded-2xl border border-border/60 bg-card shadow-[0_8px_24px_-14px_rgba(15,23,42,0.14)]">
        <div
          aria-hidden
          className="pointer-events-none absolute top-5 bottom-5 z-0 w-0.5 rounded-full bg-primary/20"
          style={{ insetInlineStart: "25px" }}
        >
          <div
            className="w-full rounded-full bg-primary transition-[height] duration-500 ease-out"
            style={{ height: `${progressPct}%` }}
          />
        </div>

        {exercises.map((exercise, exerciseIndex) => (
          <SessionExercisePathRow
            key={exercise.id}
            index={exerciseIndex + 1}
            exercise={exercise}
            orderIndex={exerciseIndex}
            dayId={dayId}
            freePreview={freePreview}
            freeDayFullyLocked={freeDayFullyLocked}
            entitlements={entitlements}
            isLast={exerciseIndex === exercises.length - 1}
            onLockedClick={onLockedClick}
          />
        ))}

        {freePreview ? (
          <WorkoutLockedPreviewOverlay
            active={freeDayFullyLocked}
            intensity="strong"
            message="معاينة مقفلة — اشترك لفتح برنامجك"
            onUnlockClick={onLockedClick}
          />
        ) : null}
      </div>

      {freePreview ? (
        <p className="text-[9px] font-medium leading-snug text-muted-foreground">
          {freeDayFullyLocked
            ? TRAINING_PRODUCT_COPY.freePreviewOtherDay
            : TRAINING_PRODUCT_COPY.freePreviewFooter(exercises.length)}
        </p>
      ) : null}
    </div>
  );
}

function WorkoutDayPage() {
  const enterWorkout = useEnterWorkout();
  const queryClient = useQueryClient();
  const membership = useMembership();
  const { features, entitlements, tier } = membership;
  const { openUpgradeWithContext } = useUpgradeFlow();
  const { userId, snapshot } = usePlatformActivity();
  const hasWorkoutProgram = Boolean(features?.workout_program);
  const freePreview = isTrainingPreviewMode(entitlements);
  const journey = useCustomerJourney();
  const assignedPreviewQuery = useTrainingPreview(
    freePreview && journey.data?.phase === "ready" && !journey.data.grandfathered,
  );
  const freeAssignedPreviewPlans = useMemo(
    () => (assignedPreviewQuery.data ? previewToWeekdayPlans(assignedPreviewQuery.data) : null),
    [assignedPreviewQuery.data],
  );
  const showAssignedFreePreview = Boolean(freeAssignedPreviewPlans);
  const todayId = getWeekdayIdFromDate();
  const [selectedDayId, setSelectedDayId] = useState<WeekdayId>(() =>
    readStoredSelectedDay(todayId),
  );
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [startAnchor, setStartAnchor] = useState<HTMLDivElement | null>(null);
  const [goalHeroVersion, setGoalHeroVersion] = useState(0);
  const goalSettingsQuery = useHeroGoalSettings();
  const isSelectedToday = selectedDayId === todayId;
  const openTrainingUpgrade = () =>
    openUpgradeWithContext("TRAINING", TRAINING_PRODUCT_COPY.upgradeSheetTraining);

  const trainingQuery = useQuery({
    queryKey: PROFILE_TRAINING_KEY,
    queryFn: fetchMyTrainingProfile,
    staleTime: 30_000,
  });
  const quizProgress = readQuizProgress();
  const strategySetupAnswers = useMemo(() => {
    const fromLocal = readQuizProgress();
    const fromQuiz = fromLocal
      ? {
          gender: fromLocal.gender,
          goalId: fromLocal.goalId,
          challengeId: fromLocal.challengeId,
          injuryIds: fromLocal.injuryIds,
          age: fromLocal.age,
          heightCm: fromLocal.heightCm,
          weightKg: fromLocal.weightKg,
          activityLevel: fromLocal.activityLevel,
          investment: fromLocal.investment,
          bodyType: fromLocal.bodyType,
          trainingEnvironment: fromLocal.trainingEnvironment,
          selectedTierId: fromLocal.selectedTierId,
        }
      : {};
    return {
      ...fromQuiz,
      ...(trainingQuery.data?.answers ?? {}),
    } as Record<string, unknown>;
  }, [trainingQuery.data?.answers]);
  const forceMissingGoalPreview =
    import.meta.env.DEV &&
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("preview") === "missing-goal";
  const missingGoal =
    forceMissingGoalPreview ||
    (trainingQuery.isFetched &&
      !trainingQuery.isError &&
      !hasClientGoal({
        goal: trainingQuery.data?.goal,
        goalId: trainingQuery.data?.answers.goalId,
      }));
  const runtimeQuery = useAssignedTrainingRuntime(hasWorkoutProgram);
  const paidAutoAssignMutation = useMutationState({
    filters: { mutationKey: PAID_TRAINING_AUTO_ASSIGN_KEY },
    select: (mutation) => ({
      status: mutation.state.status,
      data: mutation.state.data as PaidTrainingAutoAssignResult | undefined,
    }),
  });
  const paidAutoAssignLatest = paidAutoAssignMutation[paidAutoAssignMutation.length - 1];
  const paidAutoAssignRunning = paidAutoAssignLatest?.status === "pending";
  const paidAutoAssignResult = paidAutoAssignLatest?.data;
  const continuity = useProgramContinuity(runtimeQuery.data, hasWorkoutProgram);
  const runtimeOkEarly =
    hasWorkoutProgram && runtimeQuery.isSuccess && runtimeQuery.data?.reason === "ok";
  const { hold, loading: holdLoading } = useProgramPreparationHold({
    coachAssigned: runtimeOkEarly,
  });
  const assignedPlans =
    hasWorkoutProgram && runtimeQuery.isSuccess && runtimeQuery.data?.reason === "ok"
      ? continuity.assignedPlans
      : null;

  const freeStrategyPreviewQuery = useFreeTrainingStrategyPreview({
    enabled: freePreview && !hasWorkoutProgram && !hold.active && !showAssignedFreePreview,
    userId,
    training: trainingQuery.data,
  });
  const freeStrategyPreviewPlans = freeStrategyPreviewQuery.data ?? null;
  const freePreviewPlans = freeAssignedPreviewPlans ?? freeStrategyPreviewPlans;
  const personalizedPlans = forceMissingGoalPreview
    ? null
    : hasWorkoutProgram
      ? assignedPlans
      : freePreviewPlans;
  const fallbackPlans = useMemo(
    () => (missingGoal ? buildMissingGoalFallbackWorkoutPlans() : null),
    [missingGoal],
  );
  const showMissingGoalFallback =
    !hold.active &&
    missingGoal &&
    (forceMissingGoalPreview || (!runtimeOkEarly && !personalizedPlans));
  const previewPlans = personalizedPlans ?? (showMissingGoalFallback ? fallbackPlans : null);
  const presentation = useMemo(
    () =>
      resolveClientPresentationIdentity({
        gender: trainingQuery.data?.answers.gender,
        goalId: showMissingGoalFallback
          ? MISSING_GOAL_FALLBACK_GOAL_ID
          : (trainingQuery.data?.answers.goalId ?? null),
        goalText: showMissingGoalFallback
          ? MISSING_GOAL_FALLBACK_GOAL_LABEL
          : (trainingQuery.data?.goal ?? null),
        goalSources: [
          showMissingGoalFallback ? MISSING_GOAL_FALLBACK_GOAL_LABEL : trainingQuery.data?.goal,
        ],
      }),
    [
      showMissingGoalFallback,
      trainingQuery.data?.answers.gender,
      trainingQuery.data?.answers.goalId,
      trainingQuery.data?.goal,
    ],
  );
  const goalLabel = presentation.goalLabel;
  const gender = presentation.gender;
  const goalId = presentation.mediaGoalId;

  useEffect(() => {
    const sync = () => setGoalHeroVersion((value) => value + 1);
    window.addEventListener(HERO_GOAL_SETTINGS_CHANGED_EVENT, sync);
    return () => window.removeEventListener(HERO_GOAL_SETTINGS_CHANGED_EVENT, sync);
  }, []);

  const goalHeroPhotos = useMemo(() => {
    if (trainingQuery.isPending || !gender || !goalId) return [];
    return resolveWorkoutGoalHeroPhotos({ gender, goalId, goalLabel });
  }, [
    gender,
    goalId,
    goalLabel,
    goalHeroVersion,
    goalSettingsQuery.dataUpdatedAt,
    trainingQuery.isPending,
  ]);

  useEffect(() => {
    writeStoredSelectedDay(selectedDayId);
  }, [selectedDayId]);

  const weeklySchedule = useMemo(
    () =>
      buildWeeklySchedule({
        userId,
        freeMember: freePreview,
        assignedPlans: previewPlans ?? undefined,
      }),
    [
      userId,
      freePreview,
      previewPlans,
      snapshot.activityStreak,
      snapshot.hakimPoints,
      snapshot.workoutDone,
    ],
  );

  const selectedEntry =
    weeklySchedule.find((entry) => entry.id === selectedDayId) ?? weeklySchedule[0]!;
  const selectedPlan = previewPlans
    ? (previewPlans[selectedDayId] ?? resolveWeekdayPlan(selectedDayId, true, previewPlans))
    : resolveWeekdayPlan(selectedDayId, hasWorkoutProgram);
  const sessionQuery = useWorkoutDaySession(
    !hold.active &&
      !freePreview &&
      Boolean(previewPlans || hasWorkoutProgram) &&
      !selectedPlan.isRestDay
      ? selectedPlan
      : null,
  );
  const sessionExercises = sessionQuery.data?.exercises ?? [];
  const todayKey = continuity.todayKey;
  const applyStoredProgress = selectedEntry.dateKey === todayKey;
  const sessionViews = buildSessionExerciseViews(sessionExercises, applyStoredProgress);
  const structureExerciseCount = freePreview
    ? (selectedPlan.safeExerciseCount ?? selectedPlan.prescriptions?.length ?? 0)
    : sessionExercises.length;
  const workoutStats = {
    exercises: structureExerciseCount,
    minutes: selectedPlan.durationMin,
    points: selectedPlan.points,
  };
  const selectedDayLabel = formatWorkoutDayLabel(selectedEntry.calendarDate, selectedEntry.dayName);
  const overallProgress = snapshot.overallProgressPct;
  const runtimeReason = runtimeQuery.data?.reason;
  const programName = runtimeQuery.data?.assignment?.name_ar;
  const runtimeOk = hasWorkoutProgram && runtimeQuery.isSuccess && runtimeReason === "ok";
  const showFreeStrategyPreview = freePreview && !hasWorkoutProgram && Boolean(freePreviewPlans);
  const showFreePreviewIncompleteProfile =
    freePreview &&
    !showAssignedFreePreview &&
    !hasWorkoutProgram &&
    trainingQuery.isFetched &&
    !trainingQuery.data &&
    !freeStrategyPreviewQuery.isLoading;
  const showFreePreviewError =
    freePreview &&
    !showAssignedFreePreview &&
    !hasWorkoutProgram &&
    !showFreePreviewIncompleteProfile &&
    !freeStrategyPreviewQuery.isLoading &&
    (freeStrategyPreviewQuery.isError ||
      (freeStrategyPreviewQuery.isFetched && !freeStrategyPreviewPlans));
  const showHoldRoom = hold.active;
  const showWeeklySchedule =
    !showHoldRoom && (showFreeStrategyPreview || runtimeOk || showMissingGoalFallback);
  const showFreePreviewLoading =
    !showHoldRoom &&
    !showMissingGoalFallback &&
    freePreview &&
    !showAssignedFreePreview &&
    !hasWorkoutProgram &&
    freeStrategyPreviewQuery.isLoading;
  const showPaidAutoAssignLoading =
    !showHoldRoom &&
    !showMissingGoalFallback &&
    hasWorkoutProgram &&
    !runtimeOk &&
    (paidAutoAssignRunning || runtimeQuery.isLoading);
  const paidBlockedReason =
    paidAutoAssignResult?.status === "blocked"
      ? paidAutoAssignResult.reasonCode
      : paidAutoAssignResult?.status === "review_required"
        ? paidAutoAssignResult.reasonCode
        : paidAutoAssignResult?.status === "skipped" && paidAutoAssignResult.reason === "no_profile"
          ? "MISSING_PROFILE_DATA"
          : null;
  const paidAutoAssignSettled =
    paidAutoAssignLatest?.status === "success" || paidAutoAssignLatest?.status === "error";
  const showPaidClientSetup =
    hasWorkoutProgram &&
    !runtimeOk &&
    !showPaidAutoAssignLoading &&
    (isClientFixableStrategyReason(paidBlockedReason) ||
      ((runtimeReason === "no_program" || runtimeReason === "legacy_incomplete") &&
        paidAutoAssignSettled));
  const showPaidReviewPending =
    hasWorkoutProgram &&
    !runtimeOk &&
    !showPaidAutoAssignLoading &&
    !showPaidClientSetup &&
    paidAutoAssignResult?.status === "review_required";
  const showStrategySetup =
    !showHoldRoom &&
    !showMissingGoalFallback &&
    (showFreePreviewIncompleteProfile || showFreePreviewError || showPaidClientSetup);
  const showRuntimeLoading = !showHoldRoom && hasWorkoutProgram && runtimeQuery.isLoading;
  const showRuntimeError =
    !showHoldRoom && hasWorkoutProgram && runtimeQuery.isError && !runtimeQuery.isFetching;
  const showRuntimeBlocked =
    !showHoldRoom &&
    hasWorkoutProgram &&
    runtimeQuery.isSuccess &&
    runtimeReason !== "ok" &&
    !showPaidAutoAssignLoading &&
    !showStrategySetup &&
    !showPaidReviewPending &&
    (runtimeReason === "scheduled" || runtimeReason === "ended");

  const refreshAfterStrategySetup = async () => {
    await queryClient.invalidateQueries({ queryKey: PROFILE_TRAINING_KEY });
    await queryClient.invalidateQueries({ queryKey: FREE_TRAINING_STRATEGY_PREVIEW_KEY });
    await queryClient.invalidateQueries({ queryKey: ["client-training-runtime"] });
    await trainingQuery.refetch();
    if (freePreview && !hasWorkoutProgram) {
      await freeStrategyPreviewQuery.refetch();
    }
    if (hasWorkoutProgram) {
      await runPaidTrainingAutoAssignment({
        userId,
        membershipTier: tier,
        hasWorkoutProgram: true,
        runtimeReason: runtimeQuery.data?.reason ?? "no_program",
      });
      await runtimeQuery.refetch();
    }
  };

  // The device copy counts only when it is today's copy of THIS session (date + exercises in its key),
  // never an older unfinished session from another day.
  const storedSession = applyStoredProgress ? peekStoredWorkoutSession() : null;
  const interrupted =
    applyStoredProgress &&
    storedSession?.sessionKey ===
      getTodayWorkoutSessionKey(sessionExercises.map((exercise) => exercise.external_id)) &&
    isStoredWorkoutInterrupted(storedSession);
  const previousUnfinished = applyStoredProgress ? continuity.previousUnfinished : null;
  const previousWeekday = previousUnfinished
    ? new Intl.DateTimeFormat("ar", { weekday: "long" }).format(
        new Date(`${previousUnfinished.sessionDate}T12:00:00`),
      )
    : null;
  const resumeNotice =
    interrupted || continuity.resumeHasProgress
      ? "حصة اليوم لم تكتمل بعد — يمكنك الاستكمال من حيث توقفت."
      : previousUnfinished
        ? // Informative only (<50% done): today's planned session stays as it is — never train both.
          `لم تكتمل حصة ${previousWeekday}${previousUnfinished.title ? ` (${previousUnfinished.title})` : ""}. تابع اليوم بحصتك المخططة فقط.`
        : undefined;
  const sessionPresentation = useMemo(
    () =>
      resolveSessionPresentation({
        plan: selectedPlan,
        exerciseMuscles: sessionExercises.map((exercise) => ({
          external_id: exercise.external_id,
          muscle: exercise.muscle,
        })),
      }),
    [selectedPlan, sessionExercises],
  );
  const sessionTitle = sessionPresentation.displayNameAr || selectedPlan.muscleTitle;
  const anatomyArtKey =
    (!selectedPlan.isRestDay && selectedPlan.coachArt) ||
    resolveSessionAnatomyArtKey(sessionPresentation);
  const whyCopy =
    showMissingGoalFallback && !selectedPlan.isRestDay
      ? "هذه خطة بداية مؤقتة من 4 أيام في الجيم. حدّد هدفك لنستبدلها بالخطة الأنسب لك."
      : !selectedPlan.isRestDay && goalLabel !== "غير محدد"
        ? workoutFitsGoalCopy(goalLabel, sessionTitle)
        : undefined;

  return (
    <PlatformStack>
      <header className="relative z-30 flex h-11 items-center justify-between px-0.5">
        <button
          type="button"
          aria-label="التقويم"
          onClick={(event) => {
            event.stopPropagation();
            setCalendarOpen(true);
          }}
          className="relative z-30 grid h-11 w-11 shrink-0 place-items-center text-foreground"
        >
          <CalendarDays className="h-6 w-6" strokeWidth={1.8} />
        </button>
        <h1 className="text-base font-black tracking-tight text-foreground">التمارين برنامجك</h1>
        <PlatformHeaderActions />
      </header>

      {holdLoading && !showHoldRoom ? (
        <section className="platform-card space-y-3 rounded-3xl p-4">
          <div className="h-4 w-40 animate-pulse rounded bg-muted" />
          <div className="h-16 animate-pulse rounded-2xl bg-muted" />
          <div className="h-24 animate-pulse rounded-2xl bg-muted" />
        </section>
      ) : null}

      <WorkoutGoalHero
        overallProgress={overallProgress}
        goalLabel={goalLabel}
        photos={goalHeroPhotos}
        temporary={showMissingGoalFallback}
        programWeek={{
          current: runtimeQuery.data?.currentWeekNumber ?? null,
          total: runtimeQuery.data?.assignment?.duration_weeks ?? null,
        }}
      />

      <TrainingDaysQuestion />

      {!showHoldRoom && missingGoal ? (
        <MissingGoalPrompt
          surface="training"
          training={forceMissingGoalPreview ? null : trainingQuery.data}
          onCompleted={refreshAfterStrategySetup}
        />
      ) : null}

      {showHoldRoom ? (
        <ProgramPreparationHoldCard
          hold={hold}
          showUpgrade={!membership.is_paid}
          onUpgrade={() =>
            openUpgradeWithContext("TRAINING", TRAINING_PRODUCT_COPY.holdUpgradeTitle)
          }
        />
      ) : null}

      {!showHoldRoom && showRuntimeLoading ? (
        <section className="platform-card space-y-3 rounded-3xl p-4">
          <div className="h-4 w-40 animate-pulse rounded bg-muted" />
          <div className="h-16 animate-pulse rounded-2xl bg-muted" />
          <div className="h-24 animate-pulse rounded-2xl bg-muted" />
        </section>
      ) : null}

      {showRuntimeError ? (
        <section className="platform-card space-y-3 rounded-3xl p-4 text-center">
          <p className="text-sm font-black text-foreground">تعذر تحميل البرنامج.</p>
          <p className="text-xs text-muted-foreground">
            تحقق من اتصالك ثم أعد المحاولة. لا نعرض جدولاً افتراضياً مكان برنامجك.
          </p>
          <button
            type="button"
            className="text-[11px] font-black text-primary"
            onClick={() => void runtimeQuery.refetch()}
          >
            إعادة المحاولة
          </button>
        </section>
      ) : null}

      {showRuntimeBlocked ? (
        <section className="platform-card space-y-2 rounded-3xl p-4 text-center">
          <p className="text-sm font-black text-foreground">
            {runtimeReason === "scheduled"
              ? "برنامجك مجدول ولم يبدأ بعد"
              : "انتهت مدة البرنامج الحالي"}
          </p>
          <p className="text-xs text-muted-foreground">
            {programName ? `${programName} — ` : ""}
            {runtimeReason === "scheduled"
              ? "سيظهر تمرينك عند تاريخ البداية."
              : "حدّث بياناتك أدناه إذا احتجت برنامجاً جديداً، أو انتظر تعيين المدرب."}
          </p>
        </section>
      ) : null}

      {showFreePreviewLoading ? (
        <section className="platform-card space-y-2 rounded-3xl p-4 text-center">
          <p className="text-sm font-black text-foreground">
            {TRAINING_PRODUCT_COPY.freePreviewLoadingTitle}
          </p>
          <p className="text-xs text-muted-foreground">
            {TRAINING_PRODUCT_COPY.freePreviewLoadingBody}
          </p>
        </section>
      ) : null}

      {showStrategySetup ? (
        <ClientTrainingStrategySetupCard
          initialGoal={trainingQuery.data?.goal ?? null}
          initialGoalId={trainingQuery.data?.answers.goalId ?? quizProgress?.goalId ?? null}
          initialDaysPerWeek={trainingQuery.data?.answers.trainingDaysPerWeek ?? null}
          initialActivityLevel={
            trainingQuery.data?.answers.activityLevel ?? quizProgress?.activityLevel ?? null
          }
          initialEnvironment={
            trainingQuery.data?.answers.trainingEnvironment ??
            quizProgress?.trainingEnvironment ??
            null
          }
          initialTrainingType={trainingQuery.data?.trainingType ?? null}
          initialAnswers={strategySetupAnswers}
          onActivated={refreshAfterStrategySetup}
        />
      ) : null}

      {showPaidAutoAssignLoading ? (
        <section className="platform-card space-y-2 rounded-3xl p-4 text-center">
          <p className="text-sm font-black text-foreground">
            {TRAINING_PRODUCT_COPY.paidAutoAssignLoading}
          </p>
        </section>
      ) : null}

      {showPaidReviewPending ? (
        <ClientTrainingStrategySetupCard
          initialGoal={trainingQuery.data?.goal ?? null}
          initialGoalId={trainingQuery.data?.answers.goalId ?? quizProgress?.goalId ?? null}
          initialDaysPerWeek={trainingQuery.data?.answers.trainingDaysPerWeek ?? null}
          initialActivityLevel={
            trainingQuery.data?.answers.activityLevel ?? quizProgress?.activityLevel ?? null
          }
          initialEnvironment={
            trainingQuery.data?.answers.trainingEnvironment ??
            quizProgress?.trainingEnvironment ??
            null
          }
          initialTrainingType={trainingQuery.data?.trainingType ?? null}
          initialAnswers={strategySetupAnswers}
          onActivated={refreshAfterStrategySetup}
        />
      ) : null}

      {showWeeklySchedule ? (
        <>
          {freePreview && assignedPreviewQuery.data ? (
            <ProgramRevealCard
              className={cn(WORKOUT_SECTION_PULL.step1, WORKOUT_CARD_BLEED)}
              goalLabel={goalLabel}
              answers={trainingQuery.data?.answers}
              trainingDays={
                assignedPreviewQuery.data.days.filter(
                  (day) => day.day_type !== "rest" && day.exercise_count > 0,
                ).length
              }
              weekExercises={assignedPreviewQuery.data.days.reduce(
                (sum, day) => sum + (day.day_type === "rest" ? 0 : day.exercise_count),
                0,
              )}
              durationWeeks={assignedPreviewQuery.data.assignment?.duration_weeks ?? null}
              safetyAdjusted={assignedPreviewQuery.data.safetyAdjusted}
              onSeeIncluded={openTrainingUpgrade}
            />
          ) : null}
          <section
            className={cn(
              "platform-card space-y-3.5 rounded-3xl p-4",
              WORKOUT_SECTION_PULL.step1,
              WORKOUT_CARD_BLEED,
            )}
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-[13px] font-black text-foreground">هذا الأسبوع</h2>
              <Link
                to="/app/program/workout/history"
                className="relative z-10 me-auto text-[11px] font-bold text-muted-foreground underline-offset-2 hover:underline"
              >
                سجل الحصص
              </Link>
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  setCalendarOpen(true);
                }}
                className="relative z-10 inline-flex items-center gap-0.5 text-[11px] font-bold text-primary"
              >
                عرض التقويم
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="relative grid grid-cols-7 gap-1.5">
              <span
                aria-hidden
                className="pointer-events-none absolute inset-x-4 z-0 h-px bg-primary"
                style={{ top: "36px" }}
              />
              {weeklySchedule.map((entry) => (
                <WeekDayButton
                  key={entry.id}
                  entry={entry}
                  isSelected={entry.id === selectedDayId}
                  onSelect={() => setSelectedDayId(entry.id)}
                />
              ))}
            </div>

            <TodayWorkoutBriefCard
              dateLabel={selectedDayLabel}
              muscleTitle={sessionTitle}
              isRestDay={selectedPlan.isRestDay}
              anatomyArtKey={anatomyArtKey}
              anatomyGender={gender}
              stats={selectedPlan.isRestDay ? undefined : workoutStats}
              dayId={selectedDayId}
              startExerciseId={
                sessionViews.find((item) => item.status === "active")?.id ?? sessionViews[0]?.id
              }
              startIndex={Math.max(
                sessionViews.findIndex((item) => item.status === "active"),
                0,
              )}
              lockedPreview={freePreview && !selectedPlan.isRestDay}
              lockedPreviewIntensity="strong"
              onLockedClick={openTrainingUpgrade}
              ctaLabel={
                freePreview
                  ? TRAINING_PRODUCT_COPY.upgradeCta
                  : isSelectedToday &&
                      (interrupted || continuity.resumeHasProgress)
                    ? "استكمل التمرين"
                    : undefined
              }
              why={whyCopy}
              ctaAnchorRef={setStartAnchor}
              isToday={isSelectedToday}
              notice={
                resumeNotice ??
                (isSelectedToday &&
                continuity.decision &&
                [
                  "RESCHEDULE_SESSION",
                  "DEFER_SESSION",
                  "ADVANCE_AFTER_PARTIAL",
                  "ENTER_RECONDITIONING",
                  "SCHEDULE_REVIEW_REQUIRED",
                ].includes(continuity.decision.action)
                  ? continuity.decision.client_explanation
                  : undefined)
              }
            />

            {selectedPlan.isRestDay ? (
              <p className="border-t border-border/45 pt-3.5 text-center text-[10px] font-medium text-muted-foreground">
                لا توجد تمارين في هذا اليوم — اختر يوم تدريب لمعاينة الحصة.
              </p>
            ) : freePreview ? (
              <FreeSessionStructureLock
                dayLabel={selectedDayLabel}
                muscleTitle={sessionTitle}
                exerciseCount={structureExerciseCount}
                durationMin={selectedPlan.durationMin || 60}
                onUpgrade={openTrainingUpgrade}
              />
            ) : sessionQuery.isLoading ? (
              <p className="border-t border-border/45 pt-3.5 text-center text-[10px] font-bold text-muted-foreground">
                جاري تحميل تمارين الحصة…
              </p>
            ) : sessionQuery.isError ? (
              <div className="space-y-2 border-t border-border/45 pt-3.5 text-center">
                <p className="text-[10px] font-bold text-destructive">
                  تعذّر تحميل تمارين اليوم. حاول مرة أخرى.
                </p>
                <button
                  type="button"
                  onClick={() => void sessionQuery.refetch()}
                  className="text-[11px] font-black text-primary"
                >
                  إعادة المحاولة
                </button>
              </div>
            ) : (
              <SessionExercisesSection
                exercises={sessionViews}
                dayId={selectedDayId}
                freePreview={false}
                freeDayFullyLocked={false}
                entitlements={entitlements}
                onLockedClick={openTrainingUpgrade}
              />
            )}

          </section>
        </>
      ) : null}
      {showWeeklySchedule && !selectedPlan.isRestDay ? (
        <WorkoutStickyStartBar
          anchor={startAnchor}
          title={sessionTitle}
          meta={`${exerciseCountLabel(structureExerciseCount)} · ${selectedPlan.durationMin} د`}
          action={
            freePreview ? (
              <button type="button" onClick={openTrainingUpgrade} className={STICKY_ACTION_CLASS}>
                <Lock className="h-3.5 w-3.5" strokeWidth={2.4} />
                اشترك
              </button>
            ) : (
              <Link
                to="/app/program/workout/exercise"
                search={{
                  exerciseId:
                    sessionViews.find((item) => item.status === "active")?.id ??
                    sessionViews[0]?.id,
                  index: Math.max(
                    sessionViews.findIndex((item) => item.status === "active"),
                    0,
                  ),
                  day: selectedDayId,
                }}
                className={STICKY_ACTION_CLASS}
                onClick={(event) => {
                  event.preventDefault();
                  enterWorkout({
                    exerciseId:
                      sessionViews.find((item) => item.status === "active")?.id ??
                      sessionViews[0]?.id,
                    index: Math.max(
                      sessionViews.findIndex((item) => item.status === "active"),
                      0,
                    ),
                    day: selectedDayId,
                  });
                }}
              >
                <Zap className="h-3.5 w-3.5 fill-current" strokeWidth={2.4} />
                {isSelectedToday &&
                (interrupted || continuity.resumeHasProgress)
                  ? "استكمل"
                  : "ابدأ"}
              </Link>
            )
          }
        />
      ) : null}
      <WorkoutCalendarOverlay
        open={calendarOpen}
        onClose={() => setCalendarOpen(false)}
        selectedDayId={selectedDayId}
        weeklySchedule={weeklySchedule}
        hasWorkoutProgram={hasWorkoutProgram || showMissingGoalFallback}
        assignedPlans={previewPlans ?? undefined}
        onSelectDay={setSelectedDayId}
      />
    </PlatformStack>
  );
}
