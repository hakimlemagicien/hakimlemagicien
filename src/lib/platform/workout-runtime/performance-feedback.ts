import { userScopedStorageKey } from "@/lib/platform/storage-owner";
/**
 * Coach Hakim's reaction after «حفظ المجموعة» (Training V2 phase 5, 2026-12-07).
 * The category comes only from what the client really logged (reps, load, time, effort,
 * pain) compared with the target and the previous set of the same exercise — never
 * praise for progress that did not happen. Messages live in coach_performance_messages
 * (100, editable in /admin/coach-messages) and are not repeated soon on the same phone.
 */
import type { ExerciseKindProfile } from "./exercise-kind";

export type PerformanceCategory =
  | "pain"
  | "failed"
  | "improved_weight"
  | "improved_reps"
  | "too_easy"
  | "bodyweight_easy"
  | "hard_ok"
  | "top_range"
  | "good"
  | "low_reps"
  | "improved_time"
  | "timed_more"
  | "timed_full"
  | "timed_short";

export const PERFORMANCE_CATEGORIES: { id: PerformanceCategory; label: string }[] = [
  { id: "improved_weight", label: "رفع الحمل" },
  { id: "improved_reps", label: "تكرارات أكثر" },
  { id: "top_range", label: "أعلى الهدف" },
  { id: "too_easy", label: "أسهل من المطلوب (أوزان)" },
  { id: "bodyweight_easy", label: "سهلة (وزن الجسم)" },
  { id: "good", label: "داخل الهدف" },
  { id: "hard_ok", label: "صعبة لكن مكتملة" },
  { id: "low_reps", label: "أقل من الهدف" },
  { id: "failed", label: "لم يستطع الإكمال" },
  { id: "pain", label: "ألم أو تنفيذ غير آمن" },
  { id: "improved_time", label: "مدة أطول من السابقة" },
  { id: "timed_more", label: "أكثر من المدة" },
  { id: "timed_full", label: "المدة كاملة" },
  { id: "timed_short", label: "أقل من المدة" },
];

export type LoggedSet = {
  reps?: number | null;
  weightKg?: number | null;
  durationSeconds?: number | null;
  effortV2?: string | null;
  skipped?: boolean;
};

export type PerformanceInput = {
  kind: Pick<ExerciseKindProfile, "measure" | "requiresLoad">;
  current: LoggedSet;
  /** Previous logged (not skipped) set of the same exercise in this session. */
  previous: LoggedSet | null;
  repsMin: number;
  repsMax: number;
  /** Shortest acceptable time and the programmed time, in seconds. */
  durationMin: number | null;
  durationTarget: number | null;
  safetyFlag: boolean;
};

export type PerformanceEvaluation = {
  category: PerformanceCategory;
  /** «+2 تكرار», «+2.5 كغ», «+15 ثانية» when there is a real gain. */
  delta: string | null;
};

const num = (value: number | null | undefined) => (typeof value === "number" ? value : 0);

export function evaluateSetPerformance(input: PerformanceInput): PerformanceEvaluation {
  const { current, previous, kind } = input;
  if (input.safetyFlag) return { category: "pain", delta: null };
  if (current.effortV2 === "FAILURE") return { category: "failed", delta: null };

  if (kind.measure === "time") {
    const done = num(current.durationSeconds);
    const target = num(input.durationTarget) || num(input.durationMin);
    const minimum = num(input.durationMin) || target;
    const before = previous && !previous.skipped ? num(previous.durationSeconds) : 0;
    if (target > 0 && done < minimum * 0.8) return { category: "timed_short", delta: null };
    if (before > 0 && done > before) {
      return { category: "improved_time", delta: `+${done - before} ثانية` };
    }
    if (target > 0 && done >= target * 1.1) {
      return { category: "timed_more", delta: `+${done - target} ثانية` };
    }
    return { category: "timed_full", delta: null };
  }

  const reps = num(current.reps);
  const weight = num(current.weightKg);
  if (reps < input.repsMin) return { category: "low_reps", delta: null };

  if (previous && !previous.skipped) {
    const prevReps = num(previous.reps);
    const prevWeight = num(previous.weightKg);
    if (kind.requiresLoad && prevWeight > 0 && weight > prevWeight) {
      const gain = Math.round((weight - prevWeight) * 10) / 10;
      return { category: "improved_weight", delta: `+${gain} كغ` };
    }
    if (prevReps > 0 && reps > prevReps && (!kind.requiresLoad || weight >= prevWeight)) {
      return { category: "improved_reps", delta: `+${reps - prevReps} تكرار` };
    }
  }

  if (current.effortV2 === "EASY" && reps >= input.repsMax) {
    return { category: kind.requiresLoad ? "too_easy" : "bodyweight_easy", delta: null };
  }
  if (current.effortV2 === "VERY_HARD") return { category: "hard_ok", delta: null };
  if (reps >= input.repsMax) return { category: "top_range", delta: null };
  return { category: "good", delta: null };
}

export type PerformanceMessage = {
  id: string;
  text: string;
  audience: "all" | "male" | "female";
  category: PerformanceCategory;
  requiresLoad: boolean;
};

/** «45 ثانية», «5 دقائق», «1:30 دقيقة». */
export function formatDurationWordsAr(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s} ثانية`;
  if (s % 60 === 0) {
    const m = s / 60;
    return m === 1 ? "دقيقة واحدة" : m === 2 ? "دقيقتين" : m <= 10 ? `${m} دقائق` : `${m} دقيقة`;
  }
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")} دقيقة`;
}

export function fillPerformanceMessage(
  text: string,
  values: {
    name: string | null;
    gender: "male" | "female" | null;
    reps: number | null;
    weightKg: number | null;
    durationSeconds: number | null;
    requiresLoad: boolean;
    delta: string | null;
  },
): string {
  const first = values.name?.trim().split(/\s+/)[0] ?? "";
  const weightPhrase =
    values.requiresLoad && values.weightKg && values.weightKg > 0
      ? `بوزن ${values.weightKg} كغ`
      : values.gender === "female"
        ? "بوزن جسمكِ"
        : "بوزن جسمك";
  let out = text
    .replaceAll("{reps}", String(values.reps ?? 0))
    .replaceAll("{weight}", String(values.weightKg ?? 0))
    .replaceAll("{weight_phrase}", weightPhrase)
    .replaceAll("{duration}", formatDurationWordsAr(values.durationSeconds ?? 0))
    .replaceAll("{delta}", values.delta ?? "");
  out = first
    ? out.replaceAll("{name}", first)
    : out.replaceAll(" يا {name}", "").replaceAll("{name}، ", "").replaceAll("{name}", "");
  return out
    .replace(/\s+([!؟.،)])/g, "$1")
    .replace(/\(\s*\)/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** Pick a message for the category, skipping recently shown ids (oldest first, then random). */
export function pickPerformanceMessage(
  library: PerformanceMessage[],
  evaluation: PerformanceEvaluation,
  options: {
    gender: "male" | "female" | null;
    requiresLoad: boolean;
    recentIds: string[];
    random?: () => number;
  },
): PerformanceMessage | null {
  const pool = library.filter(
    (message) =>
      message.category === evaluation.category &&
      (message.audience === "all" || message.audience === (options.gender ?? "male")) &&
      (!message.requiresLoad || options.requiresLoad),
  );
  if (pool.length === 0) return null;
  const random = options.random ?? Math.random;
  const unseen = pool.filter((message) => !options.recentIds.includes(message.id));
  if (unseen.length > 0) return unseen[Math.floor(random() * unseen.length)] ?? unseen[0];
  // All seen recently: take the one shown longest ago.
  const order = (id: string) => options.recentIds.indexOf(id);
  return [...pool].sort((a, b) => order(a.id) - order(b.id))[0];
}

const HISTORY_KEY_BASE = "hakim:coach-performance-history:v1";
const historyKey = () => userScopedStorageKey(HISTORY_KEY_BASE);
const HISTORY_SIZE = 40;

export function readPerformanceHistory(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(historyKey()) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
}

export function rememberPerformanceMessage(id: string) {
  if (typeof window === "undefined") return;
  const next = [...readPerformanceHistory().filter((item) => item !== id), id].slice(-HISTORY_SIZE);
  try {
    window.localStorage.setItem(historyKey(), JSON.stringify(next));
  } catch {
    // storage full / private mode — repeats are only less varied
  }
}
