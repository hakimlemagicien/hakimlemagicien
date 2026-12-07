/**
 * Spoken workout countdown (Training V2).
 *
 * 2026-12-07 owner decision: temporary ENGLISH voice, energetic sports-coach style
 * ("THREE! TWO! ONE! LET'S GO!"), using the phone's built-in voice (Web Speech API).
 * Later coach Hakim records his own voice: drop the files in public/audio/coach/
 * (see COACH_VOICE_CLIPS) and they are played instead of the phone voice — no other change.
 *
 * Falls back to the existing beep cues when the phone has no speech engine. Respects the
 * profile "app sounds" switch. Haptics use navigator.vibrate (Android); iPhone Safari
 * ignores it silently.
 */
import { hapticPulse, playWorkoutCue, primeWorkoutAudio, workoutSoundsEnabled } from "./audio";

export type CountdownWord = "three" | "two" | "one" | "go" | "goNow" | "stop";
export type VoiceLocale = "ar" | "en";

/** Current spoken language (owner: English until his own recordings are ready). */
export const WORKOUT_VOICE_LOCALE: VoiceLocale = "en";

export const COUNTDOWN_WORDS: Record<VoiceLocale, Record<CountdownWord, string>> = {
  ar: {
    three: "ثلاثة",
    two: "اثنان",
    one: "واحد",
    go: "انطلق",
    goNow: "انطلق الآن",
    stop: "توقف",
  },
  en: {
    three: "Three!",
    two: "Two!",
    one: "One!",
    go: "Go!",
    goNow: "Let's go!",
    stop: "Stop!",
  },
};

/**
 * Coach Hakim's own recordings. When a path is set here (file in public/audio/coach/),
 * that clip is played instead of the phone voice. Empty for now.
 * Expected files: three.mp3, two.mp3, one.mp3, go.mp3, go-now.mp3, stop.mp3
 */
export const COACH_VOICE_CLIPS: Partial<Record<CountdownWord, string>> = {
  // three: "/audio/coach/three.mp3",
  // two: "/audio/coach/two.mp3",
  // one: "/audio/coach/one.mp3",
  // go: "/audio/coach/go.mp3",
  // goNow: "/audio/coach/go-now.mp3",
  // stop: "/audio/coach/stop.mp3",
};

const BEEP_FALLBACK: Record<CountdownWord, "count3" | "count2" | "count1" | "start"> = {
  three: "count3",
  two: "count2",
  one: "count1",
  go: "start",
  goNow: "start",
  stop: "start",
};

/**
 * Energetic delivery: slightly fast and a bit higher on the numbers, punchier and louder
 * on GO / STOP. Phones read "Three!" with more emphasis than "Three".
 */
const DELIVERY: Record<CountdownWord, { rate: number; pitch: number }> = {
  three: { rate: 1.15, pitch: 1.15 },
  two: { rate: 1.15, pitch: 1.18 },
  one: { rate: 1.15, pitch: 1.22 },
  go: { rate: 1.1, pitch: 1.3 },
  goNow: { rate: 1.08, pitch: 1.3 },
  stop: { rate: 1.1, pitch: 1.2 },
};

/** Clear, strong English voices first (iPhone, Android/Chrome, Mac), else any English. */
const PREFERRED_EN_VOICES = [
  "Daniel",
  "Alex",
  "Aaron",
  "Fred",
  "Google UK English Male",
  "Google US English",
  "Samantha",
  "Karen",
];

function speechAvailable(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

function pickVoice(locale: VoiceLocale): SpeechSynthesisVoice | null {
  if (!speechAvailable()) return null;
  const voices = window.speechSynthesis.getVoices();
  if (locale === "en") {
    const english = voices.filter((voice) => voice.lang.toLowerCase().startsWith("en"));
    for (const name of PREFERRED_EN_VOICES) {
      const match = english.find((voice) => voice.name.startsWith(name));
      if (match) return match;
    }
    return english[0] ?? null;
  }
  return voices.find((voice) => voice.lang.toLowerCase().startsWith("ar")) ?? null;
}

const clipCache = new Map<CountdownWord, HTMLAudioElement>();
let primed = false;

/** Call inside a tap handler: iOS only lets speech/audio start after a user gesture. */
export function primeWorkoutVoice() {
  primeWorkoutAudio();
  if (typeof window !== "undefined") {
    (Object.keys(COACH_VOICE_CLIPS) as CountdownWord[]).forEach((word) => {
      const path = COACH_VOICE_CLIPS[word];
      if (!path || clipCache.has(word)) return;
      const audio = new Audio(path);
      audio.preload = "auto";
      clipCache.set(word, audio);
    });
  }
  if (primed || !speechAvailable()) return;
  primed = true;
  try {
    const warmup = new SpeechSynthesisUtterance(" ");
    warmup.volume = 0;
    window.speechSynthesis.speak(warmup);
    window.speechSynthesis.getVoices();
  } catch {
    // speech unsupported — beeps remain
  }
}

function playClip(word: CountdownWord): boolean {
  const path = COACH_VOICE_CLIPS[word];
  if (!path) return false;
  try {
    const audio = clipCache.get(word) ?? new Audio(path);
    clipCache.set(word, audio);
    audio.currentTime = 0;
    audio.volume = 1;
    void audio.play().catch(() => undefined);
    return true;
  } catch {
    return false;
  }
}

export function speakCountdown(word: CountdownWord, locale: VoiceLocale = WORKOUT_VOICE_LOCALE) {
  if (!workoutSoundsEnabled()) return;
  if (playClip(word)) return;
  if (!speechAvailable()) {
    playWorkoutCue(BEEP_FALLBACK[word]);
    return;
  }
  const voice = pickVoice(locale);
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(COUNTDOWN_WORDS[locale][word]);
    utterance.lang = voice?.lang ?? (locale === "ar" ? "ar-SA" : "en-US");
    if (voice) utterance.voice = voice;
    utterance.rate = DELIVERY[word].rate;
    utterance.pitch = DELIVERY[word].pitch;
    utterance.volume = 1;
    window.speechSynthesis.speak(utterance);
  } catch {
    playWorkoutCue(BEEP_FALLBACK[word]);
  }
}

/** Light vibration for the spoken 3-2-1 (Android; respects the haptics setting). */
export function countdownHaptic() {
  hapticPulse();
}

/** Word spoken at each remaining second of a countdown, if any. */
export function wordForSecond(secondsLeft: number): CountdownWord | null {
  if (secondsLeft === 3) return "three";
  if (secondsLeft === 2) return "two";
  if (secondsLeft === 1) return "one";
  return null;
}
