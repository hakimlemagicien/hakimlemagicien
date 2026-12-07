import { userScopedStorageKey } from "@/lib/platform/storage-owner";
/**
 * Workout mode (Training V2, 2026-12-07): while a session is open the bottom nav is
 * hidden so the exercise screen gets the full phone height. When the client minimizes
 * the rest overlay the nav comes back and a floating rest pill keeps the timer visible.
 */
import { useSyncExternalStore } from "react";

export type WorkoutRestInfo = {
  /** ISO time the rest ends (wall clock). */
  endsAt: string;
  totalSeconds: number;
  /** What comes next, e.g. «الجولة 2 من 3 · بنش دمبل». */
  nextLabel: string;
  /** Weekday id of the session, to reopen the right player. */
  day: string | null;
};

export type WorkoutModeState = {
  /** The exercise player is open (intro, sets, report, rest). */
  active: boolean;
  /** Rest overlay minimized: nav visible, floating pill shown. */
  minimized: boolean;
  /** Current rest, kept while the client browses other pages. */
  rest?: WorkoutRestInfo | null;
};

const REST_KEY_BASE = "hakim:workout-mode-rest:v1";
const restStorageKey = () => userScopedStorageKey(REST_KEY_BASE);
/** A rest that ended more than this long ago is no longer shown after a reload. */
const STALE_REST_MS = 15 * 60_000;

function loadRest(): WorkoutRestInfo | null {
  if (typeof window === "undefined") return null;
  try {
    const rest = JSON.parse(
      window.localStorage.getItem(restStorageKey()) ?? "null",
    ) as WorkoutRestInfo | null;
    if (!rest || Date.now() - Date.parse(rest.endsAt) > STALE_REST_MS) return null;
    return rest;
  } catch {
    return null;
  }
}

function saveRest(rest: WorkoutRestInfo | null | undefined) {
  if (typeof window === "undefined") return;
  try {
    if (rest) window.localStorage.setItem(restStorageKey(), JSON.stringify(rest));
    else window.localStorage.removeItem(restStorageKey());
  } catch {
    // storage unavailable
  }
}

// The floating rest timer survives a reload on another page (phase 10).
let state: WorkoutModeState = { active: false, minimized: false, rest: loadRest() };
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

export function setWorkoutMode(next: Partial<WorkoutModeState>) {
  const merged = { ...state, ...next };
  const restKey = (rest: WorkoutRestInfo | null | undefined) =>
    rest ? `${rest.endsAt}|${rest.nextLabel}|${rest.day ?? ""}` : "";
  if (
    merged.active === state.active &&
    merged.minimized === state.minimized &&
    restKey(merged.rest) === restKey(state.rest)
  ) {
    return;
  }
  if (restKey(merged.rest) !== restKey(state.rest)) saveRest(merged.rest);
  state = merged;
  emit();
}

export function getWorkoutMode(): WorkoutModeState {
  return state;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const SERVER_STATE: WorkoutModeState = { active: false, minimized: false, rest: null };

export function useWorkoutMode(): WorkoutModeState {
  return useSyncExternalStore(subscribe, getWorkoutMode, () => SERVER_STATE);
}

/** Bottom nav hidden only while the session is open and not minimized. */
export function workoutModeHidesNav(mode: WorkoutModeState): boolean {
  return mode.active && !mode.minimized;
}

/** Re-read the saved rest once the signed-in account is known (keys are per account). */
export function hydrateWorkoutRest() {
  if (state.rest) return;
  const rest = loadRest();
  if (rest) {
    state = { ...state, rest };
    emit();
  }
}
