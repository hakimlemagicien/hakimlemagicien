/**
 * After a deploy, a page that was already open can ask for app files of the previous build
 * ("Failed to fetch dynamically imported module"). Seen on Production 2026-12-07: the client
 * stayed on «تعذر فتح الصفحة». We reload the page once by ourselves (with a cache-busting
 * query) so the client gets the new build; a guard prevents a reload loop.
 */
const GUARD_KEY = "hakim:chunk-reload-at";
const GUARD_MS = 30_000;

export function isChunkLoadError(error: unknown): boolean {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : String((error as { message?: unknown } | null)?.message ?? "");
  return /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS|ChunkLoadError/i.test(
    message,
  );
}

/** Reload once (per 30 s) to pick up the new build. Returns true when a reload started. */
export function reloadForNewBuild(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const last = Number(window.sessionStorage.getItem(GUARD_KEY) ?? 0);
    if (Date.now() - last < GUARD_MS) return false;
    window.sessionStorage.setItem(GUARD_KEY, String(Date.now()));
  } catch {
    // no sessionStorage: still try once
  }
  const url = new URL(window.location.href);
  url.searchParams.set("v", String(Date.now()));
  window.location.replace(url.toString());
  return true;
}
