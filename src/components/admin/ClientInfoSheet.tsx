import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Link } from "@tanstack/react-router";
import {
  Crown,
  Dumbbell,
  HeartPulse,
  Pencil,
  Ruler,
  Target,
  UserRound,
  X,
} from "lucide-react";
import "./client-360.css";
import { AdminClientAvatar } from "@/components/admin/AdminClientAvatar";
import { ClientProgramRefreshCard } from "@/components/admin/ClientProgramRefreshCard";
import { useStaffPermissions } from "@/components/admin/StaffPermissionsContext";
import { setAdminClientTrainingGoal, type AdminClientOverview } from "@/lib/admin/admin-clients-api";
import {
  ADMIN_GOAL_PICKER_GROUPS,
  adminTrainingGoalLabel,
  presentClientTrainingGoal,
} from "@/lib/admin/admin-client-goal";
import { saveAdminClientNutritionProfileInputs } from "@/lib/admin/admin-client-nutrition-api";
import { directoryPlanLabelAr } from "@/lib/admin/admin-client-ops";
import {
  INTAKE_DAYS_OPTIONS,
  INTAKE_ENVIRONMENT_LABELS_AR,
  INTAKE_INJURY_IDS,
  INTAKE_INJURY_LABELS_AR,
  buildClientInfoSections,
  diffIntakePatch,
  fetchClientIntakeRaw,
  intakeErrorAr,
  parseClientIntakeValues,
  patchAffectsProgram,
  setAdminClientIntake,
  type ClientIntakeRaw,
  type ClientIntakeValues,
  type InfoSection,
} from "@/lib/admin/client-intake";
import {
  QUIZ_ACTIVITY_LABELS_AR,
  QUIZ_BODY_TYPE_LABELS_AR,
  QUIZ_CHALLENGE_LABELS_AR,
} from "@/lib/platform/client-quiz-answers";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  overview: AdminClientOverview;
  onUpdated: () => Promise<void> | void;
};

type EditableId = "body" | "goal" | "training" | "health";

const SECTION_ICON: Record<InfoSection["id"], ReactNode> = {
  identity: <UserRound aria-hidden />,
  body: <Ruler aria-hidden />,
  goal: <Target aria-hidden />,
  training: <Dumbbell aria-hidden />,
  health: <HeartPulse aria-hidden />,
  membership: <Crown aria-hidden />,
};

/** «معلومات العميل»: everything the client entered, grouped, with audited corrections. */
export function ClientInfoSheet({ open, onOpenChange, overview, onUpdated }: Props) {
  const { can } = useStaffPermissions();
  const canEdit = can("training.manage");
  const [raw, setRaw] = useState<ClientIntakeRaw | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [editing, setEditing] = useState<EditableId | null>(null);
  const [needsRefresh, setNeedsRefresh] = useState(false);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      setRaw(await fetchClientIntakeRaw(overview.id));
    } catch (err) {
      console.error(err);
      setLoadError("تعذر تحميل بيانات العميل.");
    }
  }, [overview.id]);

  useEffect(() => {
    if (open) void load();
    else {
      setEditing(null);
    }
  }, [open, load]);

  const values = useMemo(() => (raw ? parseClientIntakeValues(raw) : null), [raw]);
  const sections = useMemo(
    () =>
      raw && values
        ? buildClientInfoSections({ overview, values, level: raw.level, allergy: raw.allergy })
        : [],
    [overview, raw, values],
  );
  const plan = (overview.membership?.tier ?? "free").toLowerCase();

  const afterSave = async (affectsProgram: boolean) => {
    setEditing(null);
    if (affectsProgram) setNeedsRefresh(true);
    await Promise.all([load(), onUpdated()]);
    if (affectsProgram) document.querySelector(".cc-ci-body")?.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="cc-ci-overlay" />
        <DialogPrimitive.Content className="cc-ci-sheet" dir="rtl" aria-describedby={undefined}>
          <span className="cc-ci-sheet__grip" aria-hidden />
          <header className="cc-ci-head">
            <AdminClientAvatar name={overview.full_name} avatarPath={overview.avatar_path} size="lg" />
            <div className="min-w-0 flex-1">
              <DialogPrimitive.Title className="cc-ci-head__name">
                <bdi>{overview.full_name || "بدون اسم"}</bdi>
              </DialogPrimitive.Title>
              <p className="cc-ci-head__sub">
                <span className="cc-ci-pill" data-plan={plan}>
                  {directoryPlanLabelAr(plan)}
                </span>
                {presentClientTrainingGoal(overview.goal).displayAr}
              </p>
            </div>
            <DialogPrimitive.Close className="cc-ci-close" aria-label="إغلاق">
              <X aria-hidden />
            </DialogPrimitive.Close>
          </header>

          <div className="cc-ci-body">
            {loadError ? <p className="cc-ci-error">{loadError}</p> : null}
            {!raw && !loadError ? (
              <div className="cc-ci-skeleton" aria-busy="true">
                <span />
                <span />
                <span />
              </div>
            ) : null}

            {needsRefresh ? (
              <ClientProgramRefreshCard
                clientId={overview.id}
                hasActiveProgram={Boolean(overview.assignment)}
                activeTemplateId={overview.assignment?.source_template_id ?? null}
                coachManaged={overview.assignment?.progression_strategy === "COACH_MANAGED"}
                onDone={onUpdated}
              />
            ) : null}

            {values &&
              sections.map((section) => (
                <section key={section.id} className="cc-ci-card" aria-labelledby={`ci-${section.id}`}>
                  <div className="cc-ci-card__head">
                    <span className="cc-ci-card__icon">{SECTION_ICON[section.id]}</span>
                    <h3 id={`ci-${section.id}`}>{section.title}</h3>
                    {section.editable && canEdit && editing !== section.id ? (
                      <button
                        type="button"
                        className="cc-ci-edit"
                        onClick={() => setEditing(section.id as EditableId)}
                      >
                        <Pencil aria-hidden />
                        تعديل
                      </button>
                    ) : null}
                    {section.id === "membership" ? (
                      <Link
                        to="/admin/clients/$clientId"
                        params={{ clientId: overview.id }}
                        search={{ tab: "membership" }}
                        className="cc-ci-edit"
                        onClick={() => onOpenChange(false)}
                      >
                        <Pencil aria-hidden />
                        إدارة
                      </Link>
                    ) : null}
                  </div>

                  {editing === section.id ? (
                    <EditForm
                      section={section.id as EditableId}
                      overview={overview}
                      values={values}
                      onCancel={() => setEditing(null)}
                      onSaved={afterSave}
                      onClose={() => onOpenChange(false)}
                    />
                  ) : (
                    <dl className="cc-ci-rows">
                      {section.rows.map((row) => (
                        <div key={row.label} className={row.missing ? "is-missing" : undefined}>
                          <dt>{row.label}</dt>
                          <dd dir={row.ltr ? "ltr" : undefined}>{row.value}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                  {section.id === "identity" ? (
                    <p className="cc-ci-foot">الجنس يُحدَّد من الكويز ولا يُعدَّل من هنا.</p>
                  ) : null}
                </section>
              ))}
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

function Chips<T extends string | number>({
  options,
  value,
  onChange,
  label,
}: {
  options: Array<{ id: T; label: string }>;
  value: T | null;
  onChange: (id: T) => void;
  label: string;
}) {
  return (
    <div className="cc-ci-chips" role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <button
          key={String(option.id)}
          type="button"
          role="radio"
          aria-checked={value === option.id}
          className={value === option.id ? "is-on" : undefined}
          onClick={() => onChange(option.id)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

function EditForm({
  section,
  overview,
  values,
  onCancel,
  onSaved,
  onClose,
}: {
  section: EditableId;
  overview: AdminClientOverview;
  values: ClientIntakeValues;
  onCancel: () => void;
  onSaved: (affectsProgram: boolean) => Promise<void>;
  onClose: () => void;
}) {
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // body
  const [age, setAge] = useState(values.age?.toString() ?? "");
  const [height, setHeight] = useState(values.heightCm?.toString() ?? "");
  const [weight, setWeight] = useState(values.weightKg?.toString() ?? "");
  const [target, setTarget] = useState(values.targetWeightKg?.toString() ?? "");
  const [activity, setActivity] = useState(values.activityLevel ?? "");
  const [bodyType, setBodyType] = useState(values.bodyType ?? "average");
  // goal
  const currentGoal = presentClientTrainingGoal(overview.goal).canonicalId ?? "";
  const [goal, setGoal] = useState<string>(currentGoal);
  const [challenge, setChallenge] = useState(values.challengeId ?? "");
  // training
  const [env, setEnv] = useState(values.trainingEnvironment);
  const [days, setDays] = useState<number | null>(values.trainingDaysPerWeek);
  // health
  const [injuries, setInjuries] = useState<string[]>(values.injuryIds);

  const goalGroups = ADMIN_GOAL_PICKER_GROUPS.filter(
    (group) =>
      group.id === "shared" ||
      !values.gender ||
      group.id === values.gender,
  );

  const reasonOk = reason.trim().length >= 5;

  const save = async () => {
    if (!reasonOk || saving) return;
    setSaving(true);
    setError(null);
    try {
      let affectsProgram = false;
      if (section === "body") {
        const bodyChanged =
          age !== (values.age?.toString() ?? "") ||
          height !== (values.heightCm?.toString() ?? "") ||
          weight !== (values.weightKg?.toString() ?? "") ||
          activity !== (values.activityLevel ?? "") ||
          bodyType !== (values.bodyType ?? "average");
        if (bodyChanged) {
          if (!values.gender) throw new Error("nutrition_gender_required");
          await saveAdminClientNutritionProfileInputs(overview.id, overview.goal, {
            gender: values.gender,
            age,
            heightCm: height,
            weightKg: weight,
            activityLevel: activity,
            bodyType,
          });
        }
        const nextTarget = target.trim() ? Number(target) : null;
        const patch = diffIntakePatch(values, { targetWeightKg: nextTarget });
        if (Object.keys(patch).length) await setAdminClientIntake({ clientId: overview.id, patch, reason });
        if (!bodyChanged && !Object.keys(patch).length) throw new Error("intake_nothing_to_update");
      } else if (section === "goal") {
        const goalChanged = Boolean(goal) && goal !== currentGoal;
        if (goalChanged) {
          await setAdminClientTrainingGoal({ clientId: overview.id, goal, reason });
          affectsProgram = true;
        }
        const patch = diffIntakePatch(values, { challengeId: challenge || null });
        if (Object.keys(patch).length) await setAdminClientIntake({ clientId: overview.id, patch, reason });
        if (!goalChanged && !Object.keys(patch).length) throw new Error("intake_nothing_to_update");
      } else {
        const patch = diffIntakePatch(
          values,
          section === "training"
            ? { trainingEnvironment: env ?? undefined, trainingDaysPerWeek: days ?? undefined }
            : { injuryIds: injuries },
        );
        if (!Object.keys(patch).length) throw new Error("intake_nothing_to_update");
        await setAdminClientIntake({ clientId: overview.id, patch, reason });
        affectsProgram = patchAffectsProgram(patch);
      }
      await onSaved(affectsProgram);
    } catch (err) {
      console.error(err);
      setError(intakeErrorAr(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="cc-ci-form">
      {section === "body" ? (
        <>
          <div className="cc-ci-grid">
            <NumField label="العمر" unit="سنة" value={age} onChange={setAge} />
            <NumField label="الطول" unit="سم" value={height} onChange={setHeight} />
            <NumField label="الوزن عند البداية" unit="كجم" value={weight} onChange={setWeight} />
            <NumField label="الوزن المستهدف" unit="كجم" value={target} onChange={setTarget} />
          </div>
          <label className="cc-ci-field">
            <span>النشاط اليومي</span>
            <select value={activity} onChange={(event) => setActivity(event.target.value)}>
              <option value="">اختر</option>
              {Object.entries(QUIZ_ACTIVITY_LABELS_AR).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <span className="cc-ci-label">نوع الجسم</span>
          <Chips
            label="نوع الجسم"
            value={bodyType}
            onChange={setBodyType}
            options={Object.entries(QUIZ_BODY_TYPE_LABELS_AR).map(([id, label]) => ({ id, label }))}
          />
          <p className="cc-ci-hint">تغيير الجسم يغيّر حساب السعرات. راجع خطة التغذية بعدها.</p>
        </>
      ) : null}

      {section === "goal" ? (
        <>
          <label className="cc-ci-field">
            <span>الهدف</span>
            <select value={goal} onChange={(event) => setGoal(event.target.value)}>
              <option value="">اختر هدفاً</option>
              {goalGroups.map((group) => (
                <optgroup key={group.id} label={group.labelAr}>
                  {group.goals.map((id) => (
                    <option key={id} value={id}>
                      {adminTrainingGoalLabel(id)}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          <label className="cc-ci-field">
            <span>التحدي الأكبر</span>
            <select value={challenge} onChange={(event) => setChallenge(event.target.value)}>
              <option value="">لا شيء</option>
              {Object.entries(QUIZ_CHALLENGE_LABELS_AR).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <p className="cc-ci-hint">الأهداف المعروضة تناسب جنس العميل فقط.</p>
        </>
      ) : null}

      {section === "training" ? (
        <>
          <span className="cc-ci-label">مكان التدريب</span>
          <Chips
            label="مكان التدريب"
            value={env}
            onChange={setEnv}
            options={(Object.keys(INTAKE_ENVIRONMENT_LABELS_AR) as Array<"home" | "gym" | "anywhere">).map(
              (id) => ({ id, label: INTAKE_ENVIRONMENT_LABELS_AR[id] }),
            )}
          />
          <span className="cc-ci-label">أيام التدريب في الأسبوع</span>
          <Chips
            label="أيام التدريب"
            value={days}
            onChange={setDays}
            options={INTAKE_DAYS_OPTIONS.map((id) => ({ id, label: id === 2 ? "يومان" : `${id} أيام` }))}
          />
        </>
      ) : null}

      {section === "health" ? (
        <>
          <span className="cc-ci-label">الإصابات (اختر كل ما ينطبق)</span>
          <div className="cc-ci-chips" role="group" aria-label="الإصابات">
            <button
              type="button"
              aria-pressed={injuries.length === 0}
              className={injuries.length === 0 ? "is-on" : undefined}
              onClick={() => setInjuries([])}
            >
              لا توجد إصابات
            </button>
            {INTAKE_INJURY_IDS.map((id) => {
              const on = injuries.includes(id);
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={on}
                  className={on ? "is-on" : undefined}
                  onClick={() =>
                    setInjuries((list) => (on ? list.filter((x) => x !== id) : [...list, id]))
                  }
                >
                  {INTAKE_INJURY_LABELS_AR[id]}
                </button>
              );
            })}
          </div>
          <p className="cc-ci-hint">
            الحساسية والأطعمة تُعدَّل من{" "}
            <Link
              to="/admin/clients/$clientId"
              params={{ clientId: overview.id }}
              search={{ tab: "nutrition" }}
              onClick={onClose}
            >
              تبويب التغذية
            </Link>
            .
          </p>
        </>
      ) : null}

      <label className="cc-ci-field">
        <span>سبب التعديل (إلزامي · يُحفظ في السجل)</span>
        <textarea
          rows={2}
          maxLength={500}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="مثال: العميلة غيّرت مكان التدريب إلى النادي"
        />
      </label>
      {error ? (
        <p className="cc-ci-error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="cc-ci-actions">
        <button type="button" className="cc-btn cc-btn--primary" disabled={!reasonOk || saving} onClick={() => void save()}>
          {saving ? "جاري الحفظ…" : "حفظ"}
        </button>
        <button type="button" className="cc-btn" onClick={onCancel} disabled={saving}>
          إلغاء
        </button>
      </div>
    </div>
  );
}

function NumField({
  label,
  unit,
  value,
  onChange,
}: {
  label: string;
  unit: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="cc-ci-field">
      <span>{label}</span>
      <span className="cc-ci-num">
        <input
          inputMode="decimal"
          value={value}
          onChange={(event) => onChange(event.target.value.replace(/[^\d.]/g, ""))}
        />
        <small>{unit}</small>
      </span>
    </label>
  );
}
