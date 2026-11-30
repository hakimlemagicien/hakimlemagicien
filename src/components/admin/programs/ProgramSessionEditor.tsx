/**
 * Phase 2 of «البرامج التدريبية» (owner request 2026-11-30): edit one session of a program version
 * from the phone — swap, remove, add, reorder, sets / reps / rest — with live checks that mirror the
 * server (admin_program_save_day) and template-integrity.test.ts. Saving reaches new clients only.
 */
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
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

  const pick = (c: ExerciseChoice) => {
    const base = {
      exercise_id: c.id,
      external_id: c.external_id,
      name_ar: c.name_ar,
      movement: c.movement,
      places: c.places,
      video_status: c.video_status,
      female_video: c.female_video,
    };
    if (picker?.mode === "swap" && picker.key) {
      update(picker.key, base);
    } else {
      setRows((list) => [
        ...list,
        {
          key: nextKey(),
          ...base,
          role: "MAIN_RESISTANCE",
          sets: 3,
          reps_min: c.timed ? null : 8,
          reps_max: c.timed ? null : 12,
          reps_label: c.timed ? "30-45 sec" : "8-12",
          rest_seconds: 90,
          notes_ar: null,
        },
      ]);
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
            <li key={r.key} className="cc-sess-row" data-bad={badKeys.has(r.key)}>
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
                <span className="cc-sess-row__thumb">
                  {thumb ? <img src={thumb} alt="" loading="lazy" /> : <Dumbbell aria-hidden />}
                </span>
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
                    <span className="cc-sess-row__role">{ROLE_AR[r.role] ?? "تمرين"}</span>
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
}) {
  const [query, setQuery] = useState("");
  const [sameMove, setSameMove] = useState(mode === "swap" && Boolean(current?.movement));
  const q = query.trim();

  const { list, hiddenGym } = useMemo(() => {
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
      if (q && !c.name_ar.includes(q) && !c.external_id.toLowerCase().includes(q.toLowerCase()))
        return false;
      return true;
    });
    out.sort(
      (a, b) =>
        Number(hasClientVideo(b, preferFemale)) - Number(hasClientVideo(a, preferFemale)) ||
        Number(Boolean(b.beginner)) - Number(Boolean(a.beginner)) ||
        a.name_ar.localeCompare(b.name_ar, "ar"),
    );
    return { list: out.slice(0, 80), hiddenGym };
  }, [choices, current, inSession, environment, sameMove, q, preferFemale]);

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
          placeholder="ابحث باسم التمرين"
        />
      </label>
      <div className="cc-ex-picker__chips">
        {current?.movement ? (
          <button
            type="button"
            className={sameMove ? "is-on" : undefined}
            onClick={() => setSameMove((v) => !v)}
          >
            نفس الحركة: {MOVEMENT_AR[current.movement] ?? current.movement}
          </button>
        ) : null}
        {environment === "HOME" ? <span>منزل فقط</span> : null}
      </div>
      {choices === null ? (
        <p className="cc-ex-picker__empty">جارٍ تحميل التمارين…</p>
      ) : list.length === 0 ? (
        <p className="cc-ex-picker__empty">لا توجد بدائل مطابقة. جرّب إلغاء «نفس الحركة».</p>
      ) : (
        <ul>
          {list.map((c) => {
            const thumb = thumbFor(c);
            const video = hasClientVideo(c, preferFemale);
            return (
              <li key={c.id}>
                <button type="button" onClick={() => onPick(c)}>
                  <span className="cc-sess-row__thumb">
                    {thumb ? <img src={thumb} alt="" loading="lazy" /> : <Dumbbell aria-hidden />}
                  </span>
                  <span className="cc-ex-picker__body">
                    <b>
                      <bdi>{c.name_ar}</bdi>
                    </b>
                    <small>
                      {MOVEMENT_AR[c.movement ?? ""] ?? c.muscle ?? ""}
                      {c.beginner ? " · مناسب للمبتدئ" : ""}
                    </small>
                  </span>
                  <span className="cc-prog-pill" data-tone={video ? "ok" : "warn"}>
                    {video ? "فيديو" : "بلا فيديو"}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {environment === "HOME" && hiddenGym ? (
        <p className="cc-ex-picker__hidden">مخفي: {hiddenGym} تمريناً تحتاج جيم</p>
      ) : null}
    </motion.div>
  );
}
