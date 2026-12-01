import { CheckCircle2 } from "lucide-react";
import { useMemo, useState } from "react";
import { Chip, LibrarySheet } from "@/components/admin/libraries/exercise-library/LibrarySheet";
import { DAYS_LABEL_AR, ENV_LABEL_AR, LEVEL_LABEL_AR } from "@/lib/admin/admin-templates-review";
import {
  copySources,
  createLibraryTemplate,
  emptySessionsAr,
  goalsForGender,
  type LibraryTemplate,
} from "@/lib/admin/template-library";

type Gender = "male" | "female";
type Place = "HOME" | "GYM";
type Level = "BEGINNER" | "INTERMEDIATE" | "ADVANCED";

export function CreateTemplateSheet({
  rows,
  initialSourceId,
  onClose,
  onCreated,
}: {
  rows: LibraryTemplate[];
  initialSourceId: string | null;
  onClose: () => void;
  /** blank = started from scratch (opens straight into editing day 1). */
  onCreated: (id: string, blank: boolean) => void;
}) {
  const src = initialSourceId ? rows.find((t) => t.id === initialSourceId) ?? null : null;
  const [gender, setGender] = useState<Gender>(src?.gender === "female" ? "female" : "male");
  const initialGoals = goalsForGender(src?.gender === "female" ? "female" : "male");
  const [goalId, setGoalId] = useState<string>(
    (src?.goal_id && initialGoals.some((g) => g.goalId === src.goal_id) && src.goal_id) ||
      initialGoals.find((g) => g.strategy === src?.strategy)?.goalId ||
      (src?.gender === "female" ? "glutes" : "muscle"),
  );
  const goals = goalsForGender(gender);
  const goal = goals.find((g) => g.goalId === goalId) ?? goals[0]!;
  const strategy = goal.strategy;
  const changeGender = (g: Gender) => {
    setGender(g);
    const next = goalsForGender(g);
    // keep the same goal when both genders have it (e.g. «خسارة الدهون»), else the closest by strategy
    if (!next.some((x) => x.goalId === goalId))
      setGoalId(next.find((x) => x.strategy === strategy)?.goalId ?? next[0]!.goalId);
  };
  const [place, setPlace] = useState<Place>(src?.environment === "HOME" ? "HOME" : "GYM");
  const [level, setLevel] = useState<Level>((["BEGINNER", "INTERMEDIATE", "ADVANCED"].includes(String(src?.level)) ? src!.level : "BEGINNER") as Level);
  const [days, setDays] = useState<number>(src?.days ?? 3);
  const [start, setStart] = useState<"blank" | "copy">(src ? "copy" : "blank");
  const [sourceId, setSourceId] = useState<string | null>(src?.id ?? null);
  const [name, setName] = useState(src ? `${src.name_ar} (نسخة)` : "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sources = useMemo(() => copySources(rows, gender, place), [rows, gender, place]);
  const source = sources.find((t) => t.id === sourceId) ?? null;
  const autoName = `${gender === "female" ? "نساء" : "رجال"} · ${goal.label} · ${ENV_LABEL_AR[place]} · ${LEVEL_LABEL_AR[level]} · ${DAYS_LABEL_AR(days)}`;

  const create = async () => {
    if (start === "copy" && !source) return setError("اختر القالب الذي تنسخ منه.");
    setSaving(true);
    setError(null);
    try {
      const id = await createLibraryTemplate({
        name: name.trim() || autoName,
        gender,
        environment: place,
        level,
        days,
        strategy,
        goalId: goal.goalId,
        sourceId: start === "copy" ? source!.id : null,
      });
      onCreated(id, start === "blank");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const daysNote =
    start === "copy" && source
      ? days === source.days
        ? "تُنسخ كل الحصص كما هي، ثم تعدّلها."
        : days > source.days
          ? `تُنسخ حصص القالب كما هي، وتُضاف ${emptySessionsAr(days - source.days)} تملؤها أنت.`
          : `${days === 1 ? "تُنسخ الحصة الأولى فقط" : `تُنسخ أول ${days} حصص`} من القالب، والباقي لا يُنسخ.`
      : `${days === 1 ? "حصة واحدة فارغة" : emptySessionsAr(days)}، تضيف تمارينها بنفسك.`;

  return (
    <LibrarySheet
      label="قالب جديد"
      title="قالب جديد"
      subtitle="لا يصل لأي عميل حتى تختاره لبرنامج في «البرامج التدريبية»."
      onClose={onClose}
      footer={
        <div className="cc-xl-foot-row">
          <button type="button" className="cc-btn cc-btn--ghost" onClick={onClose}>
            إلغاء
          </button>
          <button type="button" className="cc-btn cc-btn--primary" disabled={saving} onClick={() => void create()}>
            {saving ? "جارٍ الإنشاء…" : start === "blank" ? "إنشاء وإضافة التمارين" : "إنشاء النسخة"}
          </button>
        </div>
      }
    >
      <div className="cc-xl-form">
        <label className="cc-xl-field">
          <span>اسم القالب</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder={autoName} maxLength={90} />
        </label>
        <p className="cc-xl-hint">اتركه فارغاً ليُسمّى تلقائياً: {autoName}</p>

        <div className="cc-xl-label">لمن</div>
        <div className="cc-xl-seg" role="group" aria-label="الجنس">
          {(["male", "female"] as const).map((g) => (
            <button key={g} type="button" className={gender === g ? "is-on" : ""} onClick={() => changeGender(g)}>
              {g === "male" ? "رجال" : "نساء"}
            </button>
          ))}
        </div>

        <div className="cc-xl-label">الهدف</div>
        <div className="cc-xl-chips">
          {goals.map((g) => (
            <Chip key={g.goalId} on={goal.goalId === g.goalId} onClick={() => setGoalId(g.goalId)}>
              {g.label}
            </Chip>
          ))}
        </div>

        <div className="cc-xl-label">المكان</div>
        <div className="cc-xl-seg" role="group" aria-label="المكان">
          {(["GYM", "HOME"] as const).map((p) => (
            <button key={p} type="button" className={place === p ? "is-on" : ""} onClick={() => { setPlace(p); setSourceId((id) => (p === "HOME" && rows.find((t) => t.id === id)?.environment !== "HOME" ? null : id)); }}>
              {ENV_LABEL_AR[p]}
            </button>
          ))}
        </div>
        {place === "HOME" ? <p className="cc-xl-hint">في المنزل لا تُقبل إلا تمارين بدون معدات أو بدمبل أو شريط.</p> : null}

        <div className="cc-xl-label">المستوى</div>
        <div className="cc-xl-seg" role="group" aria-label="المستوى">
          {(["BEGINNER", "INTERMEDIATE", "ADVANCED"] as const).map((l) => (
            <button key={l} type="button" className={level === l ? "is-on" : ""} onClick={() => setLevel(l)}>
              {LEVEL_LABEL_AR[l]}
            </button>
          ))}
        </div>

        <div className="cc-xl-label">أيام التمرين في الأسبوع</div>
        <div className="cc-xl-seg" role="group" aria-label="أيام التمرين">
          {[1, 2, 3, 4, 5, 6].map((d) => (
            <button key={d} type="button" className={days === d ? "is-on" : ""} onClick={() => setDays(d)}>
              {d}
            </button>
          ))}
        </div>

        <div className="cc-xl-label">ابدأ من</div>
        <div className="cc-xl-seg" role="group" aria-label="طريقة البدء">
          <button type="button" className={start === "blank" ? "is-on" : ""} onClick={() => setStart("blank")}>
            قالب فارغ
          </button>
          <button type="button" className={start === "copy" ? "is-on" : ""} onClick={() => setStart("copy")}>
            نسخ قالب موجود
          </button>
        </div>
        {start === "copy" ? (
          sources.length ? (
            <ul className="cc-tl-sources">
              {sources.map((t) => (
                <li key={t.id}>
                  <button type="button" className={t.id === sourceId ? "is-on" : ""} onClick={() => setSourceId(t.id)}>
                    <span>
                      <b>{t.name_ar}</b>
                      <small>
                        {ENV_LABEL_AR[t.environment] ?? t.environment} · {LEVEL_LABEL_AR[t.level] ?? t.level} · {DAYS_LABEL_AR(t.days)}
                      </small>
                    </span>
                    {t.id === sourceId ? <CheckCircle2 aria-hidden /> : null}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="cc-xl-hint">لا يوجد قالب {ENV_LABEL_AR[place]} مكتمل للنسخ. ابدأ بقالب فارغ.</p>
          )
        ) : null}
        <p className="cc-xl-derived is-home">{daysNote}</p>
        {error ? <p className="cc-xl-error" role="alert">{error}</p> : null}
      </div>
    </LibrarySheet>
  );
}
