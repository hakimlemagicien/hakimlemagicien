import { existsSync } from "node:fs";
import { join } from "node:path";
import {
  EXERCISE_STAGE_PILOT_EXTERNAL_IDS,
  buildExerciseStageGuidePreview,
  getExerciseStageCover,
  getExerciseStageGuide,
  getExerciseStageListThumb,
  getExerciseStagePilotCopy,
} from "./exercise-stage-media";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

assert(EXERCISE_STAGE_PILOT_EXTERNAL_IDS.length === 37, "pilot covers 10 + batch 02 + batch 04");
// Owner library 2026-12-04: bundled stills were removed. 2026-12-09: the technique guides of 23 exercises came
// back (images restored, checked: same exercise, a man); covers/thumbs still come from real videos only.
const restored = ["AB-001", "BA-001", "BI-002", "CH-004", "GL-001", "TR-002"];
for (const externalId of restored) {
  const guide = getExerciseStageGuide(externalId);
  assert(guide?.stages.length === 3 && guide.mistakes.length === 2, `${externalId} has its guide back`);
  for (const asset of [...guide.stages, ...guide.mistakes]) {
    assert(existsSync(join(process.cwd(), "public", asset.src)), `${externalId} image ${asset.src} exists`);
    assert(existsSync(join(process.cwd(), "public", asset.thumbSrc)), `${externalId} thumb ${asset.thumbSrc} exists`);
  }
}
// BA-006 is now another exercise in the owner's library; inactive placeholders stay off.
for (const externalId of ["BA-006", "CH-001", "LE-001", "BI-001", "MO-001"]) {
  assert(getExerciseStageGuide(externalId) === null, `${externalId} has no bundled guide`);
}
for (const externalId of [...EXERCISE_STAGE_PILOT_EXTERNAL_IDS, "BI-001"]) {
  assert(getExerciseStageListThumb(externalId) === null, `${externalId} has no bundled thumb`);
  assert(getExerciseStageCover(externalId) === null, `${externalId} has no bundled cover`);
}

// Guides built from images published in the admin still reach the client.
const adminGuide = buildExerciseStageGuidePreview({
  externalId: "TEST-001",
  nameAr: "تمرين تجريبي",
  stageUrls: ["a.webp", "b.webp", "c.webp"],
  mistakeUrls: ["m1.webp", "m2.webp"],
});
assert(adminGuide?.stages.length === 3, "admin-published exercise gets a complete client guide");
assert(adminGuide?.mistakes[1].src === "m2.webp", "admin-published mistake media reaches the client guide");

// The pilot copy (text) is kept for a future guide with the owner's own photos.
const bench = getExerciseStagePilotCopy("CH-001");
assert(bench?.stages[1].titleAr === "إنزال البار", "pilot text copy is kept");
assert(bench?.mistakes[0].descriptionAr === "رفع الحوض عن المقعد.", "pilot mistake copy is kept");

console.log("exercise-stage-media tests passed");
