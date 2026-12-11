/**
 * Phase 2 of «البرامج التدريبية» (owner request 2026-11-30): edit one session of a program version
 * from the phone — swap, remove, add, reorder, sets / reps / rest — with live checks that mirror the
 * server (admin_program_save_day) and template-integrity.test.ts. Saving reaches new clients only.
 */
import { AnimatePresence, motion } from "framer-motion";
import {
  fetchExerciseLibraryIndex,
  sortMusclesForLibrary,
  type LibraryExercise,
} from "@/lib/admin/exercise-library-index";
import { fetchExerciseFilterOptions } from "@/lib/admin/admin-exercises-api";
import { ExerciseAddWizard } from "@/components/admin/libraries/exercise-library/ExerciseAddWizard";
import { ExerciseDetailSheet } from "@/components/admin/libraries/exercise-library/ExerciseDetailSheet";
import { ExerciseThumbMedia } from "@/components/admin/exercise-media/UploadedVideoFrame";
import { ExerciseVideoPicker } from "@/components/admin/programs/ExerciseVideoPicker";
import { SessionArtPicker } from "@/components/admin/programs/SessionArtPicker";
import { TemplateClientSyncDialog } from "@/components/admin/programs/TemplateClientSyncDialog";
import { parseTimeLabel, sessionMinutes, timeLabel, TIME_PRESETS, type TimeUnit } from "@/lib/admin/session-time";
import {
  resolveSessionAnatomyArtKey,
  summarizeSessionMuscles,
  type SessionAnatomyArtKey,
} from "@/lib/platform/session-muscle-presentation";
import {
  AlertTriangle,
  Eye,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Dumbbell,
  Lightbulb,
  Minus,
  Plus,
  Repeat,
  Trash2,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  fetchExerciseChoices,
  fetchSessionLook,
  saveProgramDay,
  saveSessionLook,
  saveSessionMinutes,
  type ExerciseChoice,
  type ReviewExercise,
} from "@/lib/admin/admin-templates-review";

/** Library muscle codes → the client's muscle regions (for the automatic name / image preview). */
const ADMIN_MUSCLE_REGION: Record<string, string> = {
  legs: "QUADRICEPS",
  quads: "QUADRICEPS",
  abs: "CORE",
  core: "CORE",
  back: "UPPER_BACK",
};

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

/**
 * Unsaved session edits are kept on the device (2026-12-06): on a phone the browser can reload the page in
 * the background (e.g. after watching many exercise videos), which used to lose everything not yet saved.
 */
type SessionDraft = { rows: Row[]; look: { title: string; art: string | null } | null; at: number };
const draftKey = (templateId: string, day: number) => `cc-sess-draft:${templateId}:${day}`;
function readDraft(templateId: string, day: number): SessionDraft | null {
  try {
    const raw = localStorage.getItem(draftKey(templateId, day));
    const d = raw ? (JSON.parse(raw) as SessionDraft) : null;
    // Older than 7 days: drop it.
    return d && Array.isArray(d.rows) && Date.now() - d.at < 7 * 864e5 ? d : null;
  } catch {
    return null;
  }
}
function writeDraft(templateId: string, day: number, draft: SessionDraft | null) {
  try {
    if (draft) localStorage.setItem(draftKey(templateId, day), JSON.stringify(draft));
    else localStorage.removeItem(draftKey(templateId, day));
  } catch {
    /* private mode / storage full: editing still works, only the safety copy is skipped */
  }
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

type SessionHint = { id: string; text: string; type?: string; muscle?: string };

const WARM_UP_ROLES = new Set(["GENERAL_WARM_UP", "TARGETED_DYNAMIC_WARM_UP", "EXERCISE_SPECIFIC_RAMP_UP"]);
const MUSCLE_AR: Record<string, string> = {
  chest: "صدر",
  back: "ظهر",
  legs: "أرجل",
  glutes: "أرداف",
  shoulders: "أكتاف",
  biceps: "بايسبس",
  triceps: "ترايسبس",
  abs: "بطن",
};

/**
 * Gentle reminders after exercises are added (owner request 2026-12-04): a missing warm-up, an unbalanced
 * full-body session, too many exercises for one muscle. Never blocking — the coach decides; at most two.
 */
function sessionHints(rows: Row[], byId: Map<string, ExerciseChoice>): SessionHint[] {
  const main = rows.filter((r) => r.role === "MAIN_RESISTANCE");
  if (main.length === 0) return [];
  const hints: SessionHint[] = [];
  if (!rows.some((r) => WARM_UP_ROLES.has(r.role)))
    hints.push({ id: "warmup", text: "لا يوجد إحماء في هذه الحصة", type: "warmup" });
  const count = new Map<string, number>();
  for (const r of main) {
    const m = byId.get(r.exercise_id)?.muscle_code;
    if (m) count.set(m, (count.get(m) ?? 0) + 1);
  }
  const has = (m: string) => (count.get(m) ?? 0) > 0;
  const lower = has("legs") || has("glutes");
  if (lower && has("chest") && !has("back"))
    hints.push({ id: "back", text: "حصة كاملة فيها صدر بدون ظهر — تمرين سحب يوازن الكتفين", type: "strength", muscle: "back" });
  else if (lower && has("back") && !has("chest"))
    hints.push({ id: "chest", text: "حصة كاملة فيها ظهر بدون صدر — تمرين دفع يكمّلها", type: "strength", muscle: "chest" });
  for (const [m, n] of count)
    if (n >= 4) hints.push({ id: `many-${m}`, text: `${n} تمارين ${MUSCLE_AR[m] ?? m} — قد تكون كثيرة لحصة واحدة` });
  if (main.length >= 4 && !has("abs") && !rows.some((r) => (byId.get(r.exercise_id)?.also_muscles ?? []).includes("abs")))
    hints.push({ id: "abs", text: "لا يوجد تمرين بطن أو جذع", type: "strength", muscle: "abs" });
  return hints.slice(0, 2);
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
  const [restored] = useState(() => readDraft(templateId, day));
  const [rows, setRows] = useState<Row[]>(() =>
    restored ? restored.rows.map((r) => ({ ...r, key: nextKey() })) : exercises.map(fromReview),
  );
  const [showRestored, setShowRestored] = useState(Boolean(restored));
  const [choices, setChoices] = useState<ExerciseChoice[] | null>(null);
  const [picker, setPicker] = useState<{ mode: "swap" | "add"; key?: string; type?: string; muscle?: string } | null>(
    null,
  );
  const [dismissedHints, setDismissedHints] = useState<string[]>([]);
  // 2026-12-05: the session name and anatomy image the client sees (null = automatic from the exercises).
  const [look, setLook] = useState<{ title: string; art: string | null } | null>(null);
  const [savedLook, setSavedLook] = useState<{ title: string; art: string | null } | null>(null);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // 2026-12-11: after a save, ask «للجدد فقط» or «الجميع» (push this session to chosen current clients).
  const [askSync, setAskSync] = useState(false);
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
    fetchSessionLook(templateId, day)
      .then((l) => {
        if (cancelled) return;
        const v = { title: l.title ?? "", art: l.art };
        setLook(restored?.look ?? v);
        setSavedLook(v);
      })
      .catch(() => {
        if (!cancelled) setLook({ title: "", art: null });
      });
    return () => {
      cancelled = true;
    };
  }, [templateId, day]);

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
  const hints = useMemo(() => {
    const byId = new Map((choices ?? []).map((c) => [c.id, c]));
    return sessionHints(rows, byId).filter((h) => !dismissedHints.includes(h.id));
  }, [rows, choices, dismissedHints]);
  // What the client would see without a coach choice (same rules as the client card).
  const autoLook = useMemo(() => {
    const byId = new Map((choices ?? []).map((c) => [c.id, c]));
    const summary = summarizeSessionMuscles({
      externalIds: rows.map((r) => r.external_id),
      primaryMuscles: rows.map((r) => {
        const code = (byId.get(r.exercise_id)?.muscle_code ?? "").toLowerCase();
        return ADMIN_MUSCLE_REGION[code] ?? code;
      }),
    });
    return { name: summary.displayNameAr, art: resolveSessionAnatomyArtKey(summary) };
  }, [rows, choices]);
  const lookDirty =
    look != null &&
    savedLook != null &&
    (look.title.trim() !== savedLook.title.trim() || look.art !== savedLook.art);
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

  useEffect(() => {
    // Saved and asking who gets it: the rows still differ from the old props, do not store them again.
    if (saving || askSync) return;
    const t = window.setTimeout(
      () => writeDraft(templateId, day, dirty || lookDirty ? { rows, look, at: Date.now() } : null),
      300,
    );
    return () => window.clearTimeout(t);
  }, [rows, look, dirty, lookDirty, saving, askSync, templateId, day]);
  const discardDraft = () => {
    writeDraft(templateId, day, null);
    setRows(exercises.map(fromReview));
    setLook(savedLook);
    setShowRestored(false);
  };
  const cancel = () => {
    writeDraft(templateId, day, null);
    onCancel();
  };

  const totalMinutes = useMemo(() => sessionMinutes(rows), [rows]);
  const totalSets = rows.reduce((sum, r) => sum + Math.max(1, r.sets || 1), 0);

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

  // `asType`: the type filter the coach picked it under (e.g. «روو عمودي» chosen in «إحماء» becomes a warm-up).
  const appendRow = (c: ExerciseChoice, asType?: string) => {
    const type = asType || c.type;
    const timed = c.timed || type === "warmup" || type === "mobility";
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
        role: roleForType(type),
        sets: type === "warmup" || type === "mobility" ? 1 : 3,
        reps_min: timed ? null : 8,
        reps_max: timed ? null : 12,
        reps_label: timed ? (type === "cardio" ? "10 min" : "30-45 sec") : "8-12",
        rest_seconds: type === "warmup" || type === "mobility" ? 15 : 90,
        notes_ar: null,
      },
    ]);
  };

  const pick = (c: ExerciseChoice, asType?: string) => {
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
      appendRow(c, asType);
    }
    setPicker(null);
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      if (dirty) await saveProgramDay({
        templateId,
        day,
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
        expectedUpdatedAt: templateUpdatedAt,
      });
      if (dirty && totalMinutes > 0) await saveSessionMinutes(templateId, day, totalMinutes);
      // After the exercises (the day save checks the version was not changed elsewhere).
      if (lookDirty && look) {
        await saveSessionLook({ templateId, day, title: look.title.trim() || null, art: look.art });
        setSavedLook(look);
      }
      writeDraft(templateId, day, null);
      if (dirty || lookDirty) setAskSync(true);
      else onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر حفظ الحصة.");
    } finally {
      setSaving(false);
    }
  };

  const pickerRow = picker?.key ? rows.find((r) => r.key === picker.key) : undefined;

  return (
    <div className="cc-sess-edit">
      {askSync ? (
        <TemplateClientSyncDialog
          templateId={templateId}
          day={day}
          sessionTitle={look?.title.trim() || sessionTitle}
          onClose={() => {
            setAskSync(false);
            onSaved();
          }}
        />
      ) : null}
      <p className="cc-sess-edit__note">
        تعديل «{sessionTitle ?? `الحصة ${day}`}». بعد الحفظ تختار: للعملاء الجدد فقط، أو للعملاء الحاليين
        الذين تحددهم.
      </p>

      {showRestored ? (
        <p className="cc-sess-restored" role="status">
          <span>استرجعنا تعديلاتك غير المحفوظة على هذه الحصة.</span>
          <button type="button" onClick={discardDraft}>
            تجاهلها
          </button>
          <button type="button" aria-label="إخفاء" onClick={() => setShowRestored(false)}>
            ×
          </button>
        </p>
      ) : null}

      <section className="cc-sess-look" aria-label="كيف تظهر الحصة للعميل">
        <label className="cc-sess-look__name">
          <span>اسم الحصة عند العميل</span>
          <input
            type="text"
            maxLength={40}
            value={look?.title ?? ""}
            disabled={!look}
            placeholder={rows.length && autoLook.name ? `تلقائي: ${autoLook.name}` : "مثال: قوة الأرداف"}
            onChange={(e) => setLook((l) => ({ title: e.target.value, art: l?.art ?? null }))}
          />
          <small>اتركه فارغاً ليُسمّى تلقائياً حسب التمارين.</small>
        </label>
        <SessionArtPicker
          value={look?.art ?? null}
          autoArt={autoLook.art}
          gender={preferFemale ? "female" : "male"}
          disabled={!look}
          onChange={(art) => setLook((l) => ({ title: l?.title ?? "", art }))}
        />
      </section>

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
                        <DurationPicker
                          label={r.reps_label}
                          onChange={(reps_label) => update(r.key, { reps_label })}
                        />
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

      {rows.length > 0 ? (
        <section className="cc-sess-sum" aria-label="ملخص الحصة">
          <div>
            <b>{rows.length}</b>
            <span>{rows.length === 1 ? "تمرين" : rows.length === 2 ? "تمرينان" : rows.length <= 10 ? "تمارين" : "تمريناً"}</span>
          </div>
          <div>
            <b>{totalMinutes}</b>
            <span>دقيقة للحصة كاملة</span>
          </div>
          <div>
            <b>{totalSets}</b>
            <span>مجموعة</span>
          </div>
          <p>هذه المدة تظهر للعميل في بطاقة الحصة.</p>
        </section>
      ) : null}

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

      {hints.length > 0 ? (
        <section className="cc-sess-hints" aria-label="ملاحظات للتذكير">
          {hints.map((h) => (
            <p key={h.id}>
              <Lightbulb aria-hidden />
              <span>{h.text}</span>
              {h.type || h.muscle ? (
                <button type="button" onClick={() => setPicker({ mode: "add", type: h.type, muscle: h.muscle })}>
                  أضف
                </button>
              ) : null}
              <button
                type="button"
                className="cc-sess-hints__x"
                aria-label="إخفاء الملاحظة"
                onClick={() => setDismissedHints((list) => [...list, h.id])}
              >
                ×
              </button>
            </p>
          ))}
        </section>
      ) : null}

      {error ? <p className="cc-goal-error">{error}</p> : null}

      <div className="cc-sess-edit__foot">
        <button type="button" className="cc-btn cc-btn--ghost" onClick={cancel} disabled={saving}>
          إلغاء
        </button>
        <button
          type="button"
          className="cc-btn cc-btn--primary"
          disabled={saving || !(dirty || lookDirty) || (dirty && blocking.length > 0)}
          onClick={() => void save()}
        >
          {saving ? "جارٍ الحفظ…" : dirty && blocking.length ? "أصلح الأخطاء أولاً" : "حفظ الحصة"}
        </button>
      </div>

      <AnimatePresence>
        {picker ? (
          <ExerciseVideoPicker
            key="video-picker"
            mode={picker.mode}
            currentName={pickerRow?.name_ar ?? null}
            currentExternalId={pickerRow?.external_id ?? null}
            initialType={picker.type}
            initialMuscle={picker.muscle}
            environment={environment}
            preferFemale={preferFemale}
            choices={choices}
            inSession={
              new Set(rows.filter((r) => !REPEAT_OK.has(r.role)).map((r) => r.external_id))
            }
            onClose={() => setPicker(null)}
            onPick={pick}
            onPickMany={(list, asType) => {
              list.forEach((c) => appendRow(c, asType));
              setPicker(null);
            }}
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

/** Tap-based duration (2026-12-06): quick picks + −/+ with a seconds / minutes switch — no keyboard. */
function DurationPicker({ label, onChange }: { label: string | null; onChange: (label: string) => void }) {
  const { value, unit } = parseTimeLabel(label);
  const isRange = /\d\s*-\s*\d/.test(label ?? "");
  const step = unit === "sec" ? (value < 60 ? 5 : 15) : 1;
  const set = (v: number, u: TimeUnit) => onChange(timeLabel(v, u));
  const switchUnit = (u: TimeUnit) => {
    if (u === unit) return;
    set(u === "min" ? Math.max(1, Math.round(value / 60)) : Math.min(300, value * 60), u);
  };
  return (
    <div className="cc-sess-dur">
      <div className="cc-stepper">
        <span>المدة</span>
        <div>
          <button
            type="button"
            aria-label="إنقاص المدة"
            disabled={value - step < (unit === "sec" ? 5 : 1)}
            onClick={() => set(Math.max(unit === "sec" ? 5 : 1, value - step), unit)}
          >
            <Minus aria-hidden />
          </button>
          <b>
            {isRange ? (label ?? "").replace(/\s*(sec|min)\b/i, "") : value}
            <small>{unit === "sec" ? " ث" : " د"}</small>
          </b>
          <button
            type="button"
            aria-label="زيادة المدة"
            disabled={value + step > (unit === "sec" ? 300 : 60)}
            onClick={() => set(Math.min(unit === "sec" ? 300 : 60, value + step), unit)}
          >
            <Plus aria-hidden />
          </button>
        </div>
      </div>
      <div className="cc-sess-dur__units" role="group" aria-label="الوحدة">
        <button type="button" className={unit === "sec" ? "is-on" : undefined} onClick={() => switchUnit("sec")}>
          ثوانٍ
        </button>
        <button type="button" className={unit === "min" ? "is-on" : undefined} onClick={() => switchUnit("min")}>
          دقائق
        </button>
      </div>
      <div className="cc-sess-dur__presets" role="group" aria-label="مدد سريعة">
        {TIME_PRESETS.map((p) => (
          <button
            key={p.label}
            type="button"
            className={!isRange && p.value === value && p.unit === unit ? "is-on" : undefined}
            onClick={() => set(p.value, p.unit)}
          >
            {p.label}
          </button>
        ))}
      </div>
    </div>
  );
}
