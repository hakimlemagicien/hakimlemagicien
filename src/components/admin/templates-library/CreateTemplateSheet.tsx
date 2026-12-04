import { CheckCircle2, Copy, FilePlus2 } from "lucide-react";
import { useMemo, useState } from "react";
import { LibrarySheet } from "@/components/admin/libraries/exercise-library/LibrarySheet";
import { DAYS_LABEL_AR, ENV_LABEL_AR } from "@/lib/admin/admin-templates-review";
import { goalCoverSrc } from "@/lib/admin/template-cover";
import gymImg from "@/assets/training-env-gym.png";
import homeImg from "@/assets/training-env-home.png";
import {
  copySources,
  createLibraryTemplate,
  emptySessionsAr,
  goalsForGender,
  refreshLibraryTemplate,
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
  // No level since 2026-12-04: one template serves every level (the client's level comes from their training).
  const level: Level = "BEGINNER";
  const [days, setDays] = useState<number>(src?.days ?? 3);
  const [start, setStart] = useState<"blank" | "copy">(src ? "copy" : "blank");
  const [sourceId, setSourceId] = useState<string | null>(src?.id ?? null);
  const [name, setName] = useState(src ? `${src.name_ar} (نسخة)` : "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sources = useMemo(() => copySources(rows, gender, place), [rows, gender, place]);
  const source = sources.find((t) => t.id === sourceId) ?? null;
  const autoName = `${gender === "female" ? "نساء" : "رجال"} · ${goal.label} · ${ENV_LABEL_AR[place]} · ${DAYS_LABEL_AR(days)}`;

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
      // A full copy is already complete: link it to its goal now if that slot is empty (2026-12-06).
      if (start === "copy") await refreshLibraryTemplate(id).catch(() => undefined);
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

  const pickPlace = (p: Place) => {
    setPlace(p);
    setSourceId((id) => (p === "HOME" && rows.find((t) => t.id === id)?.environment !== "HOME" ? null : id));
  };

  return (
    <LibrarySheet
      label="قالب جديد"
      title="قالب جديد"
      subtitle="لا يصل لأي عميل حتى تختاره لبرنامج في «البرامج التدريبية»."
      onClose={onClose}
      footer={
        <div className="cc-ct-foot">
          <p className="cc-ct-foot__sum">
            <bdi>{name.trim() || autoName}</bdi>
          </p>
          <div className="cc-xl-foot-row">
            <button type="button" className="cc-btn cc-btn--ghost" onClick={onClose}>
              إلغاء
            </button>
            <button type="button" className="cc-btn cc-btn--primary" disabled={saving} onClick={() => void create()}>
              {saving ? "جارٍ الإنشاء…" : start === "blank" ? "إنشاء وإضافة التمارين" : "إنشاء النسخة"}
            </button>
          </div>
        </div>
      }
    >
      <div className="cc-xl-form cc-ct">
        <section className="cc-ct-step">
          <h3 className="cc-ct-step__t">
            <span>1</span> لمن البرنامج؟
          </h3>
          <div className="cc-ct-gender" role="radiogroup" aria-label="الجنس">
            {(["male", "female"] as const).map((g) => (
              <button
                key={g}
                type="button"
                role="radio"
                aria-checked={gender === g}
                className={gender === g ? "is-on" : undefined}
                onClick={() => changeGender(g)}
              >
                <img src={goalCoverSrc(g, g === "male" ? "muscle" : "glutes") ?? ""} alt="" loading="lazy" decoding="async" />
                <span>{g === "male" ? "رجال" : "نساء"}</span>
                {gender === g ? <CheckCircle2 className="cc-ct-check" aria-hidden /> : null}
              </button>
            ))}
          </div>
        </section>

        <section className="cc-ct-step">
          <h3 className="cc-ct-step__t">
            <span>2</span> الهدف
          </h3>
          <div className="cc-ct-goals" role="radiogroup" aria-label="الهدف">
            {goals.map((g) => {
              const cover = goalCoverSrc(gender, g.goalId);
              const on = goal.goalId === g.goalId;
              return (
                <button
                  key={g.goalId}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  className={on ? "is-on" : undefined}
                  onClick={() => setGoalId(g.goalId)}
                >
                  {cover ? <img src={cover} alt="" loading="lazy" decoding="async" /> : null}
                  <span>{g.label}</span>
                  {on ? <CheckCircle2 className="cc-ct-check" aria-hidden /> : null}
                </button>
              );
            })}
          </div>
        </section>

        <section className="cc-ct-step">
          <h3 className="cc-ct-step__t">
            <span>3</span> أين يتدرّب؟
          </h3>
          <div className="cc-ct-place" role="radiogroup" aria-label="المكان">
            {(["GYM", "HOME"] as const).map((p) => (
              <button
                key={p}
                type="button"
                role="radio"
                aria-checked={place === p}
                className={place === p ? "is-on" : undefined}
                onClick={() => pickPlace(p)}
              >
                <img src={p === "GYM" ? gymImg : homeImg} alt="" loading="lazy" decoding="async" />
                <span>{ENV_LABEL_AR[p]}</span>
                {place === p ? <CheckCircle2 className="cc-ct-check" aria-hidden /> : null}
              </button>
            ))}
          </div>
          {place === "HOME" ? <p className="cc-xl-hint">في المنزل لا تُقبل إلا تمارين بدون معدات أو بدمبل أو شريط.</p> : null}
        </section>

        <section className="cc-ct-step">
          <h3 className="cc-ct-step__t">
            <span>4</span> كم يوماً في الأسبوع؟
          </h3>
          <div className="cc-ct-days" role="radiogroup" aria-label="أيام التمرين">
            {[1, 2, 3, 4, 5, 6].map((d) => (
              <button
                key={d}
                type="button"
                role="radio"
                aria-checked={days === d}
                className={days === d ? "is-on" : undefined}
                onClick={() => setDays(d)}
              >
                <b>{d}</b>
                <small>{d === 1 ? "يوم" : d === 2 ? "يومان" : "أيام"}</small>
              </button>
            ))}
          </div>
        </section>

        <section className="cc-ct-step">
          <h3 className="cc-ct-step__t">
            <span>5</span> من أين تبدأ؟
          </h3>
          <div className="cc-ct-start" role="radiogroup" aria-label="طريقة البدء">
            <button
              type="button"
              role="radio"
              aria-checked={start === "blank"}
              className={start === "blank" ? "is-on" : undefined}
              onClick={() => setStart("blank")}
            >
              <FilePlus2 aria-hidden />
              <b>قالب فارغ</b>
              <small>تختار التمارين بنفسك</small>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={start === "copy"}
              className={start === "copy" ? "is-on" : undefined}
              onClick={() => setStart("copy")}
            >
              <Copy aria-hidden />
              <b>نسخ قالب</b>
              <small>تبدأ من برنامج جاهز</small>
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
                          {ENV_LABEL_AR[t.environment] ?? t.environment} · {DAYS_LABEL_AR(t.days)}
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
        </section>

        <section className="cc-ct-step">
          <label className="cc-xl-field">
            <span>اسم القالب (اختياري)</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder={autoName} maxLength={90} />
          </label>
          <p className="cc-xl-hint">اتركه فارغاً ليُسمّى تلقائياً.</p>
        </section>

        {error ? <p className="cc-xl-error" role="alert">{error}</p> : null}
      </div>
    </LibrarySheet>
  );
}
