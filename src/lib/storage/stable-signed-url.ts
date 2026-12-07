/**
 * Stable signed URLs for private Storage buckets (owner request 2026-12-07).
 *
 * Every createSignedUrl call returns a new token, so the same video got a new URL on each page view and
 * the browser could never reuse its download — every view counted again against the Supabase egress
 * quota. A signed URL is now kept for a day (memory + localStorage) and reused while it stays valid for
 * at least 6 hours, so the browser cache serves repeat views and pages open faster.
 *
 * Supabase answers a signed URL with `Expires` = the URL's expiry, so the browser keeps the file until
 * then. That is why the lifetime is one day: a file replaced at the same path reaches clients within a
 * day, and the uploader sees it at once because the upload calls `forget()` for that path.
 */

export const STABLE_SIGNED_URL_TTL_SECONDS = 24 * 60 * 60;
/** A cached URL is reused only while it stays valid for at least this long. */
export const STABLE_SIGNED_URL_MIN_REMAINING_SECONDS = 6 * 60 * 60;

const STORAGE_PREFIX = "maakfit:signed-url:v1:";

type Entry = { url: string; expiresAt: number };

export type BatchSigner = (
  bucket: string,
  paths: string[],
  ttlSeconds: number,
) => Promise<Record<string, string>>;

type KeyValueStore = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  key(index: number): string | null;
  readonly length: number;
};

function browserStore(): KeyValueStore | null {
  try {
    return typeof window !== "undefined" && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function createStableSignedUrlCache(options: {
  signer: BatchSigner;
  store?: KeyValueStore | null;
  now?: () => number;
}) {
  const memory = new Map<string, Entry>();
  const inflight = new Map<string, Promise<string | null>>();
  const now = options.now ?? (() => Date.now());
  const store = options.store === undefined ? browserStore() : options.store;

  const cacheKey = (bucket: string, path: string) => `${bucket}/${path}`;

  function fresh(entry: Entry | undefined): entry is Entry {
    return Boolean(
      entry && entry.expiresAt - now() > STABLE_SIGNED_URL_MIN_REMAINING_SECONDS * 1000,
    );
  }

  function read(key: string): string | null {
    const mem = memory.get(key);
    if (fresh(mem)) return mem.url;
    if (!store) return null;
    try {
      const raw = store.getItem(STORAGE_PREFIX + key);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Entry;
      if (fresh(parsed) && typeof parsed.url === "string") {
        memory.set(key, parsed);
        return parsed.url;
      }
      store.removeItem(STORAGE_PREFIX + key);
    } catch {
      /* corrupt entry: sign again */
    }
    return null;
  }

  function write(key: string, url: string, expiresAt: number) {
    const entry = { url, expiresAt };
    memory.set(key, entry);
    if (!store) return;
    try {
      store.setItem(STORAGE_PREFIX + key, JSON.stringify(entry));
    } catch {
      /* storage full or blocked: memory cache still works */
    }
  }

  /** Signed URLs for many paths of one bucket; reuses cached ones and signs the rest in one call. */
  async function getMany(
    bucket: string,
    paths: Array<string | null | undefined>,
  ): Promise<Record<string, string>> {
    const unique = [...new Set(paths.map((p) => p?.trim()).filter((p): p is string => Boolean(p)))];
    const out: Record<string, string> = {};
    const missing: string[] = [];
    const waits: Array<Promise<void>> = [];
    for (const path of unique) {
      const key = cacheKey(bucket, path);
      const hit = read(key);
      if (hit) out[path] = hit;
      else if (inflight.has(key)) {
        waits.push(
          inflight.get(key)!.then((url) => {
            if (url) out[path] = url;
          }),
        );
      } else missing.push(path);
    }
    if (missing.length) {
      const expiresAt = now() + STABLE_SIGNED_URL_TTL_SECONDS * 1000;
      const job = options.signer(bucket, missing, STABLE_SIGNED_URL_TTL_SECONDS).then(
        (signed) => {
          for (const path of missing) {
            if (signed[path]) write(cacheKey(bucket, path), signed[path], expiresAt);
          }
          return signed;
        },
        () => ({}) as Record<string, string>,
      );
      for (const path of missing) {
        const key = cacheKey(bucket, path);
        const p = job.then((signed) => signed[path] ?? null);
        inflight.set(key, p);
        void p.finally(() => inflight.delete(key));
      }
      const signed = await job;
      for (const path of missing) if (signed[path]) out[path] = signed[path];
    }
    await Promise.all(waits);
    return out;
  }

  async function getOne(bucket: string, path: string | null | undefined): Promise<string | null> {
    const value = path?.trim();
    if (!value) return null;
    return (await getMany(bucket, [value]))[value] ?? null;
  }

  /** Drop one cached URL, e.g. right after the file at this path was replaced. */
  function forget(bucket: string, path: string) {
    const key = cacheKey(bucket, path.trim());
    memory.delete(key);
    try {
      store?.removeItem(STORAGE_PREFIX + key);
    } catch {
      /* ignore */
    }
  }

  /** Forget every cached URL (sign-out on a shared device). */
  function clear() {
    memory.clear();
    if (!store) return;
    try {
      const keys: string[] = [];
      for (let i = 0; i < store.length; i += 1) {
        const k = store.key(i);
        if (k?.startsWith(STORAGE_PREFIX)) keys.push(k);
      }
      keys.forEach((k) => store.removeItem(k));
    } catch {
      /* ignore */
    }
  }

  return { getMany, getOne, forget, clear };
}
