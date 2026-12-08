import { userScopedStorageKey } from "@/lib/platform/storage-owner";
/** Water logged during the current workout session (for the finish summary). */
const KEY_BASE = "hakim:workout-session-water:v1";
const key = () => userScopedStorageKey(KEY_BASE);

type Stored = { startedAt: string; ml: number };

function read(): Stored | null {
  if (typeof window === "undefined") return null;
  try {
    const value = JSON.parse(window.localStorage.getItem(key()) ?? "null");
    return value && typeof value.ml === "number" ? (value as Stored) : null;
  } catch {
    return null;
  }
}

/** Start counting for a session (called when the session starts; keeps an existing count). */
export function beginSessionWater(startedAt: string) {
  if (typeof window === "undefined") return;
  if (read()?.startedAt === startedAt) return;
  window.localStorage.setItem(key(), JSON.stringify({ startedAt, ml: 0 }));
}

export function addSessionWater(ml: number) {
  if (typeof window === "undefined") return;
  const current = read() ?? { startedAt: "", ml: 0 };
  window.localStorage.setItem(key(), JSON.stringify({ ...current, ml: current.ml + ml }));
}

export function sessionWaterMl(startedAt: string | null): number {
  const current = read();
  if (!current || !startedAt || current.startedAt !== startedAt) return 0;
  return current.ml;
}

/** «تصحيح»: take back water counted in this session (never below zero). */
export function subtractSessionWater(ml: number) {
  if (typeof window === "undefined") return;
  const current = read();
  if (!current) return;
  window.localStorage.setItem(key(), JSON.stringify({ ...current, ml: Math.max(0, current.ml - ml) }));
}
