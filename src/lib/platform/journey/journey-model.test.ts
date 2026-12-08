import assert from "node:assert/strict";
import {
  chartGeometry,
  comparison,
  journeyState,
  measurementSeries,
  preferredMeasurement,
  strengthSeries,
  weightSeries,
  type JourneySet,
} from "./journey-model";
import type { BodyMeasurementEntry } from "../progress-storage";

const entry = (
  key: BodyMeasurementEntry["key"],
  value: number,
  date: string,
): BodyMeasurementEntry => ({
  key,
  value,
  dateKey: date.slice(0, 10),
  updatedAt: date,
  unit: key === "weight" ? "كغ" : "سم",
});
const now = Date.parse("2026-12-08T12:00:00Z");
const initial = weightSeries({
  baseline: 76,
  baselineDate: "2026-12-01T09:00:00Z",
  measurements: [],
  daily: [],
});
assert.equal(
  initial.points.length,
  1,
  "a new client has only a real baseline, no generated history",
);
assert.deepEqual(comparison(initial), { first: 76, current: 76, change: 0 });
assert.equal(journeyState(initial, "weight", "MUSCLE_GROWTH", now), "start");
assert.equal(chartGeometry(initial.points).points[0]!.x, 278, "the starting point is on the right");
assert.equal(
  weightSeries({ baseline: null, baselineDate: null, measurements: [], daily: [] }).points.length,
  0,
);

const real = weightSeries({
  baseline: 76,
  baselineDate: "2026-11-01T09:00:00Z",
  measurements: [
    entry("weight", 78, "2026-12-01T09:00:00Z"),
    entry("weight", 79, "2026-12-08T09:00:00Z"),
  ],
  daily: [
    { date: "2026-12-08", value: 79 },
    { date: "2026-11-15", value: 77 },
  ],
});
assert.equal(
  real.points.length,
  4,
  "legacy weight logs merge without double-counting new measurement records",
);
assert.deepEqual(comparison(real), { first: 76, current: 79, change: 3 });
assert.equal(journeyState(real, "weight", "MUSCLE_GROWTH", now), "improving");
assert.equal(
  journeyState(real, "weight", "FAT_LOSS", now),
  "changed",
  "weight gain is not praised for a fat-loss goal",
);
const geometry = chartGeometry(real.points);
assert.ok(geometry.points[0]!.x > geometry.points.at(-1)!.x, "real dates run right to left");
assert.ok(geometry.points.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)));

const sameDay = weightSeries({
  baseline: null,
  baselineDate: null,
  measurements: [
    entry("weight", 79, "2026-12-08T08:00:00Z"),
    entry("weight", 79.2, "2026-12-08T18:00:00Z"),
  ],
  daily: [{ date: "2026-12-08", value: 79.2 }],
});
assert.equal(
  sameDay.points.length,
  2,
  "separate actual recordings on one day remain in the history",
);
const sameTimestamp = weightSeries({
  baseline: null,
  baselineDate: null,
  measurements: Array.from({ length: 12 }, (_, i) =>
    entry("weight", 70 + i / 10, "2026-12-08T08:00:00Z"),
  ),
  daily: [],
});
assert.equal(
  comparison(sameTimestamp).current,
  71.1,
  "equal timestamps preserve recording order instead of sorting numeric suffixes alphabetically",
);
assert.equal(
  weightSeries({
    baseline: NaN,
    baselineDate: null,
    measurements: [entry("weight", -5, "2026-12-08")],
    daily: [],
  }).points.length,
  0,
);
const unknownDate = weightSeries({ baseline: 80, baselineDate: null, measurements: [], daily: [] });
assert.equal(
  unknownDate.points[0]!.date,
  null,
  "missing baseline dates are never replaced with today",
);

const set = (
  id: string,
  exerciseId: string,
  date: string,
  load: number | null,
  reps: number,
  extra: Partial<JourneySet> = {},
): JourneySet => ({
  id,
  exerciseId,
  exerciseName: exerciseId,
  date,
  load,
  reps,
  completed: true,
  skipped: false,
  setType: "WORKING",
  ...extra,
});
const strong = strengthSeries([
  set("1", "bench", "2026-11-01", 40, 10),
  set("2", "bench", "2026-12-01", 45, 10),
  set("3", "bench", "2026-12-08", 42, 10),
  set("4", "squat", "2026-12-08", 100, 10),
  set("5", "bench", "2026-12-08", 200, 10, { skipped: true }),
  set("6", "bench", "2026-12-08", 180, 10, { setType: "WARMUP" }),
]);
const bench = strong.find((s) => s.id === "bench:reps:10")!;
assert.deepEqual(
  bench.points.map((p) => p.value),
  [40, 45, 42],
  "the chart preserves real improvements and regressions",
);
assert.equal(
  comparison(bench).change,
  2,
  "another exercise's larger load cannot inflate this comparison",
);
assert.equal(strong[0]!.id, bench.id, "the most comparable series is the default");
const mixedReps = strengthSeries([
  set("a", "bench", "2026-11-01", 40, 12),
  set("b", "bench", "2026-12-08", 50, 4),
]);
assert.ok(
  mixedReps.every((s) => s.points.length === 1),
  "incomparable rep ranges never become a misleading strength increase",
);
const bodyweight = strengthSeries([
  set("a", "push-up", "2026-11-01", 0, 8),
  set("b", "push-up", "2026-12-08", 0, 12),
])[0]!;
assert.equal(bodyweight.unit, "تكرار");
assert.equal(comparison(bodyweight).change, 4);
assert.equal(
  strengthSeries([set("missing-load", "bench", "2026-12-08", null, 10)]).length,
  0,
  "missing load does not establish a comparable bodyweight performance",
);

const measurements = [
  entry("hips", 92, "2026-12-01"),
  entry("hips", 93, "2026-12-08"),
  entry("waist", 75, "2026-12-08"),
];
assert.equal(preferredMeasurement("GLUTE_GROWTH", measurements), "hips");
assert.equal(preferredMeasurement("FAT_LOSS", measurements), "waist");
assert.equal(
  measurementSeries(measurements, "chest").points.length,
  0,
  "missing circumferences remain empty",
);
assert.equal(comparison(measurementSeries(measurements, "hips")).change, 1);
console.log(
  "journey-model.test.ts: PASS — real baselines, append-only history, comparable strength, goal-aware feedback and RTL charts",
);
