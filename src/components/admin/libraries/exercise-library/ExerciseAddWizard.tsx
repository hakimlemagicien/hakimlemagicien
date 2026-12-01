import { AlertTriangle, Check, CheckCircle2 } from "lucide-react";
import { useMemo, useState } from "react";
import { ExerciseVideoUploader } from "@/components/admin/ExerciseVideoUploader";
import { translateLibraryError } from "@/lib/admin/admin-libraries";
import {
  emptyExerciseDraft,
  saveAdminExercise,
  suggestAdminExerciseExternalId,
} from "@/lib/admin/admin-exercises-api";
import {
  defaultTypeForMuscle,
  deriveExerciseFields,
  describeDerived,
  emptyAuthoringAnswers,
  movementPresetsFor,
  validateAuthoringStep,
  type AuthoringAnswers,
} from "@/lib/admin/exercise-authoring";
import {
  DIFFICULTY_LABEL_AR,
  TYPE_LABEL_AR,
  equipmentLabelAr,
  normalizeArabic,
  type LibraryExercise,
} from "@/lib/admin/exercise-library-index";
import {
  activateAndApproveExercise,
  buildExercisePayload,
  setExerciseTags,
  validateFullExerciseDraft,
  type ExerciseDraft,
} from "@/lib/admin/exercise-save";
import {
  DifficultyPicker,
  EquipmentPicker,
  ExtraPicker,
  MeasurePicker,
  MovementPicker,
  TYPE_OPTIONS,
  TypePicker,
} from "./AuthoringPickers";
import { Chip, LibrarySheet } from "./LibrarySheet";

type Muscle = { id: string; code: string; name_ar: string };
type Step = 1 | 2 | 3 | 4;

const STEP_TITLES: Record<Step, string> = {
  1: "ما هو التمرين؟",
  2: "ماذا يحتاج؟",
  3: "كيف يُنفّذ؟",
  4: "طريقة الأداء والمراجعة",
};

export function ExerciseAddWizard({
  muscles,
  existing,
  onClose,
  onCreated,
  onOpenExercise,
  onFinished,
  z,
}: {
  muscles: Muscle[];
  existing: LibraryExercise[];
  onClose: () => void;
  onCreated: () => void;
  onOpenExercise: (id: string) => void;
  /** Called when the sheet closes after an exercise was created (used by the session editor to add it). */
  onFinished?: (ex: { id: string; external_id: string; active: boolean }) => void;
  z?: number;
}) {
  const [step, setStep] = useState<Step>(1);
  const [a, setA] = useState<AuthoringAnswers>(emptyAuthoringAnswers);
  // «يصلح أيضاً كـ» / «يستهدف أيضاً» (owner request 2026-12-01): filters only, the primary stays single.
  const [alsoTypes, setAlsoTypes] = useState<string[]>([]);
  const [alsoMuscles, setAlsoMuscles] = useState<string[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ id: string; external_id: string; active: boolean } | null>(null);
  const [uploaded, setUploaded] = useState<{ standard: boolean; female: boolean }>({ standard: false, female: false });

  const set = (p: Partial<AuthoringAnswers>) => {
    setA((cur) => ({ ...cur, ...p }));
    setErrors({});
  };

  const duplicate = useMemo(() => {
    const n = normalizeArabic(a.name_ar);
    const en = a.name_en.trim().toLowerCase();
    if (!n && !en) return null;
    return (
      existing.find((ex) => (n && normalizeArabic(ex.name_ar) === n) || (en && ex.name_en.trim().toLowerCase() === en)) ?? null
    );
  }, [a.name_ar, a.name_en, existing]);

  const next = () => {
    const e = validateAuthoringStep(step, a);
    setErrors(e);
    if (Object.keys(e).length) return;
    if (step < 4) setStep((s) => (s + 1) as Step);
  };

  const create = async () => {
    setSaving(true);
    setSaveError(null);
    try {
      const externalId = await suggestAdminExerciseExternalId(a.muscle_group_id);
      const draft: ExerciseDraft = {
        ...emptyExerciseDraft(a.muscle_group_id),
        name_ar: a.name_ar.trim(),
        name_en: a.name_en.trim(),
        external_id: externalId,
        coach_notes: a.coach_notes.trim(),
        primary_muscle: muscles.find((m) => m.id === a.muscle_group_id)?.name_ar ?? "",
        ...deriveExerciseFields(a),
      };
      const problems = validateFullExerciseDraft(draft);
      if (Object.keys(problems).length) {
        setSaveError(Object.values(problems)[0] ?? "راجع البيانات.");
        return;
      }
      // admin_save_exercise only stores the engine fields on update (the insert path keeps the basics), so the
      // exercise is created first as UNREVIEWED, then completed in a second save — same as the old page did in
      // two manual steps.
      const shell = await saveAdminExercise(buildExercisePayload({ ...draft, v2_metadata_status: "UNREVIEWED" }), null);
      setCreated({ id: shell.id, external_id: shell.external_id, active: shell.is_active });
      onCreated();
      // Inactive drafts cannot be APPROVED in the DB: keep it complete but REVIEW_REQUIRED until activation.
      const saved = await saveAdminExercise(
        buildExercisePayload({
          ...draft,
          id: shell.id,
          slug: shell.slug,
          updated_at: shell.updated_at,
          v2_metadata_status: "REVIEW_REQUIRED",
        }),
        shell.updated_at,
      );
      setCreated({ id: saved.id, external_id: saved.external_id, active: saved.is_active });
      const types = alsoTypes.filter((t) => t !== a.exercise_type);
      const extraMuscles = alsoMuscles.filter((m) => m !== a.muscle_code);
      if (types.length || extraMuscles.length) await setExerciseTags(saved.id, types, extraMuscles);
      onCreated();
    } catch (err) {
      setSaveError(translateLibraryError(err));
    } finally {
      setSaving(false);
    }
  };

  const activate = async () => {
    if (!created) return;
    setSaving(true);
    try {
      const res = await activateAndApproveExercise(created.id);
      setCreated({ ...created, active: true });
      if (!res.approved) setSaveError("فُعّل التمرين، لكن بعض بياناته تحتاج مراجعة قبل أن يستخدمه محرك البرامج. افتح صفحة التمرين.");
      onCreated();
    } catch (err) {
      setSaveError(translateLibraryError(err));
    } finally {
      setSaving(false);
    }
  };

  const muscle = muscles.find((m) => m.id === a.muscle_group_id);
  const close = () => {
    if (created && onFinished) onFinished(created);
    onClose();
  };

  if (created) {
    return (
      <LibrarySheet
        z={z}
        label="تمرين جديد"
        title={a.name_ar}
        subtitle={<><bdi>{created.external_id}</bdi> · {created.active ? "مفعّل" : "محفوظ كمسودة"}</>}
        onClose={close}
        footer={
          <div className="cc-xl-foot-row">
            <button type="button" className="cc-btn cc-btn--ghost" onClick={() => onOpenExercise(created.id)}>
              فتح صفحة التمرين
            </button>
            {created.active ? (
              <button type="button" className="cc-btn cc-btn--primary" onClick={close}>
                تم
              </button>
            ) : (
              <button type="button" className="cc-btn cc-btn--primary" disabled={saving} onClick={() => void activate()}>
                تفعيل الآن
              </button>
            )}
          </div>
        }
      >
        <div className="cc-xl-done">
          <CheckCircle2 aria-hidden />
          <b>{created.active ? "التمرين مفعّل وجاهز للبرامج" : "حُفظ التمرين كمسودة"}</b>
          <p>
            {created.active
              ? "يمكنك الآن إضافته إلى أي برنامج من البرامج التدريبية."
              : "لا يراه أحد حتى تضغط «تفعيل». ارفع الفيديو الآن أو لاحقاً من صفحة التمرين."}
          </p>
        </div>
        {saveError ? <p className="cc-xl-error" role="alert">{saveError}</p> : null}
        <ExerciseVideoUploader
          exerciseId={created.id}
          externalId={created.external_id}
          hasStandard={uploaded.standard}
          hasFemale={uploaded.female}
          onUploaded={(variant) => {
            setUploaded((u) => ({ ...u, [variant === "female" ? "female" : "standard"]: true }));
            onCreated();
          }}
        />
      </LibrarySheet>
    );
  }

  return (
    <LibrarySheet
      z={z}
      label="إضافة تمرين"
      title="تمرين جديد"
      subtitle={`الخطوة ${step} من 4 · ${STEP_TITLES[step]}`}
      onClose={close}
      footer={
        <div className="cc-xl-foot-row">
          {step > 1 ? (
            <button type="button" className="cc-btn cc-btn--ghost" onClick={() => setStep((s) => (s - 1) as Step)}>
              رجوع
            </button>
          ) : (
            <button type="button" className="cc-btn cc-btn--ghost" onClick={close}>
              إلغاء
            </button>
          )}
          {step < 4 ? (
            <button type="button" className="cc-btn cc-btn--primary" onClick={next}>
              التالي
            </button>
          ) : (
            <button type="button" className="cc-btn cc-btn--primary" disabled={saving} onClick={() => void create()}>
              {saving ? "جارٍ الحفظ…" : "حفظ كمسودة"}
            </button>
          )}
        </div>
      }
    >
      <ol className="cc-xl-steps" aria-label="خطوات الإضافة">
        {([1, 2, 3, 4] as Step[]).map((s) => (
          <li key={s} className={s === step ? "is-on" : s < step ? "is-done" : ""}>
            {s < step ? <Check aria-hidden /> : s}
          </li>
        ))}
      </ol>

      {step === 1 ? (
        <div className="cc-xl-form">
          <label className="cc-xl-field">
            <span>اسم التمرين بالعربية</span>
            <input value={a.name_ar} onChange={(e) => set({ name_ar: e.target.value })} placeholder="مثلاً: سكوات بلغاري" aria-invalid={Boolean(errors.name_ar)} />
            {errors.name_ar ? <em>{errors.name_ar}</em> : null}
          </label>
          <label className="cc-xl-field">
            <span>الاسم بالإنجليزية</span>
            <input dir="ltr" value={a.name_en} onChange={(e) => set({ name_en: e.target.value })} placeholder="Bulgarian split squat" aria-invalid={Boolean(errors.name_en)} />
            {errors.name_en ? <em>{errors.name_en}</em> : null}
          </label>
          {duplicate ? (
            <p className="cc-xl-warn">
              <AlertTriangle aria-hidden />
              <span>
                يوجد تمرين بنفس الاسم: {duplicate.name_ar} (<bdi>{duplicate.external_id}</bdi>). تأكد أنه ليس مكرراً.
              </span>
            </p>
          ) : null}
          <div className="cc-xl-label">العضلة الأساسية</div>
          <div className="cc-xl-chips">
            {muscles.map((m) => (
              <Chip
                key={m.id}
                on={a.muscle_group_id === m.id}
                onClick={() =>
                  set({
                    muscle_group_id: m.id,
                    muscle_code: m.code,
                    exercise_type: defaultTypeForMuscle(m.code),
                    movement_key: movementPresetsFor(m.code)[0]?.key ?? "",
                    measure: ["warm_up", "mobility", "cardio"].includes(m.code) ? "time" : a.measure,
                  })
                }
              >
                {m.name_ar}
              </Chip>
            ))}
          </div>
          {errors.muscle_group_id ? <em className="cc-xl-inline-error">{errors.muscle_group_id}</em> : null}
          {a.muscle_group_id ? (
            <>
              <div className="cc-xl-label">يستهدف أيضاً (اختياري)</div>
              <ExtraPicker
                options={muscles.map((m) => [m.code, m.name_ar] as [string, string])}
                primary={a.muscle_code}
                value={alsoMuscles}
                onChange={setAlsoMuscles}
              />
              <div className="cc-xl-label">النوع الأساسي</div>
              <TypePicker value={a.exercise_type} onChange={(t) => set({ exercise_type: t })} />
              <div className="cc-xl-label">يصلح أيضاً كـ (اختياري)</div>
              <ExtraPicker options={TYPE_OPTIONS} primary={a.exercise_type} value={alsoTypes} onChange={setAlsoTypes} />
              <p className="cc-xl-hint">
                مثلاً «الهرولة في المكان»: النوع الأساسي إحماء، ويصلح أيضاً ككارديو — فيظهر في الفلترين.
              </p>
            </>
          ) : null}
        </div>
      ) : null}

      {step === 2 ? (
        <div className="cc-xl-form">
          <p className="cc-xl-hint">اختر الأداة الأساسية أولاً، ثم أضف ما يلزم معها (مثلاً بنش).</p>
          <EquipmentPicker value={a.equipment} onChange={(eq) => set({ equipment: eq })} />
          {errors.equipment ? <em className="cc-xl-inline-error">{errors.equipment}</em> : null}
        </div>
      ) : null}

      {step === 3 ? (
        <div className="cc-xl-form">
          <div className="cc-xl-label">نوع الحركة</div>
          <MovementPicker muscleCode={a.muscle_code} value={a.movement_key} onChange={(k) => set({ movement_key: k })} />
          <p className="cc-xl-hint">يحدد البدائل التي يقترحها النظام عند استبدال التمرين.</p>
          <div className="cc-xl-label">التنفيذ</div>
          <MeasurePicker
            type={a.exercise_type}
            measure={a.measure}
            seconds={a.duration_seconds}
            sides={a.sides}
            onChange={(m) => set({ measure: m.measure, duration_seconds: m.seconds, sides: m.sides })}
          />
          {errors.duration_seconds ? <em className="cc-xl-inline-error">{errors.duration_seconds}</em> : null}
          <div className="cc-xl-label">الصعوبة</div>
          <DifficultyPicker value={a.difficulty} onChange={(d) => set({ difficulty: d })} />
        </div>
      ) : null}

      {step === 4 ? (
        <div className="cc-xl-form">
          <label className="cc-xl-field">
            <span>طريقة الأداء الصحيح والأخطاء الشائعة</span>
            <textarea
              className="cc-xl-textarea"
              rows={5}
              value={a.coach_notes}
              onChange={(e) => set({ coach_notes: e.target.value })}
              placeholder={"ظهر مستقيم، انزل حتى يوازي الفخذ الأرض…\nالأخطاء: …"}
            />
          </label>
          <section className="cc-xl-review" aria-label="مراجعة">
            <h3>هكذا سيفهم التطبيق هذا التمرين</h3>
            <dl>
              <div><dt>الاسم</dt><dd>{a.name_ar} · <bdi>{a.name_en}</bdi></dd></div>
              <div><dt>العضلة</dt><dd>{[muscle?.name_ar, ...alsoMuscles.filter((m) => m !== a.muscle_code).map((c) => muscles.find((m) => m.code === c)?.name_ar)].filter(Boolean).join(" + ")}</dd></div>
              <div><dt>النوع</dt><dd>{[a.exercise_type, ...alsoTypes.filter((t) => t !== a.exercise_type)].map((t) => TYPE_LABEL_AR[t]).join(" + ")}</dd></div>
              <div><dt>الأدوات</dt><dd>{a.equipment.map(equipmentLabelAr).join(" + ")}</dd></div>
              <div><dt>الحركة</dt><dd>{movementPresetsFor(a.muscle_code).find((p) => p.key === a.movement_key)?.label_ar}</dd></div>
              <div><dt>الصعوبة</dt><dd>{DIFFICULTY_LABEL_AR[a.difficulty]}</dd></div>
            </dl>
            <ul>
              {describeDerived(a).map((line) => (
                <li key={line}>
                  <Check aria-hidden />
                  {line}
                </li>
              ))}
            </ul>
            <p className="cc-xl-hint">يُحفظ كمسودة ولا يظهر للعملاء حتى تفعّله. ستتمكن من رفع الفيديو مباشرة بعد الحفظ.</p>
          </section>
          {saveError ? <p className="cc-xl-error" role="alert">{saveError}</p> : null}
        </div>
      ) : null}
    </LibrarySheet>
  );
}
