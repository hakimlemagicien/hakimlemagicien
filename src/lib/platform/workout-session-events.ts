export const WORKOUT_SESSION_CHANGE_EVENT = "maakfit:workout-session-changed";

export function notifyWorkoutSessionChanged() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(WORKOUT_SESSION_CHANGE_EVENT));
}
