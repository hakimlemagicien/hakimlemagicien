import assert from "node:assert/strict";
import { compressExerciseVideo, pickMp4RecorderType, targetSize } from "./video-compress";

// Output size: longest side ≤ 1280, aspect kept, even numbers (H.264 needs them).
assert.deepEqual(targetSize(1080, 1920), { width: 720, height: 1280 });
assert.deepEqual(targetSize(3840, 2160), { width: 1280, height: 720 });
assert.deepEqual(targetSize(1536, 1024), { width: 1280, height: 854 });
assert.deepEqual(targetSize(720, 1280), { width: 720, height: 1280 }, "already small: unchanged");
assert.deepEqual(targetSize(641, 361), { width: 642, height: 362 }, "even dimensions");

// Without MediaRecorder (server / old browsers) the original is kept untouched, never broken.
assert.equal(pickMp4RecorderType(), null);
const original = new File([new Uint8Array(10)], "clip.mp4", { type: "video/mp4" });
const res = await compressExerciseVideo(original);
assert.equal(res.compressed, false);
assert.equal(res.file, original);
assert.ok(res.keptReason && res.keptReason.length > 0);

console.log("video-compress.test.ts passed");
