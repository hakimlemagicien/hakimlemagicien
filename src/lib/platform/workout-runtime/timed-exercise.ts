/**
 * Timed exercises (Training V2, 2026-12-07). Programs store warm-ups, treadmill walks,
 * holds and cardio with a time label in the reps field ("5 min", "30-45 sec"), and
 * some catalog rows have no prescription_mode. Before this, "5 min" was read as reps,
 * so the treadmill showed reps and weight. These helpers read the time from the label.
 */

export type TimedVolume = { minSeconds: number; maxSeconds: number };

const UNIT_SECONDS: Record<string, number> = {
  s: 1,
  sec: 1,
  secs: 1,
  second: 1,
  seconds: 1,
  ث: 1,
  ثانية: 1,
  ثوان: 1,
  ثواني: 1,
  m: 60,
  min: 60,
  mins: 60,
  minute: 60,
  minutes: 60,
  د: 60,
  دقيقة: 60,
  دقائق: 60,
};

/** "5 min" → 300–300 s; "30-45 sec" → 30–45 s; "8-12" → null (reps). */
export function parseTimedVolume(label: string | null | undefined): TimedVolume | null {
  if (!label) return null;
  const text = label
    .trim()
    .toLowerCase()
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
  const match = text.match(
    /^(\d+(?:[.,]\d+)?)\s*(?:[-–—]|to|إلى)?\s*(\d+(?:[.,]\d+)?)?\s*([a-z؀-ۿ]+)\.?$/,
  );
  if (!match) return null;
  const factor = UNIT_SECONDS[match[3]];
  if (!factor) return null;
  const first = Number(match[1].replace(",", "."));
  const second = match[2] ? Number(match[2].replace(",", ".")) : first;
  if (!Number.isFinite(first) || !Number.isFinite(second) || first <= 0) return null;
  const a = Math.round(first * factor);
  const b = Math.round(second * factor);
  return { minSeconds: Math.min(a, b), maxSeconds: Math.max(a, b) };
}

export function isTimedPrescription(input: {
  prescriptionMode?: string | null;
  reps?: string | null;
  durationSeconds?: number | null;
}): boolean {
  if (input.prescriptionMode === "DURATION" || input.prescriptionMode === "INTERVAL") return true;
  if (parseTimedVolume(input.reps)) return true;
  return Boolean(input.durationSeconds && !input.reps);
}

/** Target seconds for the timer: top of the range, else the stored duration, else 30 s. */
export function timedTargetSeconds(input: {
  reps?: string | null;
  durationSeconds?: number | null;
  prescribedMax?: number | null;
}): number {
  const parsed = parseTimedVolume(input.reps);
  return parsed?.maxSeconds ?? input.prescribedMax ?? input.durationSeconds ?? 30;
}

/** 300 → "5:00", 45 → "0:45". */
export function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

/** Arabic duration label: 300 → "5 د", 90 → "1:30 د", 45 → "45 ث", range → "30–45 ث". */
export function formatDurationAr(minSeconds: number, maxSeconds = minSeconds): string {
  const one = (value: number) => {
    if (value >= 60) return value % 60 === 0 ? `${value / 60}` : formatClock(value);
    return `${value}`;
  };
  const unit = maxSeconds >= 60 ? "د" : "ث";
  if (minSeconds === maxSeconds) return `${one(maxSeconds)} ${unit}`;
  return `${one(minSeconds)}–${one(maxSeconds)} ${unit}`;
}
