import { Home, Dumbbell } from "lucide-react";
import { useState } from "react";
import { DIFFICULTY_LABEL_AR, TYPE_LABEL_AR, equipmentLabelAr } from "@/lib/admin/exercise-library-index";
import {
  MAIN_EQUIPMENT,
  OTHER_EQUIPMENT,
  locationFor,
  movementPresetsFor,
  type AuthoringAnswers,
} from "@/lib/admin/exercise-authoring";
import { Chip } from "./LibrarySheet";

/** Equipment: tap to add/remove. "بدون معدات" clears the rest. The first chosen is the main one. */
export function EquipmentPicker({ value, onChange }: { value: string[]; onChange: (next: string[]) => void }) {
  const [more, setMore] = useState(() => value.some((v) => (OTHER_EQUIPMENT as readonly string[]).includes(v)));
  const toggle = (key: string) => {
    if (key === "NO_EQUIPMENT") return onChange(["NO_EQUIPMENT"]);
    const rest = value.filter((v) => v !== "NO_EQUIPMENT");
    const next = rest.includes(key) ? rest.filter((v) => v !== key) : [...rest, key];
    onChange(next.length ? next : ["NO_EQUIPMENT"]);
  };
  const home = locationFor(value).includes("HOME");
  return (
    <div className="cc-xl-picker">
      <div className="cc-xl-chips">
        {MAIN_EQUIPMENT.map((key) => (
          <Chip key={key} on={value.includes(key)} onClick={() => toggle(key)}>
            {equipmentLabelAr(key)}
          </Chip>
        ))}
        {!more ? (
          <button type="button" className="cc-xl-chip cc-xl-chip--more" onClick={() => setMore(true)}>
            أخرى…
          </button>
        ) : null}
      </div>
      {more ? (
        <div className="cc-xl-chips">
          {OTHER_EQUIPMENT.map((key) => (
            <Chip key={key} on={value.includes(key)} onClick={() => toggle(key)}>
              {equipmentLabelAr(key)}
            </Chip>
          ))}
        </div>
      ) : null}
      <p className={`cc-xl-derived${home ? " is-home" : ""}`}>
        {home ? <Home aria-hidden /> : <Dumbbell aria-hidden />}
        {home ? "يظهر في برامج المنزل والصالة" : "للصالة فقط — لن يدخل برامج المنزل"}
      </p>
    </div>
  );
}

export function MovementPicker({
  muscleCode,
  value,
  onChange,
}: {
  muscleCode: string;
  value: string | null;
  onChange: (key: string) => void;
}) {
  const presets = movementPresetsFor(muscleCode);
  return (
    <div className="cc-xl-chips">
      {presets.map((p) => (
        <Chip key={p.key} on={value === p.key} onClick={() => onChange(p.key)}>
          {p.label_ar}
        </Chip>
      ))}
    </div>
  );
}

export function TypePicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="cc-xl-chips">
      {["warmup", "strength", "cardio", "mobility"].map((t) => (
        <Chip key={t} on={value === t} onClick={() => onChange(t)}>
          {TYPE_LABEL_AR[t]}
        </Chip>
      ))}
    </div>
  );
}

export function DifficultyPicker({ value, onChange }: { value: string | null; onChange: (v: AuthoringAnswers["difficulty"]) => void }) {
  return (
    <div className="cc-xl-chips">
      {(["beginner", "intermediate", "advanced"] as const).map((d) => (
        <Chip key={d} on={value === d} onClick={() => onChange(d)}>
          {DIFFICULTY_LABEL_AR[d]}
        </Chip>
      ))}
    </div>
  );
}

const SIDES: Array<[AuthoringAnswers["sides"], string]> = [
  ["BILATERAL", "الجانبان معاً"],
  ["ALTERNATING", "تبديل بين الجانبين"],
  ["LEFT_RIGHT_SEPARATE", "كل جانب على حدة"],
];

export function MeasurePicker({
  type,
  measure,
  seconds,
  sides,
  onChange,
}: {
  type: string;
  measure: "reps" | "time";
  seconds: number;
  sides: AuthoringAnswers["sides"];
  onChange: (next: { measure: "reps" | "time"; seconds: number; sides: AuthoringAnswers["sides"] }) => void;
}) {
  const forcedTime = type === "warmup" || type === "mobility";
  const m = forcedTime ? "time" : measure;
  return (
    <div className="cc-xl-picker">
      <div className="cc-xl-seg" role="group" aria-label="طريقة القياس">
        <button type="button" className={m === "reps" ? "is-on" : ""} disabled={forcedTime} onClick={() => onChange({ measure: "reps", seconds, sides })}>
          بالتكرارات
        </button>
        <button type="button" className={m === "time" ? "is-on" : ""} onClick={() => onChange({ measure: "time", seconds, sides })}>
          بالوقت
        </button>
      </div>
      {forcedTime ? <p className="cc-xl-hint">الإحماء والمرونة تُنفّذ دائماً بالوقت.</p> : null}
      {m === "time" ? (
        <label className="cc-xl-field">
          <span>المدة بالثواني</span>
          <input
            type="number"
            inputMode="numeric"
            min={5}
            step={5}
            value={seconds}
            onChange={(e) => onChange({ measure: m, seconds: Number(e.target.value) || 0, sides })}
          />
        </label>
      ) : null}
      <div className="cc-xl-chips">
        {SIDES.map(([key, label]) => (
          <Chip key={key} on={sides === key} onClick={() => onChange({ measure: m, seconds, sides: key })}>
            {label}
          </Chip>
        ))}
      </div>
    </div>
  );
}

/** Extra values besides the primary one (multi-select). The primary is shown disabled with «أساسي». */
export function ExtraPicker({
  options,
  primary,
  value,
  onChange,
}: {
  options: Array<[string, string]>;
  primary: string;
  value: string[];
  onChange: (next: string[]) => void;
}) {
  return (
    <div className="cc-xl-chips">
      {options
        .filter(([key]) => key !== primary)
        .map(([key, label]) => (
          <Chip key={key} on={value.includes(key)} onClick={() => onChange(value.includes(key) ? value.filter((v) => v !== key) : [...value, key])}>
            {value.includes(key) ? "✓ " : "+ "}
            {label}
          </Chip>
        ))}
    </div>
  );
}

export const TYPE_OPTIONS: Array<[string, string]> = [
  ["warmup", "إحماء"],
  ["strength", "قوة"],
  ["cardio", "كارديو"],
  ["mobility", "مرونة"],
];
