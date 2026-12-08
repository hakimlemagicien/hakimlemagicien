import assert from "node:assert/strict";
import {
  getBodyMeasurementEntries,
  getBodyMeasurementHistory,
  getBodyMeasurements,
  saveBodyMeasurement,
  getRecentActivityEvents,
} from "../progress-storage";

const memory = new Map<string, string>();
const previousWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
const previousStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
const local = {
  getItem: (key: string) => memory.get(key) ?? null,
  setItem: (key: string, value: string) => memory.set(key, value),
  removeItem: (key: string) => memory.delete(key),
  clear: () => memory.clear(),
};
Object.defineProperty(globalThis, "localStorage", { value: local, configurable: true });
Object.defineProperty(globalThis, "window", {
  value: { localStorage: local, dispatchEvent: () => true },
  configurable: true,
});
try {
  saveBodyMeasurement("isolated-test-a", "weight", 76, "كغ", { recordActivity: false });
  saveBodyMeasurement("isolated-test-a", "weight", 76.2, "كغ", { recordActivity: false });
  saveBodyMeasurement("isolated-test-a", "hips", 92, "سم");
  assert.equal(
    getBodyMeasurementHistory("isolated-test-a", "weight").length,
    2,
    "a second recording must append instead of overwrite",
  );
  assert.equal(getBodyMeasurementEntries("isolated-test-a").length, 3);
  const stored = JSON.parse(memory.get("hakim_progress_v1:isolated-test-a")!);
  stored.measurements.forEach((row: { updatedAt: string }) => {
    row.updatedAt = "2026-12-08T08:00:00Z";
  });
  memory.set("hakim_progress_v1:isolated-test-a", JSON.stringify(stored));
  assert.equal(
    getBodyMeasurements("isolated-test-a").get("weight")?.value,
    76.2,
    "the last appended recording wins even when timestamps are equal",
  );
  assert.equal(
    getBodyMeasurementEntries("isolated-test-b").length,
    0,
    "accounts never share measurement history",
  );
  assert.equal(getBodyMeasurements("isolated-test-a").get("hips")?.value, 92);
  assert.equal(
    getRecentActivityEvents("isolated-test-a").length,
    1,
    "the weight logger can append history without awarding a duplicate activity",
  );
  console.log("journey-storage.test.ts: PASS — append-only measurements and account isolation");
} finally {
  if (previousWindow) Object.defineProperty(globalThis, "window", previousWindow);
  else Reflect.deleteProperty(globalThis, "window");
  if (previousStorage) Object.defineProperty(globalThis, "localStorage", previousStorage);
  else Reflect.deleteProperty(globalThis, "localStorage");
}
