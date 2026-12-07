import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { useLocation, useNavigate } from "@tanstack/react-router";
import {
  hydrateWorkoutRest,
  setWorkoutMode,
  useWorkoutMode,
} from "@/lib/platform/workout-runtime/workout-mode";
import { formatClock } from "@/lib/platform/workout-runtime/timed-exercise";
import { countdownHaptic, speakCountdown } from "@/lib/platform/workout-runtime/workout-voice";
import { TRAINING_DARK, TRAINING_ORANGE } from "./CountdownRing";

const PLAYER_PATH = "/app/program/workout/exercise";
const SIZE = 64;
const STROKE = 5;

/**
 * Floating round rest timer (Training V2 phase 08): a small dark circle with the orange
 * ring on the side of the screen, shown when the client minimized the rest or browses
 * another page. When the rest ends away from the session it says so (sound + vibration)
 * without forcing the client off the page; a tap returns to the session.
 */
export function WorkoutRestPill() {
  const mode = useWorkoutMode();
  const location = useLocation();
  const navigate = useNavigate();
  const [now, setNow] = useState(() => Date.now());
  const alertedRef = useRef<string | null>(null);
  const rest = mode.rest ?? null;
  const onPlayer = location.pathname.startsWith(PLAYER_PATH);
  const visible = Boolean(rest) && (mode.minimized || !onPlayer);

  // After a reload the account id is known only once auth is restored.
  useEffect(() => {
    hydrateWorkoutRest();
    const id = window.setTimeout(hydrateWorkoutRest, 1500);
    return () => window.clearTimeout(id);
  }, [location.pathname]);

  useEffect(() => {
    if (!visible) return undefined;
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [visible]);

  const left = rest ? Math.max(0, Math.ceil((Date.parse(rest.endsAt) - now) / 1000)) : 0;
  const total = rest?.totalSeconds || 1;
  const finished = Boolean(rest) && left <= 0;

  // Away from the session when the rest ends: one alert, no forced navigation.
  useEffect(() => {
    if (!visible || !finished || !rest || onPlayer) return;
    if (alertedRef.current === rest.endsAt) return;
    alertedRef.current = rest.endsAt;
    speakCountdown("go");
    countdownHaptic();
  }, [finished, onPlayer, rest, visible]);

  const reopen = () => {
    setWorkoutMode({ minimized: false });
    if (!onPlayer) {
      void navigate({
        to: PLAYER_PATH,
        search: rest?.day ? ({ day: rest.day } as never) : ({} as never),
      });
    }
  };

  if (typeof document === "undefined") return null;
  const radius = (SIZE - STROKE) / 2;
  const circumference = 2 * Math.PI * radius;
  const used = Math.min(1, Math.max(0, (total - left) / total));

  // Portal: the shell's overlay layer sits under the page content in the stacking order.
  return createPortal(
    <AnimatePresence>
      {visible && rest ? (
        <motion.button
          key="rest-orb"
          type="button"
          onClick={reopen}
          className="fixed left-3 z-[65] grid place-items-center rounded-full shadow-[0_10px_24px_-10px_rgba(0,0,0,0.55)]"
          style={{
            width: SIZE,
            height: SIZE,
            bottom: "calc(var(--platform-nav-h, 64px) + env(safe-area-inset-bottom) + 96px)",
            backgroundColor: TRAINING_DARK,
          }}
          initial={{ opacity: 0, scale: 0.4 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.4 }}
          transition={{ type: "spring", stiffness: 380, damping: 26 }}
          aria-label={finished ? "حان موعد الجولة — العودة إلى الحصة" : "العودة إلى الحصة"}
        >
          <svg
            className="absolute inset-0 -rotate-90"
            width={SIZE}
            height={SIZE}
            viewBox={`0 0 ${SIZE} ${SIZE}`}
            aria-hidden
          >
            <circle
              cx={SIZE / 2}
              cy={SIZE / 2}
              r={radius}
              fill="none"
              stroke="rgba(255,255,255,0.14)"
              strokeWidth={STROKE}
            />
            <circle
              cx={SIZE / 2}
              cy={SIZE / 2}
              r={radius}
              fill="none"
              stroke={TRAINING_ORANGE}
              strokeWidth={STROKE}
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={finished ? 0 : circumference * used}
              style={{ transition: "stroke-dashoffset 250ms linear" }}
            />
          </svg>
          <span
            className={`relative text-[14px] font-black tabular-nums text-white${finished ? " animate-pulse" : ""}`}
            style={finished ? { color: TRAINING_ORANGE } : undefined}
          >
            {finished ? "GO" : formatClock(left)}
          </span>
        </motion.button>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}
