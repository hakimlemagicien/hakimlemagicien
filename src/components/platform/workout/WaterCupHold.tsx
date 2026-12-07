import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check } from "lucide-react";
import { useWaterOptional } from "@/components/platform/water/WaterContext";
import { addSessionWater } from "@/lib/platform/workout-runtime/session-water";

const HOLD_MS = 850;
const GLASS_ML = 250;

/**
 * Interactive water cup in the rest card (Training V2, 2026-12-07): press and hold, the
 * glass fills; when full one glass is logged (the water context plays the soft drop
 * sound and updates the daily goal). Release early and it drains back — nothing logged.
 */
export function WaterCupHold() {
  const water = useWaterOptional();
  const [fill, setFill] = useState(0);
  const [done, setDone] = useState(false);
  const startRef = useRef<number | null>(null);
  const frameRef = useRef<number | null>(null);
  const lockedRef = useRef(false);

  const stop = useCallback(() => {
    if (frameRef.current) cancelAnimationFrame(frameRef.current);
    frameRef.current = null;
    startRef.current = null;
  }, []);

  useEffect(() => stop, [stop]);

  const complete = useCallback(async () => {
    lockedRef.current = true;
    setDone(true);
    if (typeof navigator !== "undefined") navigator.vibrate?.(30);
    const ok = water ? await water.registerWater(GLASS_ML) : false;
    if (ok) addSessionWater(GLASS_ML);
    window.setTimeout(() => {
      setDone(false);
      setFill(0);
      lockedRef.current = false;
    }, 1400);
  }, [water]);

  const tick = useCallback(() => {
    if (startRef.current == null) return;
    const progress = Math.min(1, (performance.now() - startRef.current) / HOLD_MS);
    setFill(progress);
    if (progress >= 1) {
      stop();
      void complete();
      return;
    }
    frameRef.current = requestAnimationFrame(tick);
  }, [complete, stop]);

  const press = () => {
    if (lockedRef.current || !water) return;
    startRef.current = performance.now();
    frameRef.current = requestAnimationFrame(tick);
  };

  const release = () => {
    if (lockedRef.current) return;
    stop();
    setFill(0);
  };

  if (!water) return null;
  const total = water.state.totalMl;
  const goal = water.state.goalMl;
  const level = 60 - 44 * fill; // svg y of the water surface

  return (
    <div className="flex flex-col items-center gap-1 select-none">
      <button
        type="button"
        aria-label="اضغط مطولاً لتسجيل كوب ماء"
        onPointerDown={press}
        onPointerUp={release}
        onPointerLeave={release}
        onPointerCancel={release}
        onContextMenu={(event) => event.preventDefault()}
        className="relative grid h-[68px] w-[68px] place-items-center rounded-2xl bg-sky-500/10 ring-1 ring-sky-500/25 [touch-action:none]"
        style={{ WebkitTouchCallout: "none" }}
      >
        <svg width="40" height="48" viewBox="0 0 40 64" aria-hidden>
          <defs>
            <clipPath id="cup-clip">
              <path d="M6 6 L34 6 L30 60 L10 60 Z" />
            </clipPath>
          </defs>
          <rect
            x="0"
            y={level}
            width="40"
            height="64"
            fill="#38bdf8"
            opacity="0.85"
            clipPath="url(#cup-clip)"
            style={{ transition: fill === 0 ? "y 0.25s ease-out" : "none" }}
          />
          <path
            d="M6 6 L34 6 L30 60 L10 60 Z"
            fill="none"
            stroke="#0284c7"
            strokeWidth="3"
            strokeLinejoin="round"
          />
        </svg>
        <AnimatePresence>
          {done ? (
            <motion.span
              key="ok"
              className="absolute -end-1 -top-1 grid h-6 w-6 place-items-center rounded-full bg-sky-500 text-white"
              initial={{ scale: 0.4, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ type: "spring", stiffness: 420, damping: 18 }}
            >
              <Check className="h-3.5 w-3.5" strokeWidth={3} />
            </motion.span>
          ) : null}
        </AnimatePresence>
      </button>
      <p className="text-[10px] font-bold text-muted-foreground" aria-live="polite">
        {done
          ? `+${GLASS_ML} مل · ${Math.round(total / 100) / 10} من ${Math.round(goal / 100) / 10} لتر`
          : "اضغط مطولاً على الكوب عندما تشرب"}
      </p>
    </div>
  );
}
