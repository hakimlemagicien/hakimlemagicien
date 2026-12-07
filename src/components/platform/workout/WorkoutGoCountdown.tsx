import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useSecondsCountdown } from "@/hooks/useSecondsCountdown";
import {
  countdownHaptic,
  speakCountdown,
  wordForSecond,
} from "@/lib/platform/workout-runtime/workout-voice";
import { CountdownRing, TRAINING_ORANGE } from "./CountdownRing";

type WorkoutGoCountdownProps = {
  open: boolean;
  /** «الجولة 2 من 3 · بنش دمبل» */
  label: string;
  onDone: () => void;
};

/** Short «ثلاثة، اثنان، واحد، انطلق» between sets (Training V2) on a glass blur. */
export function WorkoutGoCountdown({ open, label, onDone }: WorkoutGoCountdownProps) {
  return (
    <AnimatePresence>
      {open ? <GoCountdownBody key="go" label={label} onDone={onDone} /> : null}
    </AnimatePresence>
  );
}

function GoCountdownBody({ label, onDone }: { label: string; onDone: () => void }) {
  const [finished, setFinished] = useState(false);
  const left = useSecondsCountdown(
    3,
    !finished,
    (second) => {
      const word = wordForSecond(second);
      if (!word) return;
      speakCountdown(word);
      countdownHaptic();
    },
    () => {
      setFinished(true);
      speakCountdown("go");
    },
  );

  useEffect(() => {
    if (!finished) return undefined;
    const id = window.setTimeout(onDone, 550);
    return () => window.clearTimeout(id);
  }, [finished, onDone]);

  return (
    <motion.div
      className="fixed inset-0 z-[75] flex flex-col items-center justify-center gap-6 bg-black/45 px-6 text-white backdrop-blur-[10px]"
      dir="rtl"
      role="status"
      aria-live="assertive"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 1.03 }}
      transition={{ duration: 0.25 }}
    >
      <CountdownRing progress={finished ? 1 : (3 - left + 1) / 3} size={200} stroke={11}>
        {finished ? (
          <span className="text-[30px] font-black" style={{ color: TRAINING_ORANGE }}>
            انطلق!
          </span>
        ) : (
          <motion.span
            key={left}
            className="text-[84px] font-black leading-none tabular-nums"
            initial={{ scale: 1.25, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.25 }}
          >
            {left}
          </motion.span>
        )}
      </CountdownRing>
      <p className="max-w-[20rem] text-center text-[15px] font-black text-white/90">{label}</p>
      <button
        type="button"
        onClick={() => {
          if (finished) return;
          setFinished(true);
          speakCountdown("go");
        }}
        className="rounded-xl bg-white/12 px-4 py-2 text-[12px] font-bold text-white/85"
      >
        تخطي
      </button>
    </motion.div>
  );
}
