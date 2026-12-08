import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Link } from "@tanstack/react-router";
import { Award, Droplets, History, Share2, Trophy, X } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import appLogo from "@/assets/app-logo.webp";
import coachAvatar from "@/assets/coach-avatar-320.webp";
import { supabase } from "@/integrations/supabase/client";
import { useWaterOptional } from "@/components/platform/water/WaterContext";
import { TrainingFreeConversionPanel } from "@/components/platform/upgrade/upgrade-ui";
import type { WorkoutPlayerState } from "@/hooks/useWorkoutPlayer";
import { usePlatformActivity } from "@/hooks/usePlatformActivity";
import {
  computeSessionSummary,
  finishCoachMessage,
  MILESTONE_CARDS,
  milestonesForSession,
  type MilestoneId,
} from "@/lib/platform/workout-runtime/session-summary";
import { sessionWaterMl } from "@/lib/platform/workout-runtime/session-water";
import {
  downloadAchievementCard,
  renderAchievementCard,
  shareAchievementCard,
  type AchievementCardInput,
} from "@/lib/platform/achievement-card";
import { TRAINING_DARK, TRAINING_ORANGE } from "./CountdownRing";

type Identity = { name: string | null; gender: "male" | "female" | null; goalId: string | null };

type WorkoutCompleteScreenProps = {
  player: WorkoutPlayerState;
  showFreeConversion?: boolean;
  identity: Identity;
};

const JOURNEY_BY_GOAL: Record<string, string> = {
  muscle: "رحلة بناء العضلات",
  gain: "رحلة زيادة الوزن الصحي",
  fat: "رحلة خسارة الدهون",
  fitness: "رحلة تحسين اللياقة",
  fit: "رحلة تحسين القوام",
  athletic: "رحلة الجسم الرياضي",
  shape: "رحلة تغيير شكل الجسم",
  glutes: "رحلة تكبير المؤخرة",
  waist: "رحلة الخصر الأنحف",
  body: "رحلة شد الجسم",
  tone: "رحلة شد الجسم",
};

const QUOTES = [
  "كل حصة تقربني من النسخة الأفضل مني.",
  "الانضباط اليوم، النتيجة غداً.",
  "أقوى من الأمس، وأقرب لهدفي.",
  "لا أتوقف، أتقدم خطوة كل يوم.",
];

/** Completed sessions of the signed-in client (this one included once saved). */
function useCompletedSessionsCount(enabled: boolean, currentSessionId: string | null) {
  return useQuery({
    queryKey: ["workout-sessions-completed-count", currentSessionId],
    enabled,
    staleTime: 60_000,
    queryFn: async () => {
      const { data: auth } = await supabase.auth.getSession();
      const userId = auth.session?.user.id;
      if (!userId) return null;
      let query = supabase
        .from("workout_sessions")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .in("status", ["COMPLETED", "PARTIALLY_COMPLETED"]);
      if (currentSessionId) query = query.neq("id", currentSessionId);
      const { count, error } = await query;
      if (error) return null;
      return (count ?? 0) + 1;
    },
  });
}

function plural(n: number, one: string, two: string, few: string, many: string) {
  if (n === 1) return one;
  if (n === 2) return two;
  if (n >= 3 && n <= 10) return `${n} ${few}`;
  return `${n} ${many}`;
}

/**
 * Finish screen (Training V2 phase 09): dark celebration, the real summary of the session,
 * Hakim's closing words and shareable 9:16 achievement cards.
 */
export function WorkoutCompleteScreen({
  player,
  showFreeConversion = false,
  identity,
}: WorkoutCompleteScreenProps) {
  const {
    phase,
    meta,
    resetSession,
    sessionPartial,
    runtimeMode,
    progress,
    exercises,
    setLogs,
    historyById,
    workoutSessionId,
    sessionStartedAt,
  } = player;
  const reduceMotion = useReducedMotion();
  const water = useWaterOptional();
  const { snapshot: activity } = usePlatformActivity();
  const open = phase === "complete";
  const female = identity.gender === "female";
  const [dismissConversion, setDismissConversion] = useState(false);
  const [card, setCard] = useState<{ url: string; blob: Blob; name: string } | null>(null);
  const [cardBusy, setCardBusy] = useState(false);

  const summary = useMemo(
    () =>
      computeSessionSummary({
        exercises,
        setLogs,
        historyById,
        currentSessionId: workoutSessionId ?? null,
        today: new Date().toISOString().slice(0, 10),
      }),
    [exercises, historyById, setLogs, workoutSessionId],
  );
  const exercisesDone = progress.filter((item) => item.status === "done" && !item.skipped).length;
  const waterMl = open ? sessionWaterMl(sessionStartedAt ?? null) : 0;
  const countQuery = useCompletedSessionsCount(
    open && runtimeMode === "v2",
    workoutSessionId ?? null,
  );
  const milestones: MilestoneId[] = useMemo(
    () =>
      countQuery.data == null
        ? summary.records.length > 0
          ? ["personal_record"]
          : []
        : milestonesForSession({
            completedSessions: countQuery.data,
            activityStreak: activity.activityStreak,
            recordCount: summary.records.length,
          }),
    [activity.activityStreak, countQuery.data, summary.records.length],
  );
  const coachText = finishCoachMessage({
    name: identity.name,
    female,
    partial: sessionPartial,
    improvedVsLast: summary.improvedVsLast,
    records: summary.records.length,
  });

  useEffect(
    () => () => {
      if (card) URL.revokeObjectURL(card.url);
    },
    [card],
  );

  const journey = (identity.goalId && JOURNEY_BY_GOAL[identity.goalId]) || "رحلتي مع MAAKFIT";
  const who = identity.name ? `${identity.name} | ${journey}` : journey;
  const quote = QUOTES[(countQuery.data ?? 0) % QUOTES.length];

  const sessionCard = (): AchievementCardInput => {
    const stats = [
      { value: String(meta.durationMin), label: "دقيقة تدريب" },
      { value: String(summary.setsDone), label: "جولة منفذة" },
      { value: `${exercisesDone}/${exercises.length}`, label: "تمارين مكتملة" },
    ];
    if (summary.records.length > 0) {
      stats.push({
        value: String(summary.records.length),
        label: summary.records.length === 1 ? "رقم قياسي جديد" : "أرقام قياسية جديدة",
      });
    } else if (waterMl > 0) {
      stats.push({ value: `${(waterMl / 1000).toFixed(1)}`, label: "لتر ماء" });
    }
    return {
      kicker: "Workout Complete",
      title: sessionPartial ? "خطوة جديدة" : "انتصار جديد",
      subtitle: who,
      stats,
      quote,
      logoSrc: appLogo,
    };
  };

  const milestoneCard = (id: MilestoneId): AchievementCardInput => ({
    kicker: "Milestone Unlocked",
    title: MILESTONE_CARDS[id].title,
    subtitle: identity.name
      ? `${identity.name} | ${MILESTONE_CARDS[id].subtitle}`
      : MILESTONE_CARDS[id].subtitle,
    stats: [
      {
        value: String(countQuery.data ?? exercisesDone),
        label: countQuery.data ? "حصة مكتملة" : "تمارين",
      },
      { value: String(summary.setsDone), label: "جولة اليوم" },
    ],
    quote,
    logoSrc: appLogo,
  });

  const openCard = async (input: AchievementCardInput, name: string) => {
    setCardBusy(true);
    try {
      const blob = await renderAchievementCard(input);
      setCard({ url: URL.createObjectURL(blob), blob, name });
    } finally {
      setCardBusy(false);
    }
  };

  const stat = (value: string, label: string) => (
    <div className="rounded-2xl bg-white/[0.06] p-3 ring-1 ring-white/10">
      <p
        className="text-[22px] font-black leading-none tabular-nums"
        style={{ color: TRAINING_ORANGE }}
      >
        {value}
      </p>
      <p className="mt-1.5 text-[11px] font-bold text-white/70">{label}</p>
    </div>
  );

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[90] overflow-y-auto text-white"
          style={{ backgroundColor: TRAINING_DARK }}
          dir="rtl"
        >
          <div className="mx-auto flex min-h-full max-w-sm flex-col px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1.25rem,env(safe-area-inset-top))]">
            <div className="flex items-center justify-center gap-2" dir="ltr">
              <img src={appLogo} alt="" width={36} height={24} className="h-6 w-auto" />
              <span className="text-sm font-black tracking-[0.18em]">MAAKFIT</span>
            </div>

            <motion.div
              className="mx-auto mt-6 grid h-24 w-24 place-items-center rounded-full"
              style={{
                background: `radial-gradient(circle, ${TRAINING_ORANGE}55, transparent 70%)`,
              }}
              initial={reduceMotion ? false : { scale: 0.5, opacity: 0, rotate: -12 }}
              animate={{ scale: 1, opacity: 1, rotate: 0 }}
              transition={{ type: "spring", stiffness: 260, damping: 16, delay: 0.1 }}
            >
              <Trophy className="h-12 w-12" style={{ color: TRAINING_ORANGE }} strokeWidth={1.8} />
            </motion.div>

            <motion.div
              className="mt-4 text-center"
              initial={reduceMotion ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.25 }}
            >
              <p
                className="text-[11px] font-black tracking-[0.22em]"
                style={{ color: TRAINING_ORANGE }}
                dir="ltr"
              >
                WORKOUT COMPLETE
              </p>
              <h2 className="mt-2 text-[26px] font-black leading-tight">
                {sessionPartial
                  ? `حفظنا ما أنجزته${identity.name ? ` يا ${identity.name}` : ""}`
                  : `${female ? "أحسنتِ" : "أحسنت"}${identity.name ? ` يا ${identity.name}` : ""}!`}
              </h2>
            </motion.div>

            <motion.div
              className="mt-5 grid grid-cols-2 gap-2 text-center"
              initial={reduceMotion ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.35 }}
            >
              {stat(String(meta.durationMin), "دقيقة تدريب")}
              {stat(`${exercisesDone}/${exercises.length}`, "تمارين مكتملة")}
              {stat(String(summary.setsDone), "جولة منفذة")}
              {stat(waterMl > 0 ? `${waterMl}` : "—", "مل ماء أثناء الحصة")}
            </motion.div>

            {summary.records.length > 0 || summary.improvedVsLast > 0 ? (
              <div className="mt-3 rounded-2xl bg-white/[0.06] p-3 ring-1 ring-white/10">
                {summary.records.length > 0 ? (
                  <>
                    <p
                      className="flex items-center gap-1.5 text-[12px] font-black"
                      style={{ color: TRAINING_ORANGE }}
                    >
                      <Award className="h-4 w-4" />
                      {plural(
                        summary.records.length,
                        "رقم قياسي شخصي جديد",
                        "رقمان قياسيان جديدان",
                        "أرقام قياسية جديدة",
                        "رقماً قياسياً جديداً",
                      )}
                    </p>
                    <ul className="mt-1.5 space-y-1 text-[12px] font-bold text-white/85">
                      {summary.records.slice(0, 4).map((record) => (
                        <li key={record.exerciseName}>
                          {record.exerciseName}: {record.label}
                        </li>
                      ))}
                    </ul>
                  </>
                ) : null}
                {summary.improvedVsLast > 0 ? (
                  <p className="mt-1.5 text-[12px] font-bold text-white/75">
                    تحسّن في{" "}
                    {plural(summary.improvedVsLast, "تمرين واحد", "تمرينين", "تمارين", "تمريناً")}{" "}
                    مقارنة بحصتك السابقة
                  </p>
                ) : null}
              </div>
            ) : null}

            <div className="mt-3 flex items-start gap-2.5 rounded-2xl bg-white/[0.06] p-3 text-right ring-1 ring-white/10">
              <img
                src={coachAvatar}
                alt="الكوتش حكيم"
                width={40}
                height={40}
                className="size-10 shrink-0 rounded-full object-cover"
              />
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-black text-white/60">الكوتش حكيم</p>
                <p className="mt-0.5 text-[13px] font-bold leading-relaxed">{coachText}</p>
              </div>
            </div>

            {milestones.length > 0 ? (
              <div className="mt-3 space-y-2">
                {milestones.map((id) => (
                  <button
                    key={id}
                    type="button"
                    disabled={cardBusy}
                    onClick={() => void openCard(milestoneCard(id), `maakfit-${id}.png`)}
                    className="flex w-full items-center gap-3 rounded-2xl p-3 text-right ring-1"
                    style={{
                      backgroundColor: `${TRAINING_ORANGE}1f`,
                      borderColor: TRAINING_ORANGE,
                    }}
                  >
                    <Award className="h-6 w-6 shrink-0" style={{ color: TRAINING_ORANGE }} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] font-black">
                        {MILESTONE_CARDS[id].title}
                      </span>
                      <span className="block text-[11px] font-bold text-white/65">
                        بطاقة إنجاز جديدة · {MILESTONE_CARDS[id].subtitle}
                      </span>
                    </span>
                    <Share2 className="h-4 w-4 text-white/70" />
                  </button>
                ))}
              </div>
            ) : null}

            {showFreeConversion && !dismissConversion ? (
              <div className="mt-4 rounded-2xl bg-white p-1 text-right text-foreground">
                <TrainingFreeConversionPanel
                  remainingExerciseCount={Math.max(0, exercises.length - exercisesDone)}
                  onLater={() => setDismissConversion(true)}
                />
              </div>
            ) : null}

            <div className="mt-auto space-y-2 pt-5">
              <button
                type="button"
                disabled={cardBusy}
                onClick={() => void openCard(sessionCard(), "maakfit-workout.png")}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl text-sm font-black text-white disabled:opacity-60"
                style={{ backgroundColor: TRAINING_ORANGE }}
              >
                <Share2 className="h-4 w-4" />
                {cardBusy ? "جاري تجهيز البطاقة…" : "شارك إنجازك مع أصدقائك"}
              </button>
              {water ? (
                <button
                  type="button"
                  onClick={() => void water.registerWater(250)}
                  className="flex h-11 w-full items-center justify-center gap-1.5 rounded-2xl bg-white/[0.08] text-[13px] font-bold text-white"
                >
                  <Droplets className="h-4 w-4 text-sky-300" />
                  اشرب كوب ماء الآن (+250 مل)
                </button>
              ) : null}
              <div className="grid grid-cols-2 gap-2">
                <Link
                  to="/app/program/workout/history"
                  className="flex h-11 items-center justify-center gap-1.5 rounded-2xl bg-white/[0.08] text-[12px] font-bold text-white"
                >
                  <History className="h-4 w-4" />
                  سجل الحصص
                </Link>
                <Link
                  to="/app/program/workout"
                  onClick={resetSession}
                  className="flex h-11 items-center justify-center rounded-2xl bg-white text-[12px] font-black"
                  style={{ color: TRAINING_DARK }}
                >
                  العودة إلى التمارين
                </Link>
              </div>
            </div>
          </div>

          <AnimatePresence>
            {card ? (
              <motion.div
                key="card"
                className="fixed inset-0 z-[95] flex flex-col items-center justify-center gap-3 bg-black/80 px-6 backdrop-blur-md"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
              >
                <button
                  type="button"
                  aria-label="إغلاق"
                  onClick={() => setCard(null)}
                  className="absolute end-4 top-[max(1rem,env(safe-area-inset-top))] grid h-10 w-10 place-items-center rounded-full bg-white/10"
                >
                  <X className="h-5 w-5" />
                </button>
                <motion.img
                  src={card.url}
                  alt="بطاقة الإنجاز"
                  data-allow-media-save
                  className="max-h-[68dvh] w-auto rounded-3xl shadow-2xl"
                  initial={reduceMotion ? false : { scale: 0.9, y: 16 }}
                  animate={{ scale: 1, y: 0 }}
                  transition={{ type: "spring", stiffness: 260, damping: 22 }}
                />
                <button
                  type="button"
                  onClick={() => void shareAchievementCard(card.blob, card.name)}
                  className="flex h-12 w-full max-w-xs items-center justify-center gap-2 rounded-2xl text-sm font-black text-white"
                  style={{ backgroundColor: TRAINING_ORANGE }}
                >
                  <Share2 className="h-4 w-4" />
                  شارك إنجازك مع أصدقائك
                </button>
                <button
                  type="button"
                  onClick={() => downloadAchievementCard(card.blob, card.name)}
                  className="text-[12px] font-bold text-white/75 underline underline-offset-4"
                >
                  حفظ الصورة
                </button>
              </motion.div>
            ) : null}
          </AnimatePresence>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
