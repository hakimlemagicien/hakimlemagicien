/**
 * Mix the app's short sounds with the client's music (2026-12-07). Safari (iOS 17+/
 * macOS 14+) exposes navigator.audioSession: "ambient" plays alongside Spotify / Apple
 * Music instead of pausing them. Other browsers ignore it; exercise videos are always
 * muted so they never take the audio focus anyway.
 */
type AudioSessionNavigator = Navigator & { audioSession?: { type: string } };

export function applyAmbientAudioSession() {
  if (typeof navigator === "undefined") return;
  const session = (navigator as AudioSessionNavigator).audioSession;
  if (!session) return;
  try {
    if (session.type !== "ambient") session.type = "ambient";
  } catch {
    // unsupported value — keep the browser default
  }
}
