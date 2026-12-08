import type { BodyMeasurementEntry, BodyMeasurementKey } from "../progress-storage";

export type JourneyKind = "weight" | "strength" | "measurements";
export type JourneyPoint = {
  id: string;
  date: string | null;
  value: number;
  source: "assessment" | "measurement" | "weight-log" | "workout";
};
export type JourneySeries = {
  id: string;
  title: string;
  unit: string;
  detail: string;
  points: JourneyPoint[];
};
export type JourneySet = {
  id: string;
  exerciseId: string;
  exerciseName: string;
  date: string;
  load: number | null;
  reps: number | null;
  completed: boolean;
  skipped: boolean;
  setType: string | null;
};
export type CircumferenceKey = "waist" | "chest" | "arm" | "hips" | "thigh";
export const CIRCUMFERENCES: Array<{ key: CircumferenceKey; label: string }> = [
  { key: "waist", label: "محيط الخصر" },
  { key: "chest", label: "محيط الصدر" },
  { key: "arm", label: "محيط الذراع" },
  { key: "hips", label: "محيط الأرداف" },
  { key: "thigh", label: "محيط الفخذ" },
];
export const validValue = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value > 0;
export const validDate = (date: unknown): date is string =>
  typeof date === "string" && date.length >= 10 && Number.isFinite(Date.parse(date));
export const roundValue = (value: number) => Math.round((value + Number.EPSILON) * 10) / 10;

export function sortPoints(points: JourneyPoint[]): JourneyPoint[] {
  return [...points]
    .filter((p) => validValue(p.value) && (p.date === null || validDate(p.date)))
    .sort((a, b) => {
      const left = a.date ? Date.parse(a.date) : -Infinity;
      const right = b.date ? Date.parse(b.date) : -Infinity;
      return left === right ? 0 : left - right;
    });
}

export function weightSeries(input: {
  baseline: number | null;
  baselineDate: string | null;
  measurements: BodyMeasurementEntry[];
  daily: Array<{ date: string; value: number }>;
}): JourneySeries {
  const measured = input.measurements.filter(
    (p) => p.key === "weight" && validValue(p.value) && validDate(p.updatedAt),
  );
  const datesWithMeasurements = new Set(measured.map((p) => p.dateKey));
  const points: JourneyPoint[] = measured.map((p, i) => ({
    id: `weight:${p.updatedAt}:${i}`,
    date: p.updatedAt,
    value: p.value,
    source: "measurement",
  }));
  for (const p of input.daily) {
    if (
      !validValue(p.value) ||
      !validDate(p.date) ||
      datesWithMeasurements.has(p.date.slice(0, 10))
    )
      continue;
    points.push({ id: `daily:${p.date}`, date: p.date, value: p.value, source: "weight-log" });
  }
  if (validValue(input.baseline)) {
    const baselineDate = validDate(input.baselineDate) ? input.baselineDate : null;
    const duplicate = points.some(
      (p) =>
        p.value === input.baseline &&
        baselineDate &&
        p.date?.slice(0, 10) === baselineDate.slice(0, 10),
    );
    if (!duplicate)
      points.push({
        id: "assessment",
        date: baselineDate,
        value: input.baseline,
        source: "assessment",
      });
  }
  return {
    id: "weight",
    title: "وزنك",
    unit: "كغ",
    detail: "سجل الوزن الفعلي",
    points: sortPoints(points),
  };
}

export function measurementSeries(
  entries: BodyMeasurementEntry[],
  key: CircumferenceKey,
): JourneySeries {
  const label = CIRCUMFERENCES.find((m) => m.key === key)!.label;
  return {
    id: key,
    title: label,
    unit: "سم",
    detail: label,
    points: sortPoints(
      entries
        .filter((p) => p.key === key)
        .map((p, i) => ({
          id: `${key}:${p.updatedAt}:${i}`,
          date: p.updatedAt,
          value: p.value,
          source: "measurement",
        })),
    ),
  };
}

export function preferredMeasurement(
  goal: string | null,
  entries: BodyMeasurementEntry[],
): CircumferenceKey {
  const value = (goal ?? "").toLowerCase();
  const preferred: CircumferenceKey = /glute|مؤخر|أرداف/.test(value)
    ? "hips"
    : /muscle|gain|strength|عضل|قوة/.test(value)
      ? "chest"
      : /arm|ذراع/.test(value)
        ? "arm"
        : "waist";
  if (entries.some((p) => p.key === preferred && validValue(p.value))) return preferred;
  return (
    CIRCUMFERENCES.find((m) => entries.some((p) => p.key === m.key && validValue(p.value)))?.key ??
    preferred
  );
}

/** Compare the SAME exercise at the SAME reps (load), or at the SAME load (reps).
 * These are factual performances, never an estimated 1RM or a mix of different exercises. */
export function strengthSeries(rows: JourneySet[]): JourneySeries[] {
  const groups = new Map<
    string,
    { title: string; unit: string; detail: string; days: Map<string, JourneyPoint> }
  >();
  const put = (id: string, row: JourneySet, value: number, unit: string, detail: string) => {
    const group = groups.get(id) ?? { title: row.exerciseName, unit, detail, days: new Map() };
    const day = row.date.slice(0, 10);
    const previous = group.days.get(day);
    if (!previous || value > previous.value)
      group.days.set(day, { id: row.id, date: row.date, value, source: "workout" });
    groups.set(id, group);
  };
  for (const row of rows) {
    if (
      row.skipped ||
      !row.completed ||
      (row.setType && row.setType !== "WORKING") ||
      !validDate(row.date) ||
      !validValue(row.reps)
    )
      continue;
    if (validValue(row.load)) {
      put(
        `${row.exerciseId}:reps:${row.reps}`,
        row,
        row.load,
        "كغ",
        `الحمل عند ${row.reps} تكرارات`,
      );
      put(
        `${row.exerciseId}:load:${row.load}`,
        row,
        row.reps,
        "تكرار",
        `التكرارات عند ${row.load} كغ`,
      );
    } else if (row.load === 0) {
      put(`${row.exerciseId}:bodyweight`, row, row.reps, "تكرار", "تكرارات بوزن الجسم");
    }
  }
  return [...groups]
    .map(([id, group]) => ({
      id,
      title: group.title,
      unit: group.unit,
      detail: group.detail,
      points: sortPoints([...group.days.values()]),
    }))
    .sort(
      (a, b) =>
        b.points.length - a.points.length ||
        (b.points.at(-1)?.date ?? "").localeCompare(a.points.at(-1)?.date ?? "") ||
        a.id.localeCompare(b.id),
    );
}

export function comparison(series: JourneySeries) {
  const first = series.points[0]?.value ?? null;
  const current = series.points.at(-1)?.value ?? null;
  return {
    first,
    current,
    change: first != null && current != null ? roundValue(current - first) : null,
  };
}

export type JourneyState = "empty" | "start" | "stale" | "stable" | "improving" | "changed";
export function journeyState(
  series: JourneySeries,
  kind: JourneyKind,
  goal: string | null,
  now = Date.now(),
): JourneyState {
  if (!series.points.length) return "empty";
  const last = series.points.at(-1)!;
  if (last.date && now - Date.parse(last.date) > 14 * 86400_000) return "stale";
  if (series.points.length === 1) return "start";
  const { change } = comparison(series);
  if (change === 0) return "stable";
  if (kind === "strength") return change! > 0 ? "improving" : "changed";
  const target = (goal ?? "").toLowerCase();
  if (kind === "weight") {
    if (/fat|loss|cut|lose|خسارة|دهون/.test(target) && change! < 0) return "improving";
    if (/muscle|gain|bulk|عضل|زيادة وزن/.test(target) && change! > 0) return "improving";
  }
  if (
    kind === "measurements" &&
    ((series.id === "waist" && /fat|loss|waist|خصر|خسارة/.test(target) && change! < 0) ||
      (series.id === "hips" && /glute|مؤخر|أرداف/.test(target) && change! > 0))
  )
    return "improving";
  return "changed";
}

/** RTL timeline: the first record is at the right, the latest at the left. */
export function chartGeometry(points: JourneyPoint[]) {
  const values = points.map((p) => p.value);
  if (!values.length)
    return { points: [] as Array<{ x: number; y: number }>, ticks: [] as number[] };
  const lo = Math.min(...values),
    hi = Math.max(...values);
  const pad = Math.max((hi - lo) * 0.2, hi * 0.015, 0.5);
  const bottom = Math.max(0, lo - pad),
    top = hi + pad;
  const dates = points.map((p) => (p.date ? Date.parse(p.date) : NaN));
  const chronological = dates.every(Number.isFinite) && dates.at(-1)! > dates[0]!;
  const positions = points.map((p, index) => {
    const fraction =
      points.length < 2
        ? 0
        : chronological
          ? (dates[index]! - dates[0]!) / (dates.at(-1)! - dates[0]!)
          : index / (points.length - 1);
    return { x: 278 - fraction * 262, y: 138 - ((p.value - bottom) / (top - bottom)) * 114 };
  });
  return {
    points: positions,
    ticks: [top, top - (top - bottom) / 3, bottom + (top - bottom) / 3, bottom],
  };
}

export function formatJourneyValue(value: number | null, signed = false): string {
  if (value == null) return "—";
  const n = roundValue(value);
  return `${signed && n > 0 ? "+" : ""}${new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(n)}`;
}
export function formatJourneyDate(date: string | null, short = false): string {
  if (!date || !validDate(date)) return "التقييم الأولي";
  // Date-only workout records keep their calendar day; timestamps use the client's local time.
  const value = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T12:00:00`) : new Date(date);
  return new Intl.DateTimeFormat("ar", {
    day: "numeric",
    month: short ? "numeric" : "short",
    ...(short ? {} : { year: "numeric" }),
  }).format(value);
}
