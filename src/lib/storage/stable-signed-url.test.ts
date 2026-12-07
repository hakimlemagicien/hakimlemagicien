import assert from "node:assert/strict";
import {
  createStableSignedUrlCache,
  STABLE_SIGNED_URL_MIN_REMAINING_SECONDS,
  STABLE_SIGNED_URL_TTL_SECONDS,
} from "./stable-signed-url";

function memoryStore() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    key: (i: number) => [...m.keys()][i] ?? null,
    get length() {
      return m.size;
    },
  };
}

async function main() {
  let clock = 1_000_000;
  let calls = 0;
  const signed: string[][] = [];
  const signer = async (bucket: string, paths: string[], ttl: number) => {
    calls += 1;
    signed.push(paths);
    assert.equal(ttl, STABLE_SIGNED_URL_TTL_SECONDS);
    return Object.fromEntries(paths.map((p) => [p, `https://x/${bucket}/${p}?token=${calls}`]));
  };
  const store = memoryStore();
  const cache = createStableSignedUrlCache({ signer, store, now: () => clock });

  // Same URL is reused: the browser cache can serve repeat views.
  const a = await cache.getOne("exercise-media", "exercises/A/exercise.mp4");
  const b = await cache.getOne("exercise-media", "exercises/A/exercise.mp4");
  assert.equal(a, b);
  assert.equal(calls, 1);

  // Survives a reload through the persistent store.
  const reloaded = createStableSignedUrlCache({ signer, store, now: () => clock });
  assert.equal(await reloaded.getOne("exercise-media", "exercises/A/exercise.mp4"), a);
  assert.equal(calls, 1);

  // Batch signs only what is missing, once.
  const many = await cache.getMany("exercise-media", [
    "exercises/A/exercise.mp4",
    "exercises/B/exercise.mp4",
    "exercises/B/exercise.mp4",
    null,
  ]);
  assert.equal(Object.keys(many).length, 2);
  assert.equal(calls, 2);
  assert.deepEqual(signed[1], ["exercises/B/exercise.mp4"]);

  // Concurrent requests for the same path share one signing call.
  const [c1, c2] = await Promise.all([
    cache.getOne("avatars", "u/1.jpg"),
    cache.getOne("avatars", "u/1.jpg"),
  ]);
  assert.equal(c1, c2);
  assert.equal(calls, 3);

  // Re-signed when close to expiry.
  clock += (STABLE_SIGNED_URL_TTL_SECONDS - STABLE_SIGNED_URL_MIN_REMAINING_SECONDS + 1) * 1000;
  const renewed = await cache.getOne("exercise-media", "exercises/A/exercise.mp4");
  assert.notEqual(renewed, a);
  assert.equal(calls, 4);

  // Sign-out clears everything.
  cache.clear();
  assert.equal(store.length, 0);

  // A failing signer yields no URL and does not throw.
  const broken = createStableSignedUrlCache({
    signer: async () => {
      throw new Error("offline");
    },
    store: null,
  });
  assert.equal(await broken.getOne("exercise-media", "x.mp4"), null);

  console.log("stable-signed-url: ok");
}

void main();
