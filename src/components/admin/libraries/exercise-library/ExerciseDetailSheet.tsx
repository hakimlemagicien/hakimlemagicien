import { ChevronDown, Lock, PlayCircle, VideoOff } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { AdminConfirmRequest } from "@/components/admin/AdminConfirmDialog";
import { AdminLibraryDialogs } from "@/components/admin/AdminLibraryKit";
import { ExerciseVideoUploader } from "@/components/admin/ExerciseVideoUploader";
import { LibraryImpactWarningCard } from "@/components/admin/LibraryImpactWarningCard";
import { useCanAdmin } from "@/components/admin/StaffPermissionsContext";
import { ExerciseMediaPanel } from "@/components/admin/libraries/ExerciseMediaPanel";
import { ExerciseMedia } from "@/components/platform/exercises/ExerciseMedia";
import { translateLibraryError } from "@/lib/admin/admin-libraries";
import { getAdminExercise, saveAdminExercise } from "@/lib/admin/admin-exercises-api";
import { detectExerciseSensitiveChanges, type LibraryImpactWarning } from "@/lib/admin/admin-library-safety";
import {
  currentEquipment,
  currentMovementKey,
  equipmentPatch,
  measurePatch,
  movementPatch,
  movementPresetsFor,
  defaultTypeForMuscle,
} from "@/lib/admin/exercise-authoring";
import {
  femaleVideoState,
  maleVideoState,
  programsFor,
  type LibraryExercise,
  type VideoState,
} from "@/lib/admin/exercise-library-index";
import {
  activateAndApproveExercise,
  archiveExercise,
  buildExercisePayload,
  setExerciseTags,
  validateFullExerciseDraft,
  type ExerciseDraft,
} from "@/lib/admin/exercise-save";
import { AdvancedFields } from "./AdvancedFields";
import {
  DifficultyPicker,
  EquipmentPicker,
  ExtraPicker,
  MeasurePicker,
  MovementPicker,
  TYPE_OPTIONS,
  TypePicker,
} from "./AuthoringPickers";
import { LibrarySheet } from "./LibrarySheet";

type Muscle = { id: string; code: string; name_ar: string };

export function ExerciseDetailSheet({
  exerciseId,
  indexRow,
  muscles,
  onClose,
  onChanged,
  z,
}: {
  exerciseId: string;
  indexRow: LibraryExercise | null;
  muscles: Muscle[];
  onClose: () => void;
  /** Library must refresh (saved, activated, video uploaded). */
  onChanged: () => void;
  /** Stacking level when opened above another sheet (e.g. from the session editor). */
  z?: number;
}) {
  const [draft, setDraft] = useState<ExerciseDraft | null>(null);
  const [baseline, setBaseline] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState<AdminConfirmRequest | null>(null);
  const [impact, setImpact] = useState<LibraryImpactWarning | null>(null);
  const [mediaKey, setMediaKey] = useState(0);
  const canUpload = useCanAdmin("exercise.content_edit");

  const load = () =>
    getAdminExercise(exerciseId)
      .then((item) => {
        setDraft(item);
        setBaseline(JSON.stringify(item));
        setFieldErrors({});
      })
      .catch((err) => setError(translateLibraryError(err)));

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exerciseId]);

  // Extra types / muscles (filters only), saved separately from the exercise row.
  const baseTypes = (indexRow?.also_types ?? []).join(",");
  const baseMuscles = (indexRow?.also_muscles ?? []).join(",");
  const [alsoTypes, setAlsoTypes] = useState<string[]>(indexRow?.also_types ?? []);
  const [alsoMuscles, setAlsoMuscles] = useState<string[]>(indexRow?.also_muscles ?? []);
  useEffect(() => setAlsoTypes(baseTypes ? baseTypes.split(",") : []), [baseTypes]);
  useEffect(() => setAlsoMuscles(baseMuscles ? baseMuscles.split(",") : []), [baseMuscles]);
  const tagsDirty =
    [...alsoTypes].sort().join(",") !== [...(indexRow?.also_types ?? [])].sort().join(",") ||
    [...alsoMuscles].sort().join(",") !== [...(indexRow?.also_muscles ?? [])].sort().join(",");
  const rowDirty = Boolean(draft && JSON.stringify(draft) !== baseline);
  const dirty = rowDirty || tagsDirty;
  const muscleCode = useMemo(
    () => muscles.find((m) => m.id === draft?.muscle_group_id)?.code ?? indexRow?.muscle_code ?? "",
    [muscles, draft?.muscle_group_id, indexRow?.muscle_code],
  );

  const close = () => {
    if (!dirty) return onClose();
    setConfirm({
      title: "تغييرات غير محفوظة",
      body: "عدّلت هذا التمرين ولم تحفظ. هل تريد الخروج بدون حفظ؟",
      confirmLabel: "خروج بدون حفظ",
      tone: "danger",
      onConfirm: onClose,
    });
  };

  const commit = async () => {
    if (!draft) return;
    const errors = validateFullExerciseDraft(draft);
    setFieldErrors(errors);
    if (Object.keys(errors).length) {
      setError(Object.values(errors)[0] ?? "راجع البيانات.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (rowDirty) {
        const saved = await saveAdminExercise(buildExercisePayload(draft), draft.updated_at);
        setDraft(saved);
        setBaseline(JSON.stringify(saved));
      }
      if (tagsDirty) await setExerciseTags(draft.id, alsoTypes.filter((t) => t !== draft.exercise_type), alsoMuscles.filter((m) => m !== muscleCode));
      setImpact(null);
      onChanged();
    } catch (err) {
      setError(translateLibraryError(err));
    } finally {
      setSaving(false);
    }
  };

  const save = () => {
    if (!draft) return;
    if (!rowDirty) return void commit();
    try {
      const warning = detectExerciseSensitiveChanges(JSON.parse(baseline), draft as Record<string, unknown>);
      if (warning) return setImpact(warning);
    } catch {
      // baseline unreadable — save normally
    }
    void commit();
  };

  const setActive = (active: boolean) => {
    if (!draft?.id) return;
    setConfirm({
      title: active ? "تفعيل التمرين" : "أرشفة التمرين",
      body: active
        ? "سيصبح التمرين متاحاً لبناء البرامج واستبدال التمارين."
        : "سيختفي من المكتبة النشطة. البرامج الحالية وسجلات العملاء تبقى كما هي. لا حذف نهائي.",
      confirmLabel: active ? "تفعيل" : "أرشفة",
      tone: active ? "primary" : "danger",
      onConfirm: () => {
        const run = active
          ? activateAndApproveExercise(draft.id).then((res) => {
              if (!res.approved)
                setError("فُعّل التمرين، لكن بعض بياناته ناقصة فلن يستخدمه محرك البرامج بعد. أكمل «إعدادات متقدمة».");
              return res.detail;
            })
          : archiveExercise(draft.id);
        void run
          .then((saved) => {
            setDraft(saved);
            setBaseline(JSON.stringify(saved));
            onChanged();
          })
          .catch((err) => setError(translateLibraryError(err)));
      },
    });
  };

  const male = draft ? maleVideoState({ external_id: draft.external_id, video_status: draft.video_status }) : "missing";
  const femaleOwn = indexRow ? femaleVideoState(indexRow) : "missing";
  // Women's programs play the men's real video when there is no women's upload (2026-12-01).
  const female: VideoState = femaleOwn === "ready" ? "ready" : male === "ready" ? "fallback" : femaleOwn;
  const patch = (p: Partial<ExerciseDraft>) => setDraft((d) => (d ? { ...d, ...p } : d));
  const timed = draft?.prescription_mode === "DURATION";
  const sides = (draft?.execution_sides ?? (draft?.is_unilateral ? "ALTERNATING" : "BILATERAL")) as
    | "BILATERAL"
    | "ALTERNATING"
    | "LEFT_RIGHT_SEPARATE";

  return (
    <>
      <LibrarySheet
        z={z}
        label="صفحة التمرين"
        title={draft?.name_ar || indexRow?.name_ar || "…"}
        subtitle={
          <>
            <bdi>{draft?.external_id ?? indexRow?.external_id}</bdi>
            {" · "}
            {draft ? (draft.is_active ? "مفعّل" : "غير مفعّل (مسودة)") : ""}
          </>
        }
        onClose={close}
        footer={
          impact ? (
            <LibraryImpactWarningCard
              warning={impact}
              busy={saving}
              onConfirm={() => void commit()}
              onCancel={() => setImpact(null)}
            />
          ) : draft ? (
            <div className="cc-xl-foot-row">
              {draft.is_active ? (
                <button type="button" className="cc-btn cc-btn--ghost" onClick={() => setActive(false)} disabled={dirty}>
                  أرشفة
                </button>
              ) : (
                <button type="button" className="cc-btn cc-btn--ghost" onClick={() => setActive(true)} disabled={dirty}>
                  تفعيل
                </button>
              )}
              <button type="button" className="cc-btn cc-btn--primary" onClick={save} disabled={!dirty || saving}>
                {saving ? "جارٍ الحفظ…" : dirty ? "حفظ التعديلات" : "محفوظ"}
              </button>
            </div>
          ) : null
        }
      >
        {error ? <p className="cc-xl-error" role="alert">{error}</p> : null}
        {!draft ? (
          <div className="cc-xl-skeleton" aria-busy="true" />
        ) : (
          <>
            <div className="cc-xl-videos" key={mediaKey}>
              <VideoTile title="فيديو رجالي" state={male}>
                {male === "ready" ? (
                  <ExerciseMedia
                    status={(draft.video_status as "ready") ?? "placeholder"}
                    path={draft.video_path}
                    kind="exercise"
                    title={draft.name_ar}
                    label="فيديو رجالي"
                    externalId={draft.external_id}
                    preferredVariant="STANDARD"
                    aspect="square"
                    showCaption={false}
                    loop
                    autoPlay
                  />
                ) : null}
              </VideoTile>
              <VideoTile title="فيديو نسائي" state={female}>
                {female !== "missing" ? (
                  <ExerciseMedia
                    status={(draft.video_status as "ready") ?? "placeholder"}
                    path={draft.video_path}
                    kind="exercise"
                    title={draft.name_ar}
                    label="فيديو نسائي"
                    externalId={draft.external_id}
                    preferredVariant="FEMALE"
                    femaleStoragePath={indexRow?.female_video_path ?? null}
                    aspect="square"
                    showCaption={false}
                    loop
                    autoPlay
                  />
                ) : null}
              </VideoTile>
            </div>
            {female === "fallback" ? (
              <p className="cc-xl-hint">برامج النساء تعرض الفيديو الرجالي لهذا التمرين — لا حاجة لرفعه مرتين. ارفع فيديو نسائياً فقط إن أردت مدرّبة.</p>
            ) : null}
            {canUpload ? (
              <ExerciseVideoUploader
                exerciseId={draft.id}
                externalId={draft.external_id}
                hasStandard={male === "ready"}
                hasFemale={femaleOwn === "ready"}
                onUploaded={() => {
                  void load();
                  setMediaKey((k) => k + 1);
                  onChanged();
                }}
              />
            ) : null}

            <Section title="الأساسي" summary={`${draft.name_ar} · ${muscles.find((m) => m.id === draft.muscle_group_id)?.name_ar ?? ""}`} open>
              <label className="cc-xl-field">
                <span>الاسم بالعربية</span>
                <input value={draft.name_ar} onChange={(e) => patch({ name_ar: e.target.value })} aria-invalid={Boolean(fieldErrors.name_ar)} />
              </label>
              <label className="cc-xl-field">
                <span>الاسم بالإنجليزية</span>
                <input dir="ltr" value={draft.name_en} onChange={(e) => patch({ name_en: e.target.value })} aria-invalid={Boolean(fieldErrors.name_en)} />
              </label>
              <label className="cc-xl-field">
                <span>العضلة</span>
                <select
                  value={draft.muscle_group_id}
                  onChange={(e) => {
                    const m = muscles.find((x) => x.id === e.target.value);
                    const preset = m ? movementPresetsFor(m.code)[0] : null;
                    patch({
                      muscle_group_id: e.target.value,
                      ...(preset ? movementPatch(preset, draft.exercise_type) : {}),
                    });
                  }}
                >
                  {muscles.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name_ar}
                    </option>
                  ))}
                </select>
              </label>
              <div className="cc-xl-label">يستهدف أيضاً (اختياري)</div>
              <ExtraPicker
                options={muscles.map((m) => [m.code, m.name_ar] as [string, string])}
                primary={muscleCode}
                value={alsoMuscles}
                onChange={setAlsoMuscles}
              />
              <div className="cc-xl-label">النوع الأساسي</div>
              <TypePicker
                value={draft.exercise_type}
                onChange={(t) =>
                  patch({
                    exercise_type: t,
                    ...measurePatch(timed ? "time" : "reps", draft.duration_seconds, sides, t),
                    mechanics: t === "strength" ? draft.mechanics : "NOT_APPLICABLE",
                  })
                }
              />
              {draft.exercise_type !== defaultTypeForMuscle(muscleCode) && muscleCode === "warm_up" ? (
                <p className="cc-xl-hint">تمارين مجموعة الإحماء نوعها عادةً «إحماء».</p>
              ) : null}
              <div className="cc-xl-label">يصلح أيضاً كـ (اختياري)</div>
              <ExtraPicker options={TYPE_OPTIONS} primary={draft.exercise_type} value={alsoTypes} onChange={setAlsoTypes} />
              <div className="cc-xl-label">الصعوبة</div>
              <DifficultyPicker
                value={draft.difficulty}
                onChange={(d) => patch({ difficulty: d, beginner_eligible: d !== "advanced" })}
              />
            </Section>

            <Section
              title="المكان والأدوات"
              summary={draft.location_compatibility.includes("HOME") ? "منزل وصالة" : "صالة فقط"}
            >
              <EquipmentPicker value={currentEquipment(draft)} onChange={(eq) => patch(equipmentPatch(eq))} />
            </Section>

            <Section title="طريقة التنفيذ" summary={timed ? `بالوقت · ${draft.duration_seconds} ث` : "بالتكرارات"}>
              <div className="cc-xl-label">نوع الحركة</div>
              <MovementPicker
                muscleCode={muscleCode}
                value={currentMovementKey(draft, muscleCode)}
                onChange={(key) => {
                  const preset = movementPresetsFor(muscleCode).find((p) => p.key === key);
                  if (preset) patch(movementPatch(preset, draft.exercise_type));
                }}
              />
              <MeasurePicker
                type={draft.exercise_type}
                measure={timed ? "time" : "reps"}
                seconds={draft.duration_seconds}
                sides={sides}
                onChange={(m) => patch(measurePatch(m.measure, m.seconds, m.sides, draft.exercise_type))}
              />
            </Section>

            <Section title="طريقة الأداء الصحيح والأخطاء" summary={draft.coach_notes ? "مكتوبة" : "فارغة"}>
              <textarea
                className="cc-xl-textarea"
                rows={6}
                value={draft.coach_notes ?? ""}
                placeholder={"ظهر مستقيم، الركبتان باتجاه أصابع القدم…\nالأخطاء: …"}
                onChange={(e) => patch({ coach_notes: e.target.value })}
              />
              <p className="cc-xl-hint">يراها العميل تحت الفيديو في الحصة.</p>
            </Section>

            {indexRow ? (
              <Section
                title="الاستخدام في البرامج"
                summary={`${indexRow.programs} برنامج`}
              >
                <ul className="cc-xl-usage">
                  <li>
                    <b>{programsFor(indexRow, "male")}</b> برنامج رجالي
                  </li>
                  <li>
                    <b>{programsFor(indexRow, "female")}</b> برنامج نسائي
                  </li>
                </ul>
                <p className="cc-xl-hint">تعديل التمرين لا يغيّر برامج العملاء الحالية تلقائياً.</p>
              </Section>
            ) : null}

            <Section title="صور المراحل والصورة المصغّرة" summary="للتطبيق والمكتبة">
              <ExerciseMediaPanel
                draft={draft as Parameters<typeof ExerciseMediaPanel>[0]["draft"]}
                canUpload={canUpload}
                mediaVariant="STANDARD"
                onConfirm={setConfirm}
                onUpdated={(next) => {
                  setDraft(next);
                  setBaseline(JSON.stringify(next));
                  onChanged();
                }}
              />
            </Section>

            <Section title="إعدادات متقدمة" summary="يملؤها النظام تلقائياً" icon={<Lock aria-hidden />}>
              <p className="cc-xl-hint">
                هذه القيم يقرأها محرك البرامج. تُضبط تلقائياً من اختياراتك أعلاه؛ عدّلها فقط إذا كنت متأكداً.
              </p>
              <AdvancedFields draft={draft} errors={fieldErrors} onChange={patch} />
            </Section>
          </>
        )}
      </LibrarySheet>
      <AdminLibraryDialogs request={confirm} onClose={() => setConfirm(null)} />
    </>
  );
}

function VideoTile({ title, state, children }: { title: string; state: VideoState; children: ReactNode }) {
  return (
    <figure className="cc-xl-video" data-state={state}>
      {state === "missing" ? (
        <div className="cc-xl-video__empty">
          <VideoOff aria-hidden />
          <span>لا يوجد</span>
        </div>
      ) : (
        children
      )}
      <figcaption>
        {state === "ready" ? <PlayCircle aria-hidden /> : null}
        {title}
        <em>{state === "ready" ? "جاهز" : state === "fallback" ? "← الرجالي" : state === "temporary" ? "مؤقت (صور)" : "ناقص"}</em>
      </figcaption>
    </figure>
  );
}

function Section({
  title,
  summary,
  open,
  icon,
  children,
}: {
  title: string;
  summary?: string;
  open?: boolean;
  icon?: ReactNode;
  children: ReactNode;
}) {
  return (
    <details className="cc-xl-section" open={open}>
      <summary>
        <span>
          <b>
            {icon}
            {title}
          </b>
          {summary ? <small>{summary}</small> : null}
        </span>
        <ChevronDown aria-hidden />
      </summary>
      <div className="cc-xl-section__body">{children}</div>
    </details>
  );
}
