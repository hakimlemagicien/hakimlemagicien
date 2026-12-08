import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Fingerprint, X } from "lucide-react";
import appLogo from "@/assets/app-logo.webp";
import { useSecondsCountdown } from "@/hooks/useSecondsCountdown";
import {
  countdownHaptic,
  primeWorkoutVoice,
  speakCountdown,
  wordForSecond,
} from "@/lib/platform/workout-runtime/workout-voice";
import { TRAINING_DARK, TRAINING_ORANGE } from "./CountdownRing";

const HOLD_MS = 1200;
const COUNT_FROM = 5;
const RING = 2 * Math.PI * 92;

type Props = {
  /** Coach message for this client (null while loading). */
  message: string | null;
  name: string | null;
  firstExerciseName: string;
  onDone: () => void;
  onCancel: () => void;
};

/**
 * Session start (owner spec 2026-12-09): dark intro with a coach message and «هل أنت مستعد؟»,
 * a fingerprint to press and hold; when the hold completes, the fingerprint ring turns into
 * the countdown ring (5 · 4 · 3 · 2 · 1 · انطلق) and the session opens directly.
 */
export function WorkoutStartGate({ message, name, firstExerciseName, onDone, onCancel }: Props) {
  const reduceMotion = useReducedMotion();
  const [stage, setStage] = useState<"ready" | "count" | "go">("ready");
  const [hold, setHold] = useState(0);
  const startRef = useRef<number | null>(null);
  const frameRef = useRef<number | null>(null);

  const stopHold = useCallback(() => {
    if (frameRef.current) cancelAnimationFrame(frameRef.current);
    frameRef.current = null;
    startRef.current = null;
  }, []);
  useEffect(() => stopHold, [stopHold]);

  const tick = useCallback(() => {
    if (startRef.current == null) return;
    const value = Math.min(1, (performance.now() - startRef.current) / HOLD_MS);
    setHold(value);
    if (value >= 1) {
      stopHold();
      if (typeof navigator !== "undefined") navigator.vibrate?.([30, 40, 60]);
      setStage("count");
      return;
    }
    frameRef.current = requestAnimationFrame(tick);
  }, [stopHold]);

  const press = () => {
    if (stage !== "ready") return;
    primeWorkoutVoice();
    startRef.current = performance.now();
    frameRef.current = requestAnimationFrame(tick);
  };
  const release = () => {
    if (stage !== "ready") return;
    stopHold();
    setHold(0);
  };

  const left = useSecondsCountdown(
    COUNT_FROM,
    stage === "count",
    (second) => {
      const word = wordForSecond(second);
      countdownHaptic();
      if (word) speakCountdown(word);
    },
    () => {
      setStage("go");
      speakCountdown("goNow");
    },
  );

  useEffect(() => {
    if (stage !== "go") return undefined;
    const id = window.setTimeout(onDone, 750);
    return () => window.clearTimeout(id);
  }, [onDone, stage]);

  const ringProgress =
    stage === "ready" ? hold : stage === "go" ? 1 : (COUNT_FROM - left + 1) / COUNT_FROM;

  return (
    <motion.div
      className="fixed inset-0 z-[80] flex flex-col items-center justify-between px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1.25rem,env(safe-area-inset-top))] text-white"
      style={{ backgroundColor: TRAINING_DARK }}
      dir="rtl"
      role="dialog"
      aria-label="بداية الحصة"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 1.05 }}
      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
    >
      <div className="flex w-full items-center justify-between">
        <button
          type="button"
          onClick={onCancel}
          aria-label="إلغاء"
          className="grid h-10 w-10 place-items-center rounded-full bg-white/8 text-white/70 active:scale-95"
        >
          <X className="h-5 w-5" />
        </button>
        <div className="flex items-center gap-2" dir="ltr">
          <img src={appLogo} alt="" width={36} height={24} className="h-6 w-auto" />
          <span className="text-sm font-black tracking-[0.18em]">MAAKFIT</span>
        </div>
        <div className="h-10 w-10" />
      </div>

      <div className="min-h-[7.5rem] max-w-[21rem] text-center">
        <AnimatePresence mode="wait">
          {stage === "ready" ? (
            <motion.div
              key="ready-copy"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12, filter: "blur(6px)" }}
              transition={{ duration: 0.4 }}
            >
              <p className="text-[26px] font-black leading-tight">
                هل أنت مستعد{name ? ` يا ${name}` : ""}؟
              </p>
              <motion.p
                className="mt-3 text-[15px] font-bold leading-relaxed text-white/75"
                initial={{ opacity: 0 }}
                animate={{ opacity: message ? 1 : 0 }}
                transition={{ duration: 0.4, delay: 0.2 }}
              >
                {message}
              </motion.p>
            </motion.div>
          ) : (
            <motion.div
              key="count-copy"
              initial={{ opacity: 0, y: 12, filter: "blur(6px)" }}
              animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              transition={{ duration: 0.45 }}
            >
              <p className="text-[22px] font-black leading-tight">
                {stage === "go" ? "انطلق الآن! 🔥" : "ركّز… الحصة تبدأ"}
              </p>
              <p className="mt-2 text-[13px] font-bold text-white/60">
                التمرين الأول · {firstExerciseName}
              </p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="relative grid place-items-center">
        {/* soft glow pulses while the client holds, then bursts into the countdown */}
        <motion.span
          aria-hidden
          className="absolute h-[220px] w-[220px] rounded-full"
          style={{
            background: `radial-gradient(circle, ${TRAINING_ORANGE}55 0%, transparent 70%)`,
          }}
          animate={
            reduceMotion
              ? { opacity: 0.4 }
              : stage === "ready"
                ? { scale: 0.85 + hold * 0.35, opacity: 0.25 + hold * 0.6 }
                : { scale: [1.2, 1.6, 1.2], opacity: [0.5, 0.15, 0.5] }
          }
          transition={stage === "ready" ? { duration: 0.1 } : { duration: 1, repeat: Infinity }}
        />
        <svg width="212" height="212" viewBox="0 0 212 212" className="-rotate-90" aria-hidden>
          <circle
            cx="106"
            cy="106"
            r="92"
            fill="none"
            stroke="rgba(255,255,255,0.12)"
            strokeWidth="10"
          />
          <motion.circle
            cx="106"
            cy="106"
            r="92"
            fill="none"
            stroke={TRAINING_ORANGE}
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={RING}
            initial={false}
            animate={{ strokeDashoffset: RING * (1 - ringProgress) }}
            transition={stage === "ready" ? { duration: 0.05 } : { duration: 0.5, ease: "easeOut" }}
          />
        </svg>
        <div className="absolute inset-0 grid place-items-center">
          <AnimatePresence mode="wait">
            {stage === "ready" ? (
              <motion.button
                key="print"
                type="button"
                aria-label="اضغط مطولاً للبدء"
                onPointerDown={press}
                onPointerUp={release}
                onPointerLeave={release}
                onPointerCancel={release}
                onContextMenu={(event) => event.preventDefault()}
                className="grid h-[156px] w-[156px] select-none place-items-center rounded-full bg-white/[0.06] [touch-action:none]"
                style={{ WebkitTouchCallout: "none", WebkitTapHighlightColor: "transparent" }}
                initial={{ scale: 0.8, opacity: 0 }}
                animate={{ scale: 1 - hold * 0.06, opacity: 1 }}
                exit={{ scale: 0.4, opacity: 0, rotate: 90, filter: "blur(8px)" }}
                transition={{ duration: 0.35 }}
              >
                <Fingerprint
                  className="h-[78px] w-[78px]"
                  strokeWidth={1.4}
                  style={{ color: hold > 0 ? TRAINING_ORANGE : "rgba(255,255,255,0.9)" }}
                />
              </motion.button>
            ) : stage === "count" ? (
              <motion.span
                key={`n-${left}`}
                className="text-[96px] font-black leading-none tabular-nums"
                initial={reduceMotion ? false : { scale: 1.6, opacity: 0, filter: "blur(10px)" }}
                animate={{ scale: 1, opacity: 1, filter: "blur(0px)" }}
                exit={{ scale: 0.6, opacity: 0 }}
                transition={{ duration: 0.3, ease: "easeOut" }}
              >
                {left}
              </motion.span>
            ) : (
              <motion.span
                key="go"
                className="text-[38px] font-black"
                style={{ color: TRAINING_ORANGE }}
                initial={{ scale: 0.5, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: "spring", stiffness: 380, damping: 16 }}
              >
                انطلق!
              </motion.span>
            )}
          </AnimatePresence>
        </div>
      </div>

      <div className="h-12 text-center">
        <AnimatePresence>
          {stage === "ready" ? (
            <motion.p
              key="hint"
              className="text-[13px] font-black text-white/80"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            >
              {hold > 0 ? "استمر بالضغط…" : "اضغط مطولاً على البصمة لتبدأ الآن"}
            </motion.p>
          ) : null}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}
