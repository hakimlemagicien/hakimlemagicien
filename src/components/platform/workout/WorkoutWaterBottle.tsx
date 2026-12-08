import { useCallback, useEffect, useId, useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Minus } from "lucide-react";
import type { WorkoutPlayerState } from "@/hooks/useWorkoutPlayer";
import { useWaterOptional } from "@/components/platform/water/WaterContext";
import { WATER_CHANGE_EVENT } from "@/lib/platform/water-storage";
import {
  addSessionWater,
  sessionWaterMl,
  subtractSessionWater,
} from "@/lib/platform/workout-runtime/session-water";
import {
  hydrationNudge,
  plannedSessionMinutes,
  SESSION_WATER_STEP_ML,
  sessionWaterTargetMl,
} from "@/lib/platform/workout-runtime/session-tools";

// Bottle body inside a 64×120 box (cap and neck above it).
const BODY_TOP = 34;
const BODY_BOTTOM = 114;

function formatMl(ml: number) {
  return ml >= 1000 ? `${(ml / 1000).toFixed(ml % 1000 === 0 ? 0 : 1)} ل` : `${ml} مل`;
}

/**
 * Water bottle in the rest card (2026-12-09). Full at the start of the session = the water
 * to drink during it; one tap logs a glass, the level drops with a soft wave and a "+250 مل"
 * appears by the bottle (no bottom toast). Behind the session's pace, the bottle shakes and a
 * short notice shows at most once every 10 minutes. Never changes the rest timer.
 */
export function WorkoutWaterBottle({ player }: { player: WorkoutPlayerState }) {
  const water = useWaterOptional();
  const reduceMotion = useReducedMotion();
  const clipId = useId().replace(/:/g, "");
  const startedAt = player.sessionStartedAt;
  const [sessionMl, setSessionMl] = useState(() => sessionWaterMl(startedAt));
  const [added, setAdded] = useState<number | null>(null);
  const [splash, setSplash] = useState(0);

  useEffect(() => {
    const sync = () => setSessionMl(sessionWaterMl(startedAt));
    sync();
    window.addEventListener(WATER_CHANGE_EVENT, sync);
    return () => window.removeEventListener(WATER_CHANGE_EVENT, sync);
  }, [startedAt]);

  const plannedMinutes = useMemo(() => plannedSessionMinutes(player.exercises), [player.exercises]);
  const dailyGoal = water?.state.goalMl ?? 0;
  const dailyTotal = water?.state.totalMl ?? 0;
  // Fixed once per session view so the bottle does not resize after each glass.
  const [targetMl] = useState(() =>
    sessionWaterTargetMl({ plannedMinutes, dailyGoalMl: dailyGoal, dailyTotalMl: dailyTotal, sessionMl }),
  );

  // Decided once per rest: shake while behind; the notice only when it is due.
  const restKey = player.restClock?.rest_started_at ?? "none";
  const [nudge, setNudge] = useState<ReturnType<typeof hydrationNudge> | null>(null);
  useEffect(() => {
    const now = Date.now();
    const next = hydrationNudge({
      sessionMl: sessionWaterMl(startedAt),
      targetMl,
      elapsedMs: startedAt ? now - Date.parse(startedAt) : 0,
      plannedMs: plannedMinutes * 60_000,
      dailyGoalReached: Boolean(water?.state.goalReached),
      lastNoticeAt: player.hydrationLastShownAt ? Date.parse(player.hydrationLastShownAt) : null,
      now,
    });
    setNudge(next);
    if (next.showNotice) player.markHydrationNotice();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per rest
  }, [restKey]);

  const logGlass = useCallback(async () => {
    if (!water) return;
    const ok = await water.registerWater(SESSION_WATER_STEP_ML);
    if (!ok) return;
    addSessionWater(SESSION_WATER_STEP_ML);
    setSessionMl(sessionWaterMl(startedAt));
    setAdded(SESSION_WATER_STEP_ML);
    setSplash((value) => value + 1);
    setNudge((value) => (value ? { ...value, behind: false, showNotice: false } : value));
    if (typeof navigator !== "undefined") navigator.vibrate?.(25);
  }, [startedAt, water]);

  const correct = useCallback(() => {
    if (!water || sessionMl <= 0) return;
    water.undoLastEntry();
    subtractSessionWater(SESSION_WATER_STEP_ML);
    setSessionMl(sessionWaterMl(startedAt));
    setAdded(-SESSION_WATER_STEP_ML);
  }, [sessionMl, startedAt, water]);

  useEffect(() => {
    if (added == null) return;
    const id = window.setTimeout(() => setAdded(null), 1600);
    return () => window.clearTimeout(id);
  }, [added]);

  if (!water) return null;

  const left = Math.max(0, targetMl - sessionMl);
  const share = targetMl > 0 ? left / targetMl : 0;
  const surfaceY = BODY_BOTTOM - (BODY_BOTTOM - BODY_TOP) * share;
  const reached = left <= 0;
  const shaking = Boolean(nudge?.behind) && !reduceMotion;

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-3 rounded-2xl bg-sky-500/[0.07] px-3 py-2.5 ring-1 ring-sky-500/15">
        <motion.button
          type="button"
          aria-label={`سجّل كوب ماء (${SESSION_WATER_STEP_ML} مل)`}
          onClick={() => void logGlass()}
          className="relative h-[104px] w-[56px] shrink-0 select-none [touch-action:manipulation]"
          whileTap={reduceMotion ? undefined : { scale: 0.93 }}
          animate={shaking ? { rotate: [0, -7, 6, -4, 3, 0] } : { rotate: 0 }}
          transition={
            shaking
              ? { duration: 0.7, ease: "easeInOut", repeat: Infinity, repeatDelay: 2.6 }
              : { duration: 0.2 }
          }
          style={{ WebkitTapHighlightColor: "transparent" }}
        >
          <svg viewBox="0 0 64 120" className="h-full w-full overflow-visible" aria-hidden>
            <defs>
              <clipPath id={`bottle-${clipId}`}>
                <path d="M22 22 h20 v6 c0 3 12 5 12 14 v62 a10 10 0 0 1 -10 10 h-24 a10 10 0 0 1 -10 -10 v-62 c0 -9 12 -11 12 -14 z" />
              </clipPath>
              <linearGradient id={`water-${clipId}`} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor="#7dd3fc" />
                <stop offset="100%" stopColor="#0ea5e9" />
              </linearGradient>
            </defs>
            {/* cap */}
            <rect x="21" y="8" width="22" height="12" rx="3" fill="#ee7620" />
            <rect x="21" y="16" width="22" height="3" fill="#000" opacity="0.12" />
            <g clipPath={`url(#bottle-${clipId})`}>
              <rect x="0" y="0" width="64" height="120" fill="#e0f2fe" opacity="0.55" />
              <motion.g
                initial={false}
                animate={{ y: surfaceY }}
                transition={{ type: "spring", stiffness: 60, damping: 14 }}
              >
                <motion.path
                  d="M-64 0 q8 -5 16 0 t16 0 t16 0 t16 0 t16 0 t16 0 t16 0 t16 0 v130 h-128 z"
                  fill={`url(#water-${clipId})`}
                  animate={reduceMotion ? undefined : { x: [0, 32] }}
                  transition={{ duration: 2.4, ease: "linear", repeat: Infinity }}
                />
              </motion.g>
              <AnimatePresence>
                {splash > 0 && !reduceMotion ? (
                  <motion.circle
                    key={splash}
                    cx="32"
                    cy={surfaceY}
                    r="4"
                    fill="none"
                    stroke="#ffffff"
                    strokeWidth="2"
                    initial={{ r: 3, opacity: 0.9 }}
                    animate={{ r: 22, opacity: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.7, ease: "easeOut" }}
                  />
                ) : null}
              </AnimatePresence>
            </g>
            <path
              d="M22 22 h20 v6 c0 3 12 5 12 14 v62 a10 10 0 0 1 -10 10 h-24 a10 10 0 0 1 -10 -10 v-62 c0 -9 12 -11 12 -14 z"
              fill="none"
              stroke="#0284c7"
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
            <path d="M16 50 v40" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity="0.6" />
          </svg>
          <AnimatePresence>
            {added != null ? (
              <motion.span
                key={`added-${splash}-${added}`}
                className="pointer-events-none absolute -top-3 left-1/2 whitespace-nowrap rounded-full bg-sky-500 px-2 py-0.5 text-[10px] font-black text-white"
                style={{ x: "-50%" }}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: -6 }}
                exit={{ opacity: 0, y: -16 }}
                transition={{ duration: 0.35 }}
              >
                {added > 0 ? `+${added} مل` : `${added} مل`}
              </motion.span>
            ) : null}
          </AnimatePresence>
        </motion.button>

        <div className="min-w-0 flex-1 text-right" aria-live="polite">
          <p className="text-[12px] font-black text-foreground">
            {reached ? "أحسنت! حققت ماء الحصة 💧" : "ماء الحصة"}
          </p>
          <p className="mt-0.5 text-[11px] font-bold text-sky-700 tabular-nums">
            شربت {formatMl(sessionMl)} من {formatMl(targetMl)}
          </p>
          <p className="text-[10px] font-medium text-muted-foreground">
            {reached ? "اشرب حسب حاجتك" : `متبقٍ ${formatMl(left)} · اضغط القنينة عندما تشرب`}
          </p>
          {sessionMl > 0 ? (
            <button
              type="button"
              onClick={correct}
              className="mt-1 inline-flex h-7 items-center gap-1 rounded-full bg-background/70 px-2.5 text-[10px] font-bold text-foreground/80 ring-1 ring-border/60 active:scale-95"
            >
              <Minus className="h-3 w-3" />
              تصحيح الكمية
            </button>
          ) : null}
        </div>
      </div>

      <AnimatePresence>
        {nudge?.showNotice && nudge.message ? (
          <motion.div
            key="hydration-notice"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 4 }}
            className="flex items-center justify-between gap-2 rounded-2xl border border-sky-200 bg-sky-50 px-3 py-2 text-right"
            role="status"
          >
            <p className="text-[11px] font-bold leading-relaxed text-sky-800">{nudge.message}</p>
            <button
              type="button"
              onClick={() => setNudge((value) => (value ? { ...value, showNotice: false } : value))}
              className="shrink-0 text-[10px] font-bold text-sky-700"
            >
              إغلاق
            </button>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
