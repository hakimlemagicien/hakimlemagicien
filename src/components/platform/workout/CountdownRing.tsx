import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Training V2 orange / dark (owner spec 2026-12-07). */
export const TRAINING_ORANGE = "#EE7620";
export const TRAINING_DARK = "#18181A";

type CountdownRingProps = {
  /** 0..1 of the time already used; the orange arc shrinks as it grows. */
  progress: number;
  size: number;
  stroke?: number;
  trackClassName?: string;
  /** Smooth the arc between ticks (ms). */
  smoothMs?: number;
  className?: string;
  children?: ReactNode;
};

/** Circular countdown: orange arc that shrinks with time, content in the middle. */
export function CountdownRing({
  progress,
  size,
  stroke = 10,
  trackClassName = "text-white/12",
  smoothMs = 1000,
  className,
  children,
}: CountdownRingProps) {
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.min(1, Math.max(0, progress));
  return (
    <div
      className={cn("relative grid shrink-0 place-items-center", className)}
      style={{ width: size, height: size }}
    >
      <svg
        className="absolute inset-0 -rotate-90"
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        aria-hidden
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          className={trackClassName}
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={TRAINING_ORANGE}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * clamped}
          style={{ transition: `stroke-dashoffset ${smoothMs}ms linear` }}
        />
      </svg>
      <div className="relative grid place-items-center text-center">{children}</div>
    </div>
  );
}
