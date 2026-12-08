import { useEffect, useMemo, useState, type ComponentType } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowLeftRight,
  BookOpen,
  ChevronDown,
  History,
  LoaderCircle,
  SkipForward,
  SlidersHorizontal,
  Trophy,
} from "lucide-react";
import type { WorkoutPlayerState } from "@/hooks/useWorkoutPlayer";
import { ExerciseThumbnail } from "@/components/platform/exercises/ExerciseThumbnail";
import { ExerciseStageGuide } from "@/components/platform/exercises/ExerciseStageGuide";
import { fetchSessionSwapOptions } from "@/lib/platform/workout-swap-api";
import { fetchExerciseMediaUrl } from "@/lib/platform/exercise-media";
import {
  applyExerciseStageMediaOverrides,
  buildExerciseStageGuidePreview,
  getExerciseStageGuide,
} from "@/lib/platform/exercise-stage-media";
import { listExerciseSetHistory } from "@/lib/platform/training-v2-api";
import { formatExerciseVolume, localizeVolumeUnits } from "@/lib/platform/workout-session";
import { formatDurationAr } from "@/lib/platform/workout-runtime/timed-exercise";
import {
  SKIP_REASONS,
  skipReasonNote,
  summarizeExerciseHistory,
  type ExerciseHistorySummary,
  type SkipReasonKey,
} from "@/lib/platform/workout-runtime/session-tools";
import { cn } from "@/lib/utils";

type Panel = "options" | "technique" | "history";

const TOOLS: { id: Panel; label: string; icon: ComponentType<{ className?: string }> }[] = [
  // RTL row: first item sits on the right.
  { id: "options", label: "خيارات التمرين", icon: SlidersHorizontal },
  { id: "technique", label: "طريقة الأداء", icon: BookOpen },
  { id: "history", label: "أدائي السابق", icon: History },
];

/**
 * Three tools under the exercise data (owner spec 2026-12-09): options (swap / skip), technique
 * and previous performance. Closed by default, one open at a time, content opens in place
 * (accordion) and pushes the session timeline down. Closes again on every new exercise.
 */
export function WorkoutSessionTools({
  player,
  gender,
}: {
  player: WorkoutPlayerState;
  gender: "male" | "female" | null;
}) {
  const reduceMotion = useReducedMotion();
  const [open, setOpen] = useState<Panel | null>(null);
  const exerciseKey = `${player.heroKey}-${player.currentExercise?.external_id ?? ""}`;

  useEffect(() => {
    setOpen(null);
  }, [exerciseKey]);

  if (!player.currentExercise) return null;

  return (
    <section className="mt-3" dir="rtl">
      <div className="grid grid-cols-3 gap-2">
        {TOOLS.map((tool) => {
          const Icon = tool.icon;
          const active = open === tool.id;
          return (
            <button
              key={tool.id}
              type="button"
              aria-expanded={active}
              onClick={() => setOpen((value) => (value === tool.id ? null : tool.id))}
              className={cn(
                "flex h-[60px] flex-col items-center justify-center gap-1 rounded-2xl border text-[11px] font-black transition-colors duration-150 active:scale-[0.97]",
                active
                  ? "border-primary/50 bg-primary/10 text-primary"
                  : "border-border/60 bg-card text-foreground",
              )}
            >
              <span className="flex items-center gap-1">
                <Icon
                  className={cn("h-[18px] w-[18px]", active ? "text-primary" : "text-primary/85")}
                />
                <motion.span
                  animate={{ rotate: active ? 180 : 0 }}
                  transition={{ duration: 0.2 }}
                  className="grid place-items-center"
                >
                  <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
                </motion.span>
              </span>
              {tool.label}
            </button>
          );
        })}
      </div>

      <AnimatePresence initial={false} mode="wait">
        {open ? (
          <motion.div
            key={open}
            initial={reduceMotion ? { opacity: 0 } : { height: 0, opacity: 0 }}
            animate={reduceMotion ? { opacity: 1 } : { height: "auto", opacity: 1 }}
            exit={reduceMotion ? { opacity: 0 } : { height: 0, opacity: 0 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <div className="pt-2">
              {open === "options" ? (
                <OptionsPanel player={player} gender={gender} onDone={() => setOpen(null)} />
              ) : open === "technique" ? (
                <TechniquePanel player={player} gender={gender} />
              ) : (
                <HistoryPanel player={player} />
              )}
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </section>
  );
}

// ---------------------------------------------------------------------------------------
// Options: swap / skip
// ---------------------------------------------------------------------------------------

function OptionsPanel({
  player,
  gender,
  onDone,
}: {
  player: WorkoutPlayerState;
  gender: "male" | "female" | null;
  onDone: () => void;
}) {
  const [mode, setMode] = useState<"menu" | "swap" | "skip">("menu");
  const { currentExercise, exercises, phase } = player;
  const audience =
    gender === "female" || currentExercise?.preferredMediaVariant === "FEMALE" ? "female" : "male";
  const options = useQuery({
    queryKey: [
      "workout-swap-options",
      currentExercise?.external_id,
      audience,
      exercises.map((item) => item.external_id).join(","),
    ],
    queryFn: () =>
      fetchSessionSwapOptions({ current: currentExercise!, sessionExercises: exercises, audience }),
    enabled: mode === "swap" && Boolean(currentExercise),
    staleTime: 10 * 60 * 1000,
  });
  const busy = phase !== "exercise";

  if (mode === "swap") {
    return (
      <div className="rounded-2xl border border-border/60 bg-card p-3">
        <div className="mb-2 flex items-center justify-between">
          <p className="text-[13px] font-black text-foreground">اختر بديلاً</p>
          <button
            type="button"
            onClick={() => setMode("menu")}
            className="text-[11px] font-bold text-muted-foreground"
          >
            رجوع
          </button>
        </div>
        {options.isLoading ? (
          <div className="flex h-24 items-center justify-center">
            <LoaderCircle className="h-5 w-5 animate-spin text-primary" />
          </div>
        ) : options.isError ? (
          <p className="py-5 text-center text-[11px] font-bold text-muted-foreground">
            تعذّر تحميل البدائل. تأكد من الاتصال وحاول مجدداً.
          </p>
        ) : !options.data?.length ? (
          <p className="py-5 text-center text-[11px] font-bold text-muted-foreground">
            لا يوجد بديل مناسب لهذا التمرين حالياً.
          </p>
        ) : (
          <div className="space-y-2">
            {options.data.map((option) => (
              <button
                key={option.external_id}
                type="button"
                disabled={busy}
                onClick={() => {
                  player.swapExercise(option);
                  onDone();
                }}
                className="flex w-full items-center gap-3 rounded-xl border border-border/50 bg-background p-2 text-right active:scale-[0.98] disabled:opacity-50"
              >
                <div className="size-14 shrink-0 overflow-hidden rounded-lg bg-muted">
                  <ExerciseThumbnail
                    signedUrl={option.thumbnailUrl}
                    status={option.videoStatus}
                    mediaPath={option.videoPath}
                    alt={option.name}
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12px] font-black text-foreground">{option.name}</p>
                  <p className="mt-0.5 text-[10px] font-medium text-muted-foreground">
                    {option.muscle} · {localizeVolumeUnits(formatExerciseVolume(option))}
                  </p>
                </div>
              </button>
            ))}
          </div>
        )}
        <p className="mt-2 text-center text-[10px] font-medium text-muted-foreground">
          الاستبدال لهذه الحصة فقط — برنامجك لا يتغير، وجولاتك المنجزة محفوظة.
        </p>
      </div>
    );
  }

  if (mode === "skip") {
    return <SkipPanel player={player} onCancel={() => setMode("menu")} onDone={onDone} />;
  }

  return (
    <div className="grid grid-cols-2 gap-2">
      <button
        type="button"
        disabled={busy}
        onClick={() => setMode("swap")}
        className="flex items-center gap-2 rounded-2xl border border-border/60 bg-card p-3 text-right active:scale-[0.98] disabled:opacity-50"
      >
        <ArrowLeftRight className="h-5 w-5 shrink-0 text-primary" />
        <span>
          <span className="block text-[12px] font-black text-foreground">استبدال التمرين</span>
          <span className="block text-[9px] font-medium text-muted-foreground">
            نفس العضلة والجولات
          </span>
        </span>
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={() => setMode("skip")}
        className="flex items-center gap-2 rounded-2xl border border-border/60 bg-card p-3 text-right active:scale-[0.98] disabled:opacity-50"
      >
        <SkipForward className="h-5 w-5 shrink-0 -scale-x-100 text-foreground/70" />
        <span>
          <span className="block text-[12px] font-black text-foreground">تخطي التمرين</span>
          <span className="block text-[9px] font-medium text-muted-foreground">
            ينتقل إلى التالي
          </span>
        </span>
      </button>
    </div>
  );
}

function SkipPanel({
  player,
  onCancel,
  onDone,
}: {
  player: WorkoutPlayerState;
  onCancel: () => void;
  onDone: () => void;
}) {
  const [reason, setReason] = useState<SkipReasonKey | null>(null);
  const [other, setOther] = useState("");
  const done = player.currentProgress.completedSets;
  const ready = reason !== null && (reason !== "other" || other.trim().length > 0);

  return (
    <div className="rounded-2xl border border-border/60 bg-card p-3">
      <p className="text-[13px] font-black text-foreground">لماذا تريد تخطي هذا التمرين؟</p>
      <p className="mt-0.5 text-[10px] leading-relaxed text-muted-foreground">
        {done > 0
          ? `جولاتك المنجزة (${done}) محفوظة، والباقي يُسجَّل كمتخطى وليس كمكتمل.`
          : "يُسجَّل التمرين كمتخطى وليس كمكتمل."}
      </p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {SKIP_REASONS.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setReason(item.key)}
            className={cn(
              "rounded-full border px-3 py-1.5 text-[11px] font-bold transition-colors",
              reason === item.key
                ? "border-primary bg-primary/10 text-primary"
                : "border-border/70 bg-background text-foreground",
            )}
          >
            {item.labelAr}
          </button>
        ))}
      </div>
      {reason === "pain" ? (
        <p className="mt-2 flex items-start gap-1.5 rounded-xl bg-red-50 px-2.5 py-2 text-[10px] font-bold leading-relaxed text-red-700">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          توقّف عن هذا التمرين ولا تُكمل مع الألم. إن استمر الألم، استشر مختصاً قبل الحصة القادمة.
        </p>
      ) : null}
      {reason === "other" ? (
        <input
          value={other}
          onChange={(event) => setOther(event.target.value)}
          maxLength={140}
          placeholder="اكتب السبب باختصار"
          className="mt-2 h-10 w-full rounded-xl border border-border/70 bg-background px-3 text-[12px] text-foreground outline-none focus:border-primary"
        />
      ) : null}
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="h-11 rounded-xl border border-border/70 text-[12px] font-bold text-foreground"
        >
          رجوع
        </button>
        <button
          type="button"
          disabled={!ready || player.phase !== "exercise"}
          onClick={() => {
            if (!reason) return;
            player.skipExercise(skipReasonNote(reason, other), reason === "pain");
            onDone();
          }}
          className="h-11 rounded-xl bg-primary text-[12px] font-black text-primary-foreground active:scale-[0.97] disabled:opacity-45"
        >
          تأكيد التخطي
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------------------
// Technique: illustrated guide (bundled or published in the admin), else coach notes
// ---------------------------------------------------------------------------------------

function stringList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string" && Boolean(item))
    : [];
}

function TechniquePanel({
  player,
  gender,
}: {
  player: WorkoutPlayerState;
  gender: "male" | "female" | null;
}) {
  const exercise = player.currentExercise!;
  const metadata = exercise.mediaVariantsMetadata ?? null;
  const stagePaths = stringList(metadata?.instructional_images);
  const mistakePaths = stringList(metadata?.mistake_images);
  const published = useQuery({
    queryKey: ["session-technique-media", exercise.external_id, stagePaths, mistakePaths],
    queryFn: async () => ({
      stages: (await Promise.all(stagePaths.map(fetchExerciseMediaUrl))).map((url) => url ?? ""),
      mistakes: (await Promise.all(mistakePaths.map(fetchExerciseMediaUrl))).map(
        (url) => url ?? "",
      ),
    }),
    enabled: stagePaths.length + mistakePaths.length > 0,
    staleTime: 10 * 60 * 1000,
  });
  // Bundled guide stills show a man: never shown in a woman's session (owner rule).
  const forWoman = gender === "female" || exercise.preferredMediaVariant === "FEMALE";
  const bundled = forWoman ? null : getExerciseStageGuide(exercise.external_id);
  const stageUrls = published.data?.stages ?? [];
  const mistakeUrls = published.data?.mistakes ?? [];
  const guide = applyExerciseStageMediaOverrides(
    bundled ||
      buildExerciseStageGuidePreview({
        externalId: exercise.external_id,
        nameAr: exercise.name,
        stageUrls,
        mistakeUrls,
      }),
    stageUrls,
    mistakeUrls,
  );
  const notes = exercise.coachNotes?.trim();

  if (published.isLoading) {
    return (
      <div className="flex h-24 items-center justify-center rounded-2xl border border-border/60 bg-card">
        <LoaderCircle className="h-5 w-5 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {guide ? (
        <div className="[&_section]:mt-0">
          <ExerciseStageGuide
            guide={guide}
            variant="session"
            muscles={{ primary: exercise.muscle, secondary: [] }}
          />
        </div>
      ) : null}
      {notes ? (
        <div className="rounded-2xl border border-border/60 bg-card p-3">
          <p className="text-[10px] font-black text-primary">ملاحظة المدرب لهذا التمرين</p>
          <p className="mt-1 text-[12px] leading-relaxed text-foreground">{notes}</p>
        </div>
      ) : null}
      {!guide && !notes ? (
        <div className="rounded-2xl border border-dashed border-border/80 bg-card p-4 text-center">
          <p className="text-[12px] font-black text-foreground">
            الشرح المصوّر لهذا التمرين قيد الإعداد
          </p>
          <p className="mt-1 text-[10px] leading-relaxed text-muted-foreground">
            تابع الفيديو أعلاه لأداء الحركة الصحيح، وسيُضاف الشرح بالصور والأخطاء الشائعة قريباً.
          </p>
        </div>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------------------
// Previous performance
// ---------------------------------------------------------------------------------------

const AR_DATE = new Intl.DateTimeFormat("ar", { weekday: "long", day: "numeric", month: "long" });

function formatDate(date: string) {
  const parsed = new Date(`${date}T12:00:00`);
  return Number.isNaN(parsed.getTime()) ? date : AR_DATE.format(parsed);
}

function formatValue(summary: ExerciseHistorySummary, value: number) {
  if (summary.measure === "load") return `${value % 1 === 0 ? value : value.toFixed(1)} كغ`;
  if (summary.measure === "time") return formatDurationAr(value);
  return `${value} تكرار`;
}

function todayKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function HistoryPanel({ player }: { player: WorkoutPlayerState }) {
  const exercise = player.currentExercise!;
  const history = useQuery({
    queryKey: ["session-exercise-history", exercise.external_id],
    queryFn: () => listExerciseSetHistory(exercise.external_id, 60),
    staleTime: 5 * 60 * 1000,
  });
  const summary = useMemo(
    () =>
      summarizeExerciseHistory(history.data ?? [], { today: todayKey(), timed: player.isTimed }),
    [history.data, player.isTimed],
  );

  if (history.isLoading) {
    return (
      <div className="flex h-24 items-center justify-center rounded-2xl border border-border/60 bg-card">
        <LoaderCircle className="h-5 w-5 animate-spin text-primary" />
      </div>
    );
  }
  if (!summary.last) {
    return (
      <div className="rounded-2xl border border-border/60 bg-card p-4 text-center">
        <p className="text-[12px] font-bold leading-relaxed text-foreground">
          هذه أول مرة تنفذ فيها هذا التمرين. سيظهر سجل أدائك بعد تسجيل نتائجك.
        </p>
      </div>
    );
  }

  const last = summary.last;
  const change = summary.change;
  return (
    <div className="space-y-2 rounded-2xl border border-border/60 bg-card p-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-[10px] font-bold text-muted-foreground">آخر مرة</p>
          <p className="text-[13px] font-black text-foreground">{formatDate(last.date)}</p>
        </div>
        {change != null && change !== 0 ? (
          <span
            className={cn(
              "rounded-full px-2.5 py-1 text-[10px] font-black tabular-nums",
              change > 0 ? "bg-emerald-50 text-emerald-700" : "bg-muted text-muted-foreground",
            )}
          >
            {change > 0 ? "▲ +" : "▼ "}
            {formatValue(summary, Math.abs(change))}
          </span>
        ) : null}
      </div>

      <div className="grid grid-cols-3 gap-1.5 text-center">
        <Stat label="الجولات" value={String(last.sets.length)} />
        <Stat
          label={
            summary.measure === "load"
              ? "أعلى وزن"
              : summary.measure === "time"
                ? "أطول مدة"
                : "أعلى تكرار"
          }
          value={formatValue(summary, last.top)}
        />
        <Stat
          label="أفضل أداء"
          value={summary.best ? formatValue(summary, summary.best.value) : "—"}
          icon
        />
      </div>

      <div className="overflow-hidden rounded-xl border border-border/50">
        {last.sets.map((set) => (
          <div
            key={set.setNumber}
            className="flex items-center justify-between border-b border-border/40 px-3 py-1.5 text-[11px] last:border-b-0"
          >
            <span className="font-bold text-muted-foreground">الجولة {set.setNumber}</span>
            <span className="font-black text-foreground tabular-nums">
              {summary.measure === "time"
                ? set.seconds != null
                  ? formatDurationAr(set.seconds)
                  : "—"
                : [
                    set.load != null && set.load > 0 ? `${set.load} كغ` : null,
                    set.reps != null ? `${set.reps} تكرار` : null,
                  ]
                    .filter(Boolean)
                    .join(" × ") || "—"}
            </span>
          </div>
        ))}
      </div>

      {summary.trend.length >= 2 ? (
        <Sparkline points={summary.trend.map((point) => point.value)} />
      ) : null}
    </div>
  );
}

function Stat({ label, value, icon = false }: { label: string; value: string; icon?: boolean }) {
  return (
    <div className="rounded-xl bg-muted/60 px-1 py-2">
      <p className="flex items-center justify-center gap-1 text-[9px] font-bold text-muted-foreground">
        {icon ? <Trophy className="h-3 w-3 text-amber-500" /> : null}
        {label}
      </p>
      <p className="mt-0.5 truncate text-[12px] font-black text-foreground tabular-nums">{value}</p>
    </div>
  );
}

/** Small trend line, oldest on the right (RTL reading order). */
function Sparkline({ points }: { points: number[] }) {
  const width = 300;
  const height = 56;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const coords = points.map((value, index) => {
    const x = width - (index / Math.max(1, points.length - 1)) * (width - 16) - 8;
    const y = height - 8 - ((value - min) / span) * (height - 16);
    return [x, y] as const;
  });
  const path = coords
    .map(([x, y], index) => `${index ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`)
    .join(" ");
  return (
    <div>
      <p className="mb-1 text-[10px] font-bold text-muted-foreground">
        تطورك في آخر {points.length} حصص
      </p>
      <svg viewBox={`0 0 ${width} ${height}`} className="h-14 w-full" aria-hidden>
        <path
          d={path}
          fill="none"
          stroke="var(--primary)"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {coords.map(([x, y], index) => (
          <circle
            key={index}
            cx={x}
            cy={y}
            r={index === coords.length - 1 ? 4 : 2.5}
            fill="var(--primary)"
          />
        ))}
      </svg>
    </div>
  );
}
