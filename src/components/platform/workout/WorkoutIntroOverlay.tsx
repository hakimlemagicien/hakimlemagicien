import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { X } from "lucide-react";
import appLogo from "@/assets/app-logo.webp";
import { useSecondsCountdown } from "@/hooks/useSecondsCountdown";
import {
  countdownHaptic,
  speakCountdown,
  wordForSecond,
} from "@/lib/platform/workout-runtime/workout-voice";
import { CountdownRing, TRAINING_DARK, TRAINING_ORANGE } from "./CountdownRing";

const INTRO_SECONDS = 5;

type WorkoutIntroOverlayProps = {
  /** One coach message for the whole intro (null while loading). */
  message: string | null;
  firstExerciseName: string;
  onDone: () => void;
  onCancel: () => void;
};

/**
 * Training V2 intro (owner spec 2026-12-07): full dark screen, MAAKFIT logo, one coach
 * message, 5-second ring countdown. 5 and 4 are visual; 3-2-1 are spoken with a light
 * vibration; at the end «انطلق الآن» and the first exercise is revealed.
 */
export function WorkoutIntroOverlay({
  message,
  firstExerciseName,
  onDone,
  onCancel,
}: WorkoutIntroOverlayProps) {
  const reduceMotion = useReducedMotion();
  const [finished, setFinished] = useState(false);
  const left = useSecondsCountdown(
    INTRO_SECONDS,
    !finished,
    (second) => {
      const word = wordForSecond(second);
      if (!word) return;
      speakCountdown(word);
      countdownHaptic();
    },
    () => {
      setFinished(true);
      speakCountdown("goNow");
    },
  );

  useEffect(() => {
    if (!finished) return undefined;
    const id = window.setTimeout(onDone, 750);
    return () => window.clearTimeout(id);
  }, [finished, onDone]);

  const progress = finished ? 1 : (INTRO_SECONDS - left + 1) / INTRO_SECONDS;

  return (
    <motion.div
      className="fixed inset-0 z-[80] flex flex-col items-center justify-between px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1.25rem,env(safe-area-inset-top))] text-white"
      style={{ backgroundColor: TRAINING_DARK }}
      dir="rtl"
      role="dialog"
      aria-label="بداية الحصة"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 1.04 }}
      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
    >
      <div className="flex w-full items-center justify-between">
        <button
          type="button"
          onClick={onCancel}
          aria-label="إلغاء"
          className="grid h-10 w-10 place-items-center rounded-full bg-white/8 text-white/70 transition-transform duration-[120ms] active:scale-95"
        >
          <X className="h-5 w-5" />
        </button>
        <div className="flex items-center gap-2" dir="ltr">
          <img src={appLogo} alt="" width={36} height={24} className="h-6 w-auto" />
          <span className="text-sm font-black tracking-[0.18em]">MAAKFIT</span>
        </div>
        <div className="h-10 w-10" />
      </div>

      <motion.p
        key={message ?? "loading"}
        className="min-h-[3.5rem] max-w-[20rem] text-center text-[20px] font-black leading-snug"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: message ? 1 : 0, y: 0 }}
        transition={{ duration: 0.45, delay: 0.15 }}
      >
        {message}
      </motion.p>

      <motion.div
        initial={reduceMotion ? false : { scale: 0.86, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
      >
        <CountdownRing progress={progress} size={232} stroke={12}>
          {finished ? (
            <motion.span
              className="text-[34px] font-black"
              style={{ color: TRAINING_ORANGE }}
              initial={{ scale: 0.7, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ duration: 0.3 }}
            >
              انطلق!
            </motion.span>
          ) : (
            <motion.span
              key={left}
              className="text-[96px] font-black leading-none tabular-nums"
              initial={reduceMotion ? false : { scale: 1.25, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ duration: 0.28, ease: "easeOut" }}
            >
              {left}
            </motion.span>
          )}
        </CountdownRing>
      </motion.div>

      <div className="text-center">
        <p className="text-[12px] font-bold text-white/55">التمرين الأول</p>
        <p className="mt-1 text-[18px] font-black">{firstExerciseName}</p>
      </div>

      <button
        type="button"
        onClick={() => {
          if (finished) return;
          setFinished(true);
          speakCountdown("goNow");
        }}
        className="h-12 w-full max-w-[20rem] rounded-2xl bg-white/10 text-sm font-black text-white transition-transform duration-[120ms] active:scale-[0.97]"
      >
        تخطي العد
      </button>
    </motion.div>
  );
}
