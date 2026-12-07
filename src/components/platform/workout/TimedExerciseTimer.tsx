import { userScopedStorageKey } from "@/lib/platform/storage-owner";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import {
  countdownHaptic,
  speakCountdown,
  wordForSecond,
} from "@/lib/platform/workout-runtime/workout-voice";
import { formatClock } from "@/lib/platform/workout-runtime/timed-exercise";
import { CountdownRing, TRAINING_DARK, TRAINING_ORANGE } from "./CountdownRing";

export type ExerciseTimerStatus = "idle" | "running" | "paused" | "done";

export type ExerciseTimer = {
  status: ExerciseTimerStatus;
  targetSeconds: number;
  elapsedSeconds: number;
  start: () => void;
  pause: () => void;
  resume: () => void;
  reset: () => void;
};

/**
 * Timer for a timed exercise (Training V2). The client starts it when ready. In the last
 * three seconds: «ثلاثة، اثنان، واحد» then «توقف» with a light vibration, and onFinish
 * opens the report with the time done.
 */
type SavedTimer = {
  status: ExerciseTimerStatus;
  accumulatedMs: number;
  startedAt: number | null;
};

const timerStorageKey = (key: string) => userScopedStorageKey(`hakim:exercise-timer:v1:${key}`);

function readSavedTimer(key: string | undefined): SavedTimer | null {
  if (!key || typeof window === "undefined") return null;
  try {
    const value = JSON.parse(window.localStorage.getItem(timerStorageKey(key)) ?? "null");
    return value && typeof value.accumulatedMs === "number" ? (value as SavedTimer) : null;
  } catch {
    return null;
  }
}

/**
 * @param persistKey stable id of this exercise + set: the timer state survives a refresh,
 * a locked phone or leaving the app — running time keeps counting by the wall clock,
 * a paused timer stays paused (phase 10).
 */
export function useExerciseTimer(
  targetSeconds: number,
  resetKey: string,
  onFinish: (elapsedSeconds: number) => void,
  persistKey?: string,
): ExerciseTimer {
  const [status, setStatus] = useState<ExerciseTimerStatus>("idle");
  const [elapsedMs, setElapsedMs] = useState(0);
  const startedAtRef = useRef<number | null>(null);
  const accumulatedRef = useRef(0);
  const spokenRef = useRef<Set<number>>(new Set());
  const finishRef = useRef(onFinish);
  finishRef.current = onFinish;

  const reset = useCallback(() => {
    startedAtRef.current = null;
    accumulatedRef.current = 0;
    spokenRef.current = new Set();
    setElapsedMs(0);
    setStatus("idle");
  }, []);

  useEffect(() => {
    const saved = readSavedTimer(persistKey);
    if (saved && saved.status !== "idle" && saved.status !== "done") {
      accumulatedRef.current = saved.accumulatedMs;
      startedAtRef.current = saved.status === "running" ? saved.startedAt : null;
      spokenRef.current = new Set();
      setElapsedMs(
        saved.accumulatedMs +
          (saved.status === "running" && saved.startedAt ? Date.now() - saved.startedAt : 0),
      );
      setStatus(saved.status);
      return;
    }
    reset();
  }, [resetKey, reset, persistKey]);

  useEffect(() => {
    if (!persistKey || typeof window === "undefined") return;
    if (status === "idle" || status === "done") {
      window.localStorage.removeItem(timerStorageKey(persistKey));
      return;
    }
    window.localStorage.setItem(
      timerStorageKey(persistKey),
      JSON.stringify({
        status,
        accumulatedMs: accumulatedRef.current,
        startedAt: startedAtRef.current,
      } satisfies SavedTimer),
    );
  }, [persistKey, status]);

  useEffect(() => {
    if (status !== "running") return undefined;
    const tick = () => {
      const now = Date.now();
      const total =
        accumulatedRef.current + (startedAtRef.current ? now - startedAtRef.current : 0);
      setElapsedMs(total);
      const remaining = Math.ceil((targetSeconds * 1000 - total) / 1000);
      const word = wordForSecond(remaining);
      if (word && !spokenRef.current.has(remaining)) {
        spokenRef.current.add(remaining);
        speakCountdown(word);
        if (remaining === 1) countdownHaptic();
      }
      if (total >= targetSeconds * 1000) {
        accumulatedRef.current = targetSeconds * 1000;
        startedAtRef.current = null;
        setElapsedMs(targetSeconds * 1000);
        setStatus("done");
        speakCountdown("stop");
        countdownHaptic();
        finishRef.current(targetSeconds);
      }
    };
    tick();
    const id = window.setInterval(tick, 200);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [status, targetSeconds]);

  const start = useCallback(() => {
    accumulatedRef.current = 0;
    spokenRef.current = new Set();
    startedAtRef.current = Date.now();
    setElapsedMs(0);
    setStatus("running");
  }, []);

  const pause = useCallback(() => {
    if (startedAtRef.current) accumulatedRef.current += Date.now() - startedAtRef.current;
    startedAtRef.current = null;
    setElapsedMs(accumulatedRef.current);
    setStatus("paused");
  }, []);

  const resume = useCallback(() => {
    startedAtRef.current = Date.now();
    setStatus("running");
  }, []);

  return {
    status,
    targetSeconds,
    elapsedSeconds: Math.round(elapsedMs / 1000),
    start,
    pause,
    resume,
    reset,
  };
}

/** Round timer under the video for timed exercises. */
export function TimedExerciseTimer({ timer }: { timer: ExerciseTimer }) {
  const remaining = Math.max(0, timer.targetSeconds - timer.elapsedSeconds);
  const progress = timer.targetSeconds > 0 ? timer.elapsedSeconds / timer.targetSeconds : 0;
  const buttonBase =
    "inline-flex h-11 items-center justify-center gap-1.5 rounded-2xl px-4 text-[13px] font-black transition-transform duration-[120ms] active:scale-[0.97]";

  return (
    <section
      className="flex items-center gap-4 rounded-[24px] border border-border/60 bg-card px-4 py-3"
      aria-label="مؤقت التمرين"
    >
      <CountdownRing
        progress={progress}
        size={148}
        stroke={11}
        trackClassName="text-muted/70"
        smoothMs={timer.status === "running" ? 250 : 200}
      >
        <span
          className="text-[38px] font-black leading-none tabular-nums"
          style={{ color: TRAINING_DARK }}
          aria-live="polite"
        >
          {formatClock(remaining)}
        </span>
        <span className="mt-1 text-[10px] font-bold text-muted-foreground">
          {timer.status === "done" ? "انتهى" : timer.status === "idle" ? "المدة" : "متبقٍ"}
        </span>
      </CountdownRing>

      <div className="flex min-w-0 flex-1 flex-col gap-2">
        {timer.status === "idle" ? (
          <button
            type="button"
            onClick={timer.start}
            className={buttonBase}
            style={{ backgroundColor: TRAINING_ORANGE, color: "#fff" }}
          >
            <Play className="h-4 w-4 fill-current" />
            ابدأ المؤقت
          </button>
        ) : null}
        {timer.status === "running" ? (
          <button
            type="button"
            onClick={timer.pause}
            className={`${buttonBase} bg-muted text-foreground`}
          >
            <Pause className="h-4 w-4" />
            إيقاف مؤقت
          </button>
        ) : null}
        {timer.status === "paused" ? (
          <button
            type="button"
            onClick={timer.resume}
            className={buttonBase}
            style={{ backgroundColor: TRAINING_ORANGE, color: "#fff" }}
          >
            <Play className="h-4 w-4 fill-current" />
            استئناف
          </button>
        ) : null}
        {timer.status !== "idle" ? (
          <button
            type="button"
            onClick={timer.reset}
            className={`${buttonBase} border border-border/60 bg-background text-foreground`}
          >
            <RotateCcw className="h-4 w-4" />
            إعادة الضبط
          </button>
        ) : (
          <p className="text-center text-[11px] font-medium leading-relaxed text-muted-foreground">
            ابدأ المؤقت عندما تكون جاهزاً للحركة
          </p>
        )}
      </div>
    </section>
  );
}
