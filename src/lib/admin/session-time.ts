/**
 * Session editor time helpers (2026-12-06): tap-based duration for timed exercises and the full session
 * length the client sees on the card (saved as the day's estimated_minutes).
 */

export type TimeUnit = "sec" | "min";

/** «30-45 sec» → {value: 45, unit: "sec"} (upper end of a range); «10 min» → {value: 10, unit: "min"}. */
export function parseTimeLabel(label: string | null | undefined): { value: number; unit: TimeUnit } {
  const text = String(label ?? "").toLowerCase();
  const nums = (text.match(/\d+(\.\d+)?/g) ?? []).map(Number);
  const unit: TimeUnit = /min|د/.test(text) ? "min" : "sec";
  const value = nums.length ? Math.max(...nums) : unit === "min" ? 1 : 30;
  return { value, unit };
}

export const timeLabel = (value: number, unit: TimeUnit) => `${value} ${unit}`;

/** Seconds of work in one set of a timed label (a range counts as its middle). */
export function timeLabelSeconds(label: string | null | undefined): number {
  const text = String(label ?? "").toLowerCase();
  const nums = (text.match(/\d+(\.\d+)?/g) ?? []).map(Number);
  if (!nums.length) return 30;
  const avg = nums.length > 1 ? (nums[0]! + nums[1]!) / 2 : nums[0]!;
  return /min|د/.test(text) ? avg * 60 : avg;
}

/** Quick picks shown under the duration (tap instead of typing). */
export const TIME_PRESETS: Array<{ value: number; unit: TimeUnit; label: string }> = [
  { value: 20, unit: "sec", label: "20 ث" },
  { value: 30, unit: "sec", label: "30 ث" },
  { value: 45, unit: "sec", label: "45 ث" },
  { value: 60, unit: "sec", label: "60 ث" },
  { value: 2, unit: "min", label: "2 د" },
  { value: 5, unit: "min", label: "5 د" },
  { value: 10, unit: "min", label: "10 د" },
  { value: 15, unit: "min", label: "15 د" },
  { value: 20, unit: "min", label: "20 د" },
];

const SECONDS_PER_REP = 3;
/** Moving to the next exercise, setting up the machine / weights. */
const TRANSITION_SECONDS = 30;

export type TimedRow = {
  sets: number;
  reps_min: number | null;
  reps_max: number | null;
  reps_label: string | null;
  rest_seconds: number | null;
};

export function rowSeconds(r: TimedRow): number {
  const sets = Math.max(1, r.sets || 1);
  const work =
    r.reps_min != null
      ? ((r.reps_min + (r.reps_max ?? r.reps_min)) / 2) * SECONDS_PER_REP
      : timeLabelSeconds(r.reps_label);
  const rest = Math.max(0, r.rest_seconds ?? 0);
  return sets * (work + rest) + TRANSITION_SECONDS;
}

/** Whole session in minutes, as shown to the client («70 د»). 0 when empty. */
export function sessionMinutes(rows: TimedRow[]): number {
  if (!rows.length) return 0;
  return Math.max(1, Math.round(rows.reduce((sum, r) => sum + rowSeconds(r), 0) / 60));
}
