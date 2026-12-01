/**
 * Phase 2 of «البرامج التدريبية» (owner request 2026-11-30): edit one session of a program version
 * from the phone — swap, remove, add, reorder, sets / reps / rest — with live checks that mirror the
 * server (admin_program_save_day) and template-integrity.test.ts. Saving reaches new clients only.
 */
import { AnimatePresence, motion } from "framer-motion";
import {
  femaleVideoState,
  fetchExerciseLibraryIndex,
  maleVideoState,
  normalizeArabic,
  sortMusclesForLibrary,
  DIFFICULTY_LABEL_AR,
  type LibraryExercise,
  type VideoState,
} from "@/lib/admin/exercise-library-index";
import { fetchExerciseFilterOptions } from "@/lib/admin/admin-exercises-api";
import { ExerciseAddWizard } from "@/components/admin/libraries/exercise-library/ExerciseAddWizard";
import { ExerciseDetailSheet } from "@/components/admin/libraries/exercise-library/ExerciseDetailSheet";
import { ExerciseThumbMedia } from "@/components/admin/exercise-media/UploadedVideoFrame";
import {
  AlertTriangle,
  Eye,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Dumbbell,
  Minus,
  Plus,
  Repeat,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  fetchExerciseChoices,
  saveProgramDay,
  type ExerciseChoice,
  type ReviewExercise,
} from "@/lib/admin/admin-templates-review";

type Row = {
  key: string;
  exercise_id: string;
  external_id: string;
  name_ar: string;
  role: string;
  sets: number;
  reps_min: number | null;
  reps_max: number | null;
  reps_label: string | null;
  rest_seconds: number | null;
  notes_ar: string | null;
  movement: string | null;
  places: string[] | null;
  video_status: string | null;
  female_video: string | null;
};

const ROLE_AR: Record<string, string> = {
  GENERAL_WARM_UP: "إحماء",
  TARGETED_DYNAMIC_WARM_UP: "إحماء",
  EXERCISE_SPECIFIC_RAMP_UP: "تمهيد",
  MAIN_RESISTANCE: "رئيسي",
  POWER_SKILL_BLOCK: "قوة انفجارية",
  POST_WORKOUT_CARDIO: "كارديو",
};
const REPEAT_OK = new Set(["EXERCISE_SPECIFIC_RAMP_UP", "POST_WORKOUT_CARDIO", "GENERAL_WARM_UP"]);

/** Role of a newly added exercise from its library type (warm-ups no longer land as «رئيسي»). */
function roleForType(type: string | null | undefined): string {
  if (type === "warmup" || type === "mobility") return "GENERAL_WARM_UP";
  if (type === "cardio") return "POST_WORKOUT_CARDIO";
  return "MAIN_RESISTANCE";
}
const ROLE_CHOICES: Array<[string, string]> = [
  ["GENERAL_WARM_UP", "إحماء"],
  ["MAIN_RESISTANCE", "رئيسي"],
  ["POST_WORKOUT_CARDIO", "كارديو"],
];
function roleGroup(role: string): string {
  if (role === "GENERAL_WARM_UP" || role === "TARGETED_DYNAMIC_WARM_UP" || role === "EXERCISE_SPECIFIC_RAMP_UP") return "GENERAL_WARM_UP";
  if (role === "POST_WORKOUT_CARDIO") return "POST_WORKOUT_CARDIO";
  return "MAIN_RESISTANCE";
}
/** Colour family of a role: warm-up = yellow, main = green, cardio = red (owner request 2026-12-01). */
export function roleTone(role: string | null | undefined): "warmup" | "main" | "cardio" {
  const g = roleGroup(role ?? "MAIN_RESISTANCE");
  return g === "GENERAL_WARM_UP" ? "warmup" : g === "POST_WORKOUT_CARDIO" ? "cardio" : "main";
}

const TYPE_FILTERS: Array<[string, string]> = [
  ["", "الكل"],
  ["warmup", "إحماء"],
  ["strength", "رئيسي"],
  ["cardio", "كارديو"],
  ["mobility", "مرونة"],
];

function choiceVideo(c: ExerciseChoice): { male: VideoState; female: VideoState } {
  return {
    male: maleVideoState({ external_id: c.external_id, video_status: c.video_status ?? "" }),
    female: femaleVideoState({
      external_id: c.external_id,
      female_video_status: c.female_video,
      female_video_path: String(c.female_video ?? "").toUpperCase() === "READY" ? "uploaded" : null,
    }),
  };
}

const MOVEMENT_AR: Record<string, string> = {
  HORIZONTAL_PUSH: "دفع أفقي",
  VERTICAL_PUSH: "دفع عمودي",
  HORIZONTAL_PULL: "سحب أفقي",
  VERTICAL_PULL: "سحب عمودي",
  SQUAT: "سكوات",
  HINGE: "مفصل الورك",
  LUNGE: "اندفاع",
  HIP_EXTENSION: "مدّ الورك",
  HIP_ABDUCTION: "تبعيد الورك",
  KNEE_FLEXION: "ثني الركبة",
  KNEE_EXTENSION: "مدّ الركبة",
  ELBOW_FLEXION: "ثني الكوع",
  ELBOW_EXTENSION: "مدّ الكوع",
  CORE: "جذع",
};

function homeSafe(places: string[] | null | undefined): boolean {
  const p = places ?? [];
  return p.includes("HOME") || p.includes("NO_EQUIPMENT");
}

function hasClientVideo(
  x: { video_status: string | null; female_video: string | null },
  preferFemale: boolean,
): boolean {
  const standard = String(x.video_status ?? "").toLowerCase() === "ready";
  const female = String(x.female_video ?? "").toUpperCase() === "READY";
  return preferFemale ? standard || female : standard;
}

/** «40 ث» / «2 د» → «40 sec» / «2 min» (the label clients read). */
function normalizeTimeLabel(text: string): string {
  return text
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/\s*(ث|ثانية|ثواني)\b/g, " sec")
    .replace(/\s*(د|دقيقة|دقائق)\b/g, " min")
    .replace(/\s+/g, " ")
    .trim();
}

function displayLabel(label: string | null): string {
  return (label ?? "").replace(/\s*sec\b/gi, " ث").replace(/\s*min\b/gi, " د");
}

let keySeq = 0;
const nextKey = () => `r${(keySeq += 1)}`;

function fromReview(ex: ReviewExercise): Row {
  return {
    key: nextKey(),
    exercise_id: ex.id,
    external_id: ex.external_id,
    name_ar: ex.name_ar,
    role: ex.role ?? "MAIN_RESISTANCE",
    sets: ex.sets ?? 1,
    reps_min: ex.reps_min ?? null,
    reps_max: ex.reps_max ?? null,
    reps_label: ex.reps ?? null,
    rest_seconds: ex.rest_seconds ?? null,
    notes_ar: ex.notes_ar ?? null,
    movement: ex.movement ?? null,
    places: ex.places ?? null,
    video_status: ex.video_status,
    female_video: ex.female_video,
  };
}

type Issue = { tone: "bad" | "warn"; text: string; key?: string };

function checkSession(rows: Row[], env: string, preferFemale: boolean): Issue[] {
  const issues: Issue[] = [];
  if (env === "HOME") {
    for (const r of rows)
      if (!homeSafe(r.places))
        issues.push({ tone: "bad", text: `${r.name_ar}: يحتاج جيم`, key: r.key });
  }
  const seen = new Map<string, string>();
  for (const r of rows) {
    if (REPEAT_OK.has(r.role)) continue;
    if (seen.has(r.external_id))
      issues.push({ tone: "bad", text: `${r.name_ar}: مكرر في الحصة`, key: r.key });
    seen.set(r.external_id, r.key);
  }
  if (!rows.some((r) => r.role === "MAIN_RESISTANCE"))
    issues.push({ tone: "bad", text: "لا يوجد تمرين رئيسي" });
  for (const r of rows) {
    if (r.reps_min == null && !(r.reps_label ?? "").trim())
      issues.push({ tone: "bad", text: `${r.name_ar}: أدخل التكرار أو الوقت`, key: r.key });
    if (r.reps_min != null && r.reps_max != null && r.reps_min > r.reps_max)
      issues.push({ tone: "bad", text: `${r.name_ar}: أقل تكرار أكبر من الأعلى`, key: r.key });
  }
  const noVideo = rows.filter((r) => !hasClientVideo(r, preferFemale)).length;
  if (noVideo)
    issues.push({
      tone: "warn",
      text: `${noVideo} ${noVideo === 1 ? "تمرين" : "تمارين"} بلا فيديو ${preferFemale ? "" : "رجالي "}للعميل`,
    });
  return issues;
}

export function ProgramSessionEditor({
  templateId,
  templateUpdatedAt,
  environment,
  preferFemale,
  day,
  sessionTitle,
  exercises,
  thumbFor,
  onCancel,
  onSaved,
}: {
  templateId: string;
  templateUpdatedAt: string | null;
  environment: string;
  preferFemale: boolean;
  day: number;
  sessionTitle: string | null;
  exercises: ReviewExercise[];
  thumbFor: (ex: { external_id: string }) => string | null;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const [rows, setRows] = useState<Row[]>(() => exercises.map(fromReview));
  const [choices, setChoices] = useState<ExerciseChoice[] | null>(null);
  const [picker, setPicker] = useState<{ mode: "swap" | "add"; key?: string } | null>(null);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // 2026-12-01: open an exercise (video, upload, details) or create a new one without leaving the editor.
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [mediaVersion, setMediaVersion] = useState(0);
  const [creatingExercise, setCreatingExercise] = useState(false);
  const [libraryRows, setLibraryRows] = useState<LibraryExercise[] | null>(null);
  const [muscles, setMuscles] = useState<Array<{ id: string; code: string; name_ar: string }>>([]);
  const loadLibrary = () =>
    Promise.all([fetchExerciseLibraryIndex(), muscles.length ? Promise.resolve(null) : fetchExerciseFilterOptions()])
      .then(([rowsIndex, opts]) => {
        setLibraryRows(rowsIndex);
        if (opts) setMuscles(opts.muscles.map((m) => ({ id: m.id, code: m.code, name_ar: m.name_ar })));
      })
      .catch(() => undefined);
  const reloadChoices = () =>
    fetchExerciseChoices()
      .then(setChoices)
      .catch(() => undefined);

  useEffect(() => {
    let cancelled = false;
    fetchExerciseChoices()
      .then((list) => {
        if (!cancelled) setChoices(list);
      })
      .catch(() => {
        if (!cancelled) setError("تعذر تحميل مكتبة التمارين.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const issues = useMemo(
    () => checkSession(rows, environment, preferFemale),
    [rows, environment, preferFemale],
  );
  const blocking = issues.filter((i) => i.tone === "bad");
  const badKeys = new Set(blocking.map((i) => i.key).filter(Boolean));
  const dirty = useMemo(() => {
    const now = rows.map((r) =>
      [r.exercise_id, r.role, r.sets, r.reps_min, r.reps_max, r.reps_label, r.rest_seconds].join(
        "|",
      ),
    );
    const was = exercises.map((e) =>
      [
        e.id,
        e.role ?? "MAIN_RESISTANCE",
        e.sets ?? 1,
        e.reps_min ?? null,
        e.reps_max ?? null,
        e.reps ?? null,
        e.rest_seconds ?? null,
      ].join("|"),
    );
    return now.join("~") !== was.join("~");
  }, [rows, exercises]);

  const update = (key: string, patch: Partial<Row>) =>
    setRows((list) => list.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const move = (key: string, delta: -1 | 1) =>
    setRows((list) => {
      const i = list.findIndex((r) => r.key === key);
      const j = i + delta;
      if (i < 0 || j < 0 || j >= list.length) return list;
      const next = [...list];
      [next[i], next[j]] = [next[j]!, next[i]!];
      return next;
    });
  const remove = (key: string) => setRows((list) => list.filter((r) => r.key !== key));

  const appendRow = (c: ExerciseChoice) => {
    const timed = c.timed || c.type === "warmup" || c.type === "mobility";
    setRows((list) => [
      ...list,
      {
        key: nextKey(),
        exercise_id: c.id,
        external_id: c.external_id,
        name_ar: c.name_ar,
        movement: c.movement,
        places: c.places,
        video_status: c.video_status,
        female_video: c.female_video,
        role: roleForType(c.type),
        sets: c.type === "warmup" || c.type === "mobility" ? 1 : 3,
        reps_min: timed ? null : 8,
        reps_max: timed ? null : 12,
        reps_label: timed ? (c.type === "cardio" ? "10 min" : "30-45 sec") : "8-12",
        rest_seconds: c.type === "warmup" || c.type === "mobility" ? 15 : 90,
        notes_ar: null,
      },
    ]);
  };

  const pick = (c: ExerciseChoice) => {
    if (picker?.mode === "swap" && picker.key) {
      update(picker.key, {
        exercise_id: c.id,
        external_id: c.external_id,
        name_ar: c.name_ar,
        movement: c.movement,
        places: c.places,
        video_status: c.video_status,
        female_video: c.female_video,
      });
    } else {
      appendRow(c);
    }
    setPicker(null);
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await saveProgramDay({
        templateId,
        day,
        expectedUpdatedAt: templateUpdatedAt,
        rows: rows.map((r) => ({
          exercise_id: r.exercise_id,
          activity_role: r.role,
          sets: r.sets,
          reps_min: r.reps_min,
          reps_max: r.reps_max,
          reps_label: r.reps_min == null ? normalizeTimeLabel(r.reps_label ?? "") : null,
          rest_seconds: r.rest_seconds,
          notes_ar: r.notes_ar,
        })),
      });
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر حفظ الحصة.");
    } finally {
      setSaving(false);
    }
  };

  const pickerRow = picker?.key ? rows.find((r) => r.key === picker.key) : undefined;

  return (
    <div className="cc-sess-edit">
      <p className="cc-sess-edit__note">
        تعديل «{sessionTitle ?? `الحصة ${day}`}». الحفظ يصل للعملاء الجدد فقط، والحاليون يبقون على
        نسختهم.
      </p>

      <ul className="cc-sess-edit__list">
        {rows.map((r, i) => {
          const thumb = thumbFor(r);
          const open = editingKey === r.key;
          return (
            <li key={r.key} className="cc-sess-row" data-bad={badKeys.has(r.key)} data-role={roleTone(r.role)}>
              <div className="cc-sess-row__main">
                <span className="cc-sess-row__order">
                  <button
                    type="button"
                    aria-label="أعلى"
                    disabled={i === 0}
                    onClick={() => move(r.key, -1)}
                  >
                    <ArrowUp aria-hidden />
                  </button>
                  <button
                    type="button"
                    aria-label="أسفل"
                    disabled={i === rows.length - 1}
                    onClick={() => move(r.key, 1)}
                  >
                    <ArrowDown aria-hidden />
                  </button>
                </span>
                <button
                  type="button"
                  className="cc-sess-row__thumb cc-sess-row__thumb--btn"
                  aria-label={`معاينة ${r.name_ar} والفيديو`}
                  onClick={() => {
                    setPreviewId(r.exercise_id);
                    void loadLibrary();
                  }}
                >
                  <ExerciseThumbMedia ex={r} preferFemale={preferFemale} still={thumb} version={mediaVersion} />
                  <Eye className="cc-sess-row__eye" aria-hidden />
                </button>
                <button
                  type="button"
                  className="cc-sess-row__body"
                  onClick={() => setEditingKey(open ? null : r.key)}
                  aria-expanded={open}
                >
                  <b>
                    <bdi>{r.name_ar}</bdi>
                  </b>
                  <small>
                    <span className="cc-sess-row__role" data-role={roleTone(r.role)}>{ROLE_AR[r.role] ?? "تمرين"}</span>
                    <span dir="ltr">
                      {r.sets} ×{" "}
                      {r.reps_min != null
                        ? r.reps_max != null && r.reps_max !== r.reps_min
                          ? `${r.reps_min}–${r.reps_max}`
                          : r.reps_min
                        : displayLabel(r.reps_label)}
                    </span>
                    {r.rest_seconds != null ? <span>· راحة {r.rest_seconds}ث</span> : null}
                  </small>
                </button>
                <span className="cc-sess-row__acts">
                  <button
                    type="button"
                    className="is-swap"
                    aria-label={`استبدال ${r.name_ar}`}
                    onClick={() => setPicker({ mode: "swap", key: r.key })}
                  >
                    <Repeat aria-hidden />
                  </button>
                  <button
                    type="button"
                    aria-label={`حذف ${r.name_ar}`}
                    onClick={() => remove(r.key)}
                  >
                    <Trash2 aria-hidden />
                  </button>
                </span>
              </div>
              <AnimatePresence initial={false}>
                {open ? (
                  <motion.div
                    className="cc-sess-row__edit"
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                  >
                    <div className="cc-sess-row__roles" role="group" aria-label="دور التمرين في الحصة">
                      {ROLE_CHOICES.map(([role, label]) => (
                        <button
                          key={role}
                          type="button"
                          className={roleGroup(r.role) === role ? "is-on" : undefined}
                          data-role={roleTone(role)}
                          onClick={() => update(r.key, { role })}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    <Stepper
                      label="المجموعات"
                      value={r.sets}
                      min={1}
                      max={10}
                      onChange={(v) => update(r.key, { sets: v })}
                    />
                    {r.reps_min != null ? (
                      <>
                        <Stepper
                          label="أقل تكرار"
                          value={r.reps_min}
                          min={1}
                          max={100}
                          onChange={(v) =>
                            update(r.key, { reps_min: v, reps_max: Math.max(v, r.reps_max ?? v) })
                          }
                        />
                        <Stepper
                          label="أعلى تكرار"
                          value={r.reps_max ?? r.reps_min}
                          min={r.reps_min}
                          max={100}
                          onChange={(v) => update(r.key, { reps_max: v })}
                        />
                        <button
                          type="button"
                          className="cc-sess-row__switch"
                          onClick={() =>
                            update(r.key, {
                              reps_min: null,
                              reps_max: null,
                              reps_label: "30-45 sec",
                            })
                          }
                        >
                          بالوقت بدل التكرار
                        </button>
                      </>
                    ) : (
                      <>
                        <label className="cc-sess-row__field">
                          <span>المدة</span>
                          <input
                            value={displayLabel(r.reps_label)}
                            placeholder="مثال: 40 ث أو 10 د"
                            onChange={(e) =>
                              update(r.key, { reps_label: normalizeTimeLabel(e.target.value) })
                            }
                          />
                        </label>
                        <button
                          type="button"
                          className="cc-sess-row__switch"
                          onClick={() =>
                            update(r.key, { reps_min: 8, reps_max: 12, reps_label: "8-12" })
                          }
                        >
                          بالتكرار بدل الوقت
                        </button>
                      </>
                    )}
                    <Stepper
                      label="الراحة (ث)"
                      value={r.rest_seconds ?? 0}
                      min={0}
                      max={300}
                      step={15}
                      onChange={(v) => update(r.key, { rest_seconds: v })}
                    />
                  </motion.div>
                ) : null}
              </AnimatePresence>
            </li>
          );
        })}
      </ul>

      <button
        type="button"
        className="cc-sess-edit__add"
        onClick={() => setPicker({ mode: "add" })}
      >
        <Plus aria-hidden /> إضافة تمرين
      </button>

      <section className="cc-sess-checks" aria-label="فحص الجودة">
        {issues.length === 0 ? (
          <p className="is-ok">
            <CheckCircle2 aria-hidden /> الحصة سليمة
          </p>
        ) : (
          issues.map((i, index) => (
            <p key={index} className={i.tone === "bad" ? "is-bad" : "is-warn"}>
              <AlertTriangle aria-hidden /> {i.text}
            </p>
          ))
        )}
      </section>

      {error ? <p className="cc-goal-error">{error}</p> : null}

      <div className="cc-sess-edit__foot">
        <button type="button" className="cc-btn cc-btn--ghost" onClick={onCancel} disabled={saving}>
          إلغاء
        </button>
        <button
          type="button"
          className="cc-btn cc-btn--primary"
          disabled={saving || !dirty || blocking.length > 0}
          onClick={() => void save()}
        >
          {saving ? "جارٍ الحفظ…" : blocking.length ? "أصلح الأخطاء أولاً" : "حفظ الحصة"}
        </button>
      </div>

      <AnimatePresence>
        {picker ? (
          <ExercisePicker
            mode={picker.mode}
            current={pickerRow}
            environment={environment}
            preferFemale={preferFemale}
            choices={choices}
            inSession={
              new Set(rows.filter((r) => !REPEAT_OK.has(r.role)).map((r) => r.external_id))
            }
            thumbFor={thumbFor}
            onClose={() => setPicker(null)}
            onPick={pick}
            onCreateNew={() => {
              setCreatingExercise(true);
              void loadLibrary();
            }}
          />
        ) : null}
      </AnimatePresence>

      <AnimatePresence>
        {previewId ? (
          <ExerciseDetailSheet
            key={`preview-${previewId}`}
            z={120}
            exerciseId={previewId}
            indexRow={libraryRows?.find((x) => x.id === previewId) ?? null}
            muscles={muscles}
            onClose={() => setPreviewId(null)}
            onChanged={() => {
              setMediaVersion((v) => v + 1);
              void loadLibrary();
              void reloadChoices().then(() => undefined);
              // keep the row's video badge in sync after an upload
              void fetchExerciseChoices().then((list) => {
                const c = list.find((x) => x.id === previewId);
                if (c)
                  setRows((all) =>
                    all.map((row) =>
                      row.exercise_id === c.id
                        ? { ...row, name_ar: c.name_ar, video_status: c.video_status, female_video: c.female_video }
                        : row,
                    ),
                  );
              });
            }}
          />
        ) : null}
        {creatingExercise ? (
          <ExerciseAddWizard
            key="new-exercise"
            z={120}
            muscles={sortMusclesForLibrary(muscles.map((m) => m.code)).map((code) => muscles.find((m) => m.code === code)!)}
            existing={libraryRows ?? []}
            onClose={() => setCreatingExercise(false)}
            onCreated={() => undefined}
            onOpenExercise={(id) => {
              setCreatingExercise(false);
              setPreviewId(id);
            }}
            onFinished={(created) => {
              void reloadChoices().then(() => {
                if (!created.active) {
                  setError("حُفظ التمرين الجديد كمسودة. فعّله من «مكتبة التمارين» ثم أضفه للحصة.");
                  return;
                }
                void fetchExerciseChoices().then((list) => {
                  setChoices(list);
                  const c = list.find((x) => x.id === created.id);
                  if (c) {
                    appendRow(c);
                    setPicker(null);
                  }
                });
              });
            }}
          />
        ) : null}
      </AnimatePresence>
    </div>
  );
}

function Stepper({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
}) {
  return (
    <div className="cc-stepper">
      <span>{label}</span>
      <div>
        <button
          type="button"
          aria-label={`إنقاص ${label}`}
          disabled={value - step < min}
          onClick={() => onChange(Math.max(min, value - step))}
        >
          <Minus aria-hidden />
        </button>
        <b>{value}</b>
        <button
          type="button"
          aria-label={`زيادة ${label}`}
          disabled={value + step > max}
          onClick={() => onChange(Math.min(max, value + step))}
        >
          <Plus aria-hidden />
        </button>
      </div>
    </div>
  );
}

function ExercisePicker({
  mode,
  current,
  environment,
  preferFemale,
  choices,
  inSession,
  thumbFor,
  onClose,
  onPick,
  onCreateNew,
}: {
  mode: "swap" | "add";
  current: Row | undefined;
  environment: string;
  preferFemale: boolean;
  choices: ExerciseChoice[] | null;
  inSession: Set<string>;
  thumbFor: (ex: { external_id: string }) => string | null;
  onClose: () => void;
  onPick: (c: ExerciseChoice) => void;
  onCreateNew: () => void;
}) {
  const [query, setQuery] = useState("");
  const [sameMove, setSameMove] = useState(mode === "swap" && Boolean(current?.movement));
  // 2026-12-01 filters: type (warm-up / main / cardio / mobility), muscle, and which video exists.
  const [type, setType] = useState("");
  const [muscle, setMuscle] = useState("");
  // Owner request 2026-12-01: build programs from exercises that already have a real video. Men's templates
  // start on «بفيديو رجالي»; women's on «بفيديو حقيقي» (female or men's — women's programs fall back to it).
  const defaultVideo: "male" | "any" = preferFemale ? "any" : "male";
  const [video, setVideo] = useState<"" | "male" | "female" | "any" | "none">(defaultVideo);
  const q = query.trim();

  const muscleChips = useMemo(() => {
    const names = new Map<string, string>();
    for (const c of choices ?? []) if (c.muscle_code && c.muscle_name_ar) names.set(c.muscle_code, c.muscle_name_ar);
    return sortMusclesForLibrary([...names.keys()])
      .filter((code) => !["warm_up", "cardio", "mobility"].includes(code))
      .map((code) => [code, names.get(code)!] as const);
  }, [choices]);

  const { list, hiddenGym, total } = useMemo(() => {
    const all = choices ?? [];
    let hiddenGym = 0;
    const out = all.filter((c) => {
      if (current && c.external_id === current.external_id) return false;
      if (inSession.has(c.external_id)) return false;
      if (environment === "HOME" && !homeSafe(c.places)) {
        hiddenGym += 1;
        return false;
      }
      if (sameMove && current?.movement && c.movement !== current.movement) return false;
      if (type && (c.type ?? "strength") !== type && !(c.also_types ?? []).includes(type)) return false;
      if (muscle && c.muscle_code !== muscle && !(c.also_muscles ?? []).includes(muscle)) return false;
      if (video) {
        const v = choiceVideo(c);
        if (video === "male" && v.male !== "ready") return false;
        if (video === "female" && v.female !== "ready") return false;
        if (video === "any" && v.male !== "ready" && v.female !== "ready") return false;
        if (video === "none" && (v.male === "ready" || v.female === "ready")) return false;
      }
      if (q) {
        const hay = normalizeArabic(`${c.name_ar} ${c.external_id} ${c.muscle_name_ar ?? ""}`);
        if (!normalizeArabic(q).split(/\s+/).every((w) => hay.includes(w))) return false;
      }
      return true;
    });
    out.sort(
      (a, b) =>
        Number(hasClientVideo(b, preferFemale)) - Number(hasClientVideo(a, preferFemale)) ||
        Number(Boolean(b.beginner)) - Number(Boolean(a.beginner)) ||
        a.name_ar.localeCompare(b.name_ar, "ar"),
    );
    return { list: out.slice(0, 120), hiddenGym, total: out.length };
  }, [choices, current, inSession, environment, sameMove, type, muscle, video, q, preferFemale]);
  const withoutVideoFilter = useMemo(() => {
    if (!video || video === "none") return 0;
    return (choices ?? []).filter((c) => {
      if (current && c.external_id === current.external_id) return false;
      if (inSession.has(c.external_id)) return false;
      if (environment === "HOME" && !homeSafe(c.places)) return false;
      if (type && (c.type ?? "strength") !== type && !(c.also_types ?? []).includes(type)) return false;
      if (muscle && c.muscle_code !== muscle && !(c.also_muscles ?? []).includes(muscle)) return false;
      if (sameMove && current?.movement && c.movement !== current.movement) return false;
      if (q) {
        const hay = normalizeArabic(`${c.name_ar} ${c.external_id} ${c.muscle_name_ar ?? ""}`);
        if (!normalizeArabic(q).split(/\s+/).every((w) => hay.includes(w))) return false;
      }
      return true;
    }).length;
  }, [choices, current, inSession, environment, type, muscle, video, sameMove, q]);
  const hiddenNoVideo = Math.max(0, withoutVideoFilter - total);

  const filtered = Boolean(type || muscle || video || (sameMove && current?.movement));

  return (
    <motion.div
      className="cc-tpl-sheet__upload-panel cc-ex-picker"
      initial={{ y: "100%" }}
      animate={{ y: 0 }}
      exit={{ y: "100%" }}
      transition={{ type: "spring", stiffness: 320, damping: 32 }}
    >
      <div className="cc-focus-clients__sheet-head">
        <strong>
          {mode === "swap" && current ? (
            <>
              استبدال: <bdi>{current.name_ar}</bdi>
            </>
          ) : (
            "إضافة تمرين"
          )}
        </strong>
        <button type="button" aria-label="إغلاق" onClick={onClose}>
          <X aria-hidden />
        </button>
      </div>
      <label className="cc-ex-picker__search">
        <Search aria-hidden />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="ابحث: سكوات، ضغط، دوائر…"
        />
      </label>
      <div className="cc-ex-picker__chips cc-ex-picker__chips--scroll" role="group" aria-label="نوع التمرين">
        {TYPE_FILTERS.map(([key, label]) => (
          <button key={key || "all"} type="button" className={type === key ? "is-on" : undefined} onClick={() => setType(key)}>
            {label}
          </button>
        ))}
      </div>
      {type === "" || type === "strength" ? (
        <div className="cc-ex-picker__chips cc-ex-picker__chips--scroll" role="group" aria-label="العضلة">
          <button type="button" className={muscle === "" ? "is-on" : undefined} onClick={() => setMuscle("")}>
            كل العضلات
          </button>
          {muscleChips.map(([code, name]) => (
            <button key={code} type="button" className={muscle === code ? "is-on" : undefined} onClick={() => setMuscle(muscle === code ? "" : code)}>
              {name}
            </button>
          ))}
        </div>
      ) : null}
      <div className="cc-ex-picker__chips cc-ex-picker__chips--scroll" role="group" aria-label="الفيديو">
        {(
          [
            ...(preferFemale ? ([["any", "بفيديو حقيقي"]] as const) : []),
            ["male", "بفيديو رجالي"],
            ["female", "بفيديو نسائي"],
            ["none", "بلا فيديو"],
          ] as const
        ).map(([key, label]) => (
          <button key={key} type="button" className={video === key ? "is-on" : undefined} onClick={() => setVideo(video === key ? "" : key)}>
            {label}
          </button>
        ))}
        {current?.movement ? (
          <button type="button" className={sameMove ? "is-on" : undefined} onClick={() => setSameMove((v) => !v)}>
            نفس الحركة: {MOVEMENT_AR[current.movement] ?? current.movement}
          </button>
        ) : null}
        {environment === "HOME" ? <span>منزل فقط</span> : null}
      </div>
      {choices === null ? (
        <p className="cc-ex-picker__empty">جارٍ تحميل التمارين…</p>
      ) : (
        <>
          <p className="cc-ex-picker__count">
            {total} تمرين
            {hiddenNoVideo ? (
              <>
                {" "}· مخفي {hiddenNoVideo} بلا فيديو{" "}
                <button type="button" className="cc-ex-picker__showall" onClick={() => setVideo("")}>
                  إظهار الكل
                </button>
              </>
            ) : null}
          </p>
          {list.length === 0 ? (
            <div className="cc-ex-picker__empty">
              <p>
                {video && video !== "none"
                  ? "لا يوجد تمرين بفيديو حقيقي لهذا الاختيار بعد."
                  : `لا تمارين مطابقة.${filtered ? " جرّب إلغاء أحد الفلاتر." : ""}`}
              </p>
              {video && video !== "none" ? (
                <button type="button" className="cc-btn cc-btn--ghost" onClick={() => setVideo("")}>
                  إظهار كل التمارين
                </button>
              ) : null}
            </div>
          ) : (
            <ul>
              {list.map((c) => {
                const thumb = thumbFor(c);
                const v = choiceVideo(c);
                return (
                  <li key={c.id}>
                    <button type="button" onClick={() => onPick(c)}>
                      <span className="cc-sess-row__thumb">
                        <ExerciseThumbMedia ex={c} preferFemale={preferFemale} still={thumb} />
                      </span>
                      <span className="cc-ex-picker__body">
                        <b>
                          <bdi>{c.name_ar}</bdi>
                        </b>
                        <small>
                          {[
                            c.type === "warmup" ? "إحماء" : c.type === "cardio" ? "كارديو" : c.type === "mobility" ? "مرونة" : c.muscle_name_ar,
                            c.movement && MOVEMENT_AR[c.movement] ? MOVEMENT_AR[c.movement] : null,
                            c.difficulty ? DIFFICULTY_LABEL_AR[c.difficulty] : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </small>
                      </span>
                      <span className="cc-ex-picker__videos">
                        <i data-state={v.male}>رجالي {v.male === "ready" ? "✓" : "✗"}</i>
                        <i data-state={v.female === "ready" ? "ready" : v.male === "ready" ? "fallback" : v.female}>
                          نسائي {v.female === "ready" ? "✓" : v.male === "ready" ? "← رجالي" : v.female === "temporary" ? "مؤقت" : "✗"}
                        </i>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
      {environment === "HOME" && hiddenGym ? (
        <p className="cc-ex-picker__hidden">مخفي: {hiddenGym} تمريناً تحتاج جيم</p>
      ) : null}
      <button type="button" className="cc-ex-picker__new" onClick={onCreateNew}>
        <Plus aria-hidden />
        <span>
          <b>تمرين جديد غير موجود؟</b>
          <small>أضفه للمكتبة في 4 خطوات وارفع فيديوه، ثم يُضاف لهذه الحصة.</small>
        </span>
      </button>
    </motion.div>
  );
}
