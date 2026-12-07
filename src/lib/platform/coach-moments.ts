import { userScopedStorageKey } from "@/lib/platform/storage-owner";
/**
 * Coach Hakim's page messages (Training V2 phase 07, 2026-12-07). Pure selection logic:
 * the page tells its real state (condition), we pick one unseen message for it, keep the
 * same one for the rest of the day on that page, and avoid repeats across days.
 */
export type CoachAppContext = "exercise_library" | "nutrition" | "water" | "progress";

export type CoachAppMessage = {
  id: string;
  text: string;
  audience: "all" | "male" | "female";
  context: CoachAppContext;
  condition: string;
};

const HISTORY_KEY_BASE = "hakim:coach-moments-history:v1";
const DAY_KEY_BASE = "hakim:coach-moments-day:v1";
const HISTORY_SIZE = 60;

type DayChoices = Record<string, { id: string; dismissed?: boolean }>;

function today() {
  return new Date().toISOString().slice(0, 10);
}

export function dayMomentKey(context: string, condition: string) {
  return `${today()}|${context}|${condition}`;
}

function readJson<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    return (JSON.parse(window.localStorage.getItem(key) ?? "null") as T) ?? fallback;
  } catch {
    return fallback;
  }
}

export function readMomentHistory(): string[] {
  const value = readJson<string[]>(userScopedStorageKey(HISTORY_KEY_BASE), []);
  return Array.isArray(value) ? value : [];
}

export function rememberMoment(id: string, dayKey: string, dismissed = false) {
  if (typeof window === "undefined") return;
  const history = [...readMomentHistory().filter((item) => item !== id), id].slice(-HISTORY_SIZE);
  const day = readJson<DayChoices>(userScopedStorageKey(DAY_KEY_BASE), {});
  // Keep only today's choices.
  const fresh: DayChoices = {};
  Object.entries(day).forEach(([key, value]) => {
    if (key.startsWith(today())) fresh[key] = value;
  });
  fresh[dayKey] = { id, dismissed: dismissed || fresh[dayKey]?.dismissed };
  try {
    window.localStorage.setItem(userScopedStorageKey(HISTORY_KEY_BASE), JSON.stringify(history));
    window.localStorage.setItem(userScopedStorageKey(DAY_KEY_BASE), JSON.stringify(fresh));
  } catch {
    // storage unavailable — only less variety
  }
}

function fillName(text: string, name: string | null) {
  const first = name?.trim().split(/\s+/)[0] ?? "";
  if (first) return text.replaceAll("{name}", first);
  return text
    .replaceAll(" يا {name}", "")
    .replaceAll("{name}، ", "")
    .replaceAll("{name}", "")
    .trim();
}

export function pickCoachMoment(
  library: CoachAppMessage[],
  input: {
    context: CoachAppContext;
    condition: string;
    gender: "male" | "female" | null;
    name: string | null;
    recentIds: string[];
    dayKey: string;
    dayChoices?: DayChoices;
    random?: () => number;
  },
): { id: string; text: string; dismissed: boolean } | null {
  const pool = library.filter(
    (message) =>
      message.context === input.context &&
      message.condition === input.condition &&
      (message.audience === "all" || message.audience === (input.gender ?? "male")),
  );
  if (pool.length === 0) return null;
  const day = input.dayChoices ?? readJson<DayChoices>(userScopedStorageKey(DAY_KEY_BASE), {});
  const kept = day[input.dayKey];
  const keptMessage = kept ? pool.find((message) => message.id === kept.id) : undefined;
  if (keptMessage) {
    return {
      id: keptMessage.id,
      text: fillName(keptMessage.text, input.name),
      dismissed: Boolean(kept?.dismissed),
    };
  }
  const random = input.random ?? Math.random;
  const unseen = pool.filter((message) => !input.recentIds.includes(message.id));
  const choice = unseen.length
    ? unseen[Math.floor(random() * unseen.length)]
    : [...pool].sort((a, b) => input.recentIds.indexOf(a.id) - input.recentIds.indexOf(b.id))[0];
  return choice
    ? { id: choice.id, text: fillName(choice.text, input.name), dismissed: false }
    : null;
}

/** Page state → condition. */
export function nutritionCondition(done: number, total: number): string | null {
  if (total <= 0) return null;
  if (done <= 0) return "no_meals";
  return done >= total ? "all_meals" : "some_meals";
}

export function waterCondition(totalMl: number, goalMl: number): string | null {
  if (goalMl <= 0) return null;
  const ratio = totalMl / goalMl;
  if (ratio >= 1) return "goal_reached";
  return ratio >= 0.4 ? "halfway" : "low";
}

export function progressCondition(input: {
  completedSessions: number;
  daysSinceLast: number | null;
}): string {
  if (input.completedSessions <= 0) return "no_sessions";
  if (input.daysSinceLast != null && input.daysSinceLast >= 7) return "comeback";
  return input.completedSessions < 5 ? "starting" : "consistent";
}
