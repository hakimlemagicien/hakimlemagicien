import { csvToList, listToCsv } from "@/lib/admin/admin-libraries";
import {
  COMPLEXITY_LEVELS,
  EQUIPMENT_STATES,
  EXECUTION_SIDES,
  LOADING_TYPES,
  MECHANICS,
  MOVEMENT_ROLES,
  PRESCRIPTION_MODES,
  V2_METADATA_STATUSES,
} from "@/lib/platform/exercise-library-v2";
import type { ExerciseDraft } from "@/lib/admin/exercise-save";

type Props = {
  draft: ExerciseDraft;
  errors: Record<string, string>;
  onChange: (patch: Partial<ExerciseDraft>) => void;
};

/** The raw fields the program engine reads, kept for rare manual fixes (folded by default). */
export function AdvancedFields({ draft, errors, onChange }: Props) {
  const select = (label: string, key: keyof ExerciseDraft, values: readonly string[], allowEmpty = true) => (
    <label className="cc-xl-field" key={String(key)}>
      <span>{label}</span>
      <select
        dir="ltr"
        value={(draft[key] as string | null) ?? ""}
        aria-invalid={Boolean(errors[String(key)])}
        onChange={(e) => onChange({ [key]: e.target.value || null } as Partial<ExerciseDraft>)}
      >
        {allowEmpty ? <option value="">—</option> : null}
        {values.map((v) => (
          <option key={v} value={v}>
            {v}
          </option>
        ))}
      </select>
      {errors[String(key)] ? <em>{errors[String(key)]}</em> : null}
    </label>
  );
  const bool = (label: string, key: keyof ExerciseDraft) => (
    <label className="cc-xl-field" key={String(key)}>
      <span>{label}</span>
      <select
        value={draft[key] == null ? "" : String(draft[key])}
        onChange={(e) => onChange({ [key]: e.target.value === "" ? null : e.target.value === "true" } as Partial<ExerciseDraft>)}
      >
        <option value="">غير معروف</option>
        <option value="true">نعم</option>
        <option value="false">لا</option>
      </select>
      {errors[String(key)] ? <em>{errors[String(key)]}</em> : null}
    </label>
  );
  const text = (label: string, key: keyof ExerciseDraft, list = false) => (
    <label className="cc-xl-field" key={String(key)}>
      <span>{label}</span>
      <input
        dir="ltr"
        value={list ? listToCsv((draft[key] as string[]) ?? []) : ((draft[key] as string | null) ?? "")}
        onChange={(e) => onChange({ [key]: list ? csvToList(e.target.value) : e.target.value } as Partial<ExerciseDraft>)}
      />
      {errors[String(key)] ? <em>{errors[String(key)]}</em> : null}
    </label>
  );

  return (
    <div className="cc-xl-advanced">
      {select("حالة المراجعة", "v2_metadata_status", V2_METADATA_STATUSES, false)}
      {text("العضلة (canonical)", "primary_muscle_canonical")}
      {select("دور الحركة", "primary_movement_role", MOVEMENT_ROLES)}
      {select("الميكانيكا", "mechanics", MECHANICS)}
      {text("مجموعة البدائل", "substitution_group")}
      {select("نوع التحميل", "loading_type", LOADING_TYPES)}
      {select("حالة المعدات", "equipment_state", EQUIPMENT_STATES, false)}
      {text("المعدات المطلوبة", "required_equipment", true)}
      {text("توافق المكان", "location_compatibility", true)}
      {bool("وزن الجسم", "is_bodyweight")}
      {bool("أحادي الجانب", "is_unilateral")}
      {select("تنفيذ الجانبين", "execution_sides", EXECUTION_SIDES)}
      {select("وضع الوصفة", "prescription_mode", PRESCRIPTION_MODES)}
      {bool("وصفة زمنية", "supports_timed_prescription")}
      {select("التعقيد", "complexity", COMPLEXITY_LEVELS)}
      {bool("مناسب للمبتدئين", "beginner_eligible")}
      {text("عضلات ثانوية", "secondary_muscles", true)}
      {text("YouTube", "youtube_url")}
      <label className="cc-xl-field">
        <span>المعرّف (ثابت)</span>
        <input dir="ltr" value={draft.external_id} readOnly />
      </label>
    </div>
  );
}
