/**
 * «ابدأ تمرين» transition (Training V2, 2026-12-07): the current page shrinks toward the
 * centre (scale + opacity) while a dark curtain fades in; the intro screen (same colour)
 * then takes over, so the client feels they entered the session.
 */
import { primeWorkoutVoice } from "./workout-voice";

const CURTAIN_ID = "workout-enter-curtain";
const SHRINK_CLASS = "is-entering-workout";
export const ENTER_WORKOUT_MS = 320;

export function beginEnterWorkout() {
  if (typeof document === "undefined") return;
  primeWorkoutVoice();
  document.querySelector(".platform-main")?.classList.add(SHRINK_CLASS);
  if (document.getElementById(CURTAIN_ID)) return;
  const curtain = document.createElement("div");
  curtain.id = CURTAIN_ID;
  curtain.setAttribute("aria-hidden", "true");
  document.body.appendChild(curtain);
  requestAnimationFrame(() => curtain.classList.add("is-visible"));
  // Safety: never leave the curtain if the player cannot open.
  window.setTimeout(() => endEnterWorkout(), 6000);
}

/** Called once the intro (or the player) is on screen. */
export function endEnterWorkout() {
  if (typeof document === "undefined") return;
  document.querySelector(".platform-main")?.classList.remove(SHRINK_CLASS);
  const curtain = document.getElementById(CURTAIN_ID);
  if (!curtain) return;
  curtain.classList.remove("is-visible");
  window.setTimeout(() => curtain.remove(), 260);
}
