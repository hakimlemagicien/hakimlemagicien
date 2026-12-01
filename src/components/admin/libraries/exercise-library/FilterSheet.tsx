import {
  DIFFICULTY_LABEL_AR,
  EMPTY_LIBRARY_FILTERS,
  TYPE_LABEL_AR,
  equipmentLabelAr,
  filterLibrary,
  sortMusclesForLibrary,
  optionCounts,
  type LibraryExercise,
  type LibraryFilters,
} from "@/lib/admin/exercise-library-index";
import { Chip, LibrarySheet } from "./LibrarySheet";

const TYPES = ["warmup", "strength", "cardio", "mobility"];
const DIFFICULTIES = ["beginner", "intermediate", "advanced"];

type ListKey = "muscles" | "difficulties" | "equipment" | "types";

export function FilterSheet({
  rows,
  filters,
  muscles,
  onChange,
  onClose,
}: {
  rows: LibraryExercise[];
  filters: LibraryFilters;
  muscles: Array<{ code: string; name_ar: string }>;
  onChange: (next: LibraryFilters) => void;
  onClose: () => void;
}) {
  const toggle = (key: ListKey, value: string) => {
    const list = filters[key];
    onChange({ ...filters, [key]: list.includes(value) ? list.filter((v) => v !== value) : [...list, value] });
  };
  const total = filterLibrary(rows, filters).length;

  const section = (title: string, key: ListKey, values: string[], label: (v: string) => string) => {
    const counts = optionCounts(rows, filters, key);
    const shown = values.filter((v) => (counts.get(v) ?? 0) > 0 || filters[key].includes(v));
    return (
      <section className="cc-xl-filter">
        <h3>{title}</h3>
        <div className="cc-xl-chips">
          {shown.map((v) => (
            <Chip key={v} on={filters[key].includes(v)} count={counts.get(v) ?? 0} onClick={() => toggle(key, v)}>
              {label(v)}
            </Chip>
          ))}
        </div>
      </section>
    );
  };

  // Most common equipment first (no equipment, dumbbells, barbell…), rare ones last.
  const equipmentTotals = new Map<string, number>();
  for (const r of rows) equipmentTotals.set(r.equipment ?? "NO_EQUIPMENT", (equipmentTotals.get(r.equipment ?? "NO_EQUIPMENT") ?? 0) + 1);
  const equipmentValues = [...equipmentTotals.keys()].sort((a, b) =>
    a === "NO_EQUIPMENT" ? -1 : b === "NO_EQUIPMENT" ? 1 : (equipmentTotals.get(b) ?? 0) - (equipmentTotals.get(a) ?? 0),
  );
  const muscleName = new Map(muscles.map((m) => [m.code, m.name_ar]));

  return (
    <LibrarySheet
      label="فلترة التمارين"
      title="فلترة"
      subtitle="اجمع أكثر من خيار. الرقم بجانب كل خيار = عدد التمارين."
      onClose={onClose}
      height="86dvh"
      footer={
        <div className="cc-xl-foot-row">
          <button
            type="button"
            className="cc-btn cc-btn--ghost"
            onClick={() =>
              onChange({
                ...EMPTY_LIBRARY_FILTERS,
                query: filters.query,
                gender: filters.gender,
                place: filters.place,
                missingVideo: filters.missingVideo,
              })
            }
          >
            مسح الكل
          </button>
          <button type="button" className="cc-btn cc-btn--primary" onClick={onClose}>
            عرض {total} تمرين
          </button>
        </div>
      }
    >
      {section("العضلة", "muscles", sortMusclesForLibrary(muscles.map((m) => m.code)), (v) => muscleName.get(v) ?? v)}
      {section("الصعوبة", "difficulties", DIFFICULTIES, (v) => DIFFICULTY_LABEL_AR[v] ?? v)}
      {section("المعدات", "equipment", equipmentValues, equipmentLabelAr)}
      {section("النوع", "types", TYPES, (v) => TYPE_LABEL_AR[v] ?? v)}
      <section className="cc-xl-filter">
        <h3>الحالة</h3>
        <div className="cc-xl-chips">
          <Chip on={filters.status === "active"} onClick={() => onChange({ ...filters, status: "active" })}>
            مفعّل
          </Chip>
          <Chip on={filters.status === "archived"} onClick={() => onChange({ ...filters, status: "archived" })}>
            مسودة / مؤرشف
          </Chip>
          <Chip on={filters.status === "all"} onClick={() => onChange({ ...filters, status: "all" })}>
            الكل
          </Chip>
        </div>
      </section>
      <section className="cc-xl-filter">
        <h3>الاستخدام</h3>
        <div className="cc-xl-chips">
          <Chip on={filters.inPrograms} onClick={() => onChange({ ...filters, inPrograms: !filters.inPrograms })}>
            مستخدم في برامج {filters.gender === "female" ? "النساء" : "الرجال"}
          </Chip>
        </div>
      </section>
    </LibrarySheet>
  );
}
