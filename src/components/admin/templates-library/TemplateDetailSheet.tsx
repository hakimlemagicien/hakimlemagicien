import { Link } from "@tanstack/react-router";
import { AlertTriangle, CheckCircle2, Copy, Eye, Link2, Pencil, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import type { AdminConfirmRequest } from "@/components/admin/AdminConfirmDialog";
import { AdminLibraryDialogs } from "@/components/admin/AdminLibraryKit";
import { LibrarySheet } from "@/components/admin/libraries/exercise-library/LibrarySheet";
import { AdminClientExercisePreview } from "@/components/admin/programs/AdminClientExercisePreview";
import { ProgramSessionEditor, roleTone } from "@/components/admin/programs/ProgramSessionEditor";
import { ExerciseThumbMedia } from "@/components/admin/exercise-media/UploadedVideoFrame";
import { DAYS_LABEL_AR, ENV_LABEL_AR, LEVEL_LABEL_AR } from "@/lib/admin/admin-templates-review";
import {
  archiveLibraryTemplate,
  emptySessionsAr,
  goalLabelAr,
  mainExerciseCount,
  refreshLibraryTemplate,
  setLibraryTemplateDays,
  setLibraryTemplateWeekdays,
  weekdayNameAr,
  automaticWeekdays,
  WEEKDAYS_AR,
  templateGoalLabelAr,
  templateStatus,
  updateLibraryTemplate,
  type LibraryTemplate,
} from "@/lib/admin/template-library";
import { bundledExerciseMedia } from "@/lib/platform/exercise-media-manifest.generated";
import { getExerciseStageListThumb } from "@/lib/platform/exercise-stage-media";

function exerciseThumb(ex: { external_id: string }, preferFemale: boolean): string | null {
  const b = bundledExerciseMedia(ex.external_id);
  const id = ex.external_id.toUpperCase();
  const female = b.femaleStills ? `/exercises/${id}/female/stages/stage-b-thumb.webp` : null;
  const standard = getExerciseStageListThumb(id) ?? (b.stills ? `/exercises/${id}/stages/stage-b-thumb.webp` : null);
  return preferFemale ? (female ?? standard) : standard;
}

const ROLE_LABEL: Record<string, string> = {
  GENERAL_WARM_UP: "إحماء",
  TARGETED_DYNAMIC_WARM_UP: "إحماء",
  EXERCISE_SPECIFIC_RAMP_UP: "تمهيد",
  POST_WORKOUT_CARDIO: "كارديو",
};

export function TemplateDetailSheet({
  template: t,
  startEditing,
  onClose,
  onChanged,
  onDuplicate,
  onArchived,
}: {
  template: LibraryTemplate;
  startEditing: boolean;
  onClose: () => void;
  onChanged: () => Promise<unknown>;
  onDuplicate: () => void;
  onArchived: () => void;
}) {
  const sessions = t.sessions ?? [];
  const [day, setDay] = useState<number>(sessions[0]?.day ?? 1);
  const [editing, setEditing] = useState(startEditing && (sessions[0]?.exercises ?? []).length === 0);
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(t.name_ar);
  const [dayTitle, setDayTitle] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<AdminConfirmRequest | null>(null);
  const [previewAt, setPreviewAt] = useState<number | null>(null);
  const savedWeekdays = sessions.map((s) => s.day);
  const [weekdays, setWeekdays] = useState<number[]>(savedWeekdays);
  const weekdaysKey = savedWeekdays.join(",");
  useEffect(() => setWeekdays(weekdaysKey ? weekdaysKey.split(",").map(Number) : []), [weekdaysKey]);
  const weekdaysChanged = weekdays.slice().sort((a, b) => a - b).join(",") !== weekdaysKey;
  const toggleWeekday = (d: number) =>
    setWeekdays((cur) => (cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d].sort((a, b) => a - b)));

  const session = sessions.find((s) => s.day === day) ?? sessions[0] ?? null;
  const status = templateStatus(t);
  const used = t.used_in.length > 0;
  const emptyDays = sessions.map((s, i) => ({ s, i })).filter(({ s }) => mainExerciseCount(s) === 0);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      await onChanged();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const changeDays = (d: number) => {
    if (d === t.days) return;
    const fewer = d < t.days;
    setConfirm({
      title: `تغيير إلى ${d === 1 ? "يوم واحد" : DAYS_LABEL_AR(d)}`,
      body: fewer
        ? `${d === 1 ? "تبقى الحصة الأولى فقط" : `تبقى أول ${DAYS_LABEL_AR(d)}`} وتُحذف ${t.days - d === 1 ? "الحصة الأخيرة" : t.days - d === 2 ? "آخر حصتين" : `آخر ${t.days - d} حصص`} من القالب.`
        : `تُضاف ${emptySessionsAr(d - t.days)} تملؤها بالتمارين. القالب يبقى «ناقصاً» حتى تكملها.`,
      confirmLabel: "تغيير",
      tone: fewer ? "danger" : "primary",
      onConfirm: () => void run(() => setLibraryTemplateDays(t.id, d)),
    });
  };

  const archive = () => {
    if (used) {
      setError(
        `هذا القالب مستخدم في ${t.used_in.length === 1 ? "برنامج واحد" : `${t.used_in.length} برامج`}. اختر قالباً آخر لها في «البرامج التدريبية» ثم احذفه.`,
      );
      return;
    }
    setConfirm({
      title: "حذف القالب",
      body: "سيختفي من المكتبة ومن قائمة الاختيار في البرامج. العملاء الذين أخذوه سابقاً لا يتأثرون (برامجهم نسخة محفوظة).",
      confirmLabel: "حذف",
      tone: "danger",
      onConfirm: () => {
        setBusy(true);
        void archiveLibraryTemplate(t.id)
          .then(onArchived)
          .catch((err: Error) => setError(err.message))
          .finally(() => setBusy(false));
      },
    });
  };

  return (
    <>
      <LibrarySheet
        label="القالب"
        title={
          renaming ? (
            <span className="cc-tl-rename">
              <input value={name} onChange={(e) => setName(e.target.value)} maxLength={90} aria-label="اسم القالب" autoFocus />
              <button
                type="button"
                className="cc-btn cc-btn--primary"
                disabled={busy || !name.trim()}
                onClick={() => void run(() => updateLibraryTemplate(t.id, name, null)).then(() => setRenaming(false))}
              >
                حفظ
              </button>
            </span>
          ) : (
            <button type="button" className="cc-tl-title" onClick={() => setRenaming(true)} aria-label="تعديل الاسم">
              {t.name_ar} <Pencil aria-hidden />
            </button>
          )
        }
        subtitle={`${t.gender === "female" ? "نساء" : t.gender === "male" ? "رجال" : "للجميع"} · ${templateGoalLabelAr(t)} · ${ENV_LABEL_AR[t.environment] ?? t.environment} · ${LEVEL_LABEL_AR[t.level] ?? t.level}`}
        onClose={onClose}
        footer={
          <div className="cc-xl-foot-row">
            <button type="button" className="cc-btn cc-btn--ghost cc-tl-danger" disabled={busy} onClick={archive}>
              <Trash2 aria-hidden /> حذف
            </button>
            <button type="button" className="cc-btn cc-btn--primary" disabled={busy} onClick={onDuplicate}>
              <Copy aria-hidden /> نسخ القالب
            </button>
          </div>
        }
      >
        {error ? <p className="cc-xl-error" role="alert">{error}</p> : null}

        <section className={`cc-tl-status is-${status}`}>
          {status === "incomplete" ? (
            <>
              <b><AlertTriangle aria-hidden /> ناقص — لا يظهر في البرامج بعد</b>
              <p>
                أضف تمريناً رئيسياً واحداً على الأقل في:{" "}
                {emptyDays.map(({ s, i }) => s.title || `الحصة ${i + 1}`).join("، ")}.
              </p>
            </>
          ) : status === "unused" ? (
            <>
              <b><CheckCircle2 aria-hidden /> جاهز — غير مستخدم بعد</b>
              <p>
                لا يصل لأي عميل حتى تختاره: <Link to="/admin/templates">البرامج التدريبية</Link> ← الهدف ← النسخة ← «تغيير».
              </p>
            </>
          ) : (
            <>
              <b><Link2 aria-hidden /> مستخدم في {t.used_in.length === 1 ? "برنامج واحد" : `${t.used_in.length} برامج`}</b>
              <ul>
                {t.used_in.map((u) => (
                  <li key={`${u.gender}-${u.goal_id}-${u.environment}-${u.level}-${u.days}`}>
                    {u.gender === "female" ? "نساء" : "رجال"} · {goalLabelAr(u.gender, u.goal_id)} · {ENV_LABEL_AR[u.environment]} ·{" "}
                    {LEVEL_LABEL_AR[u.level]} · {DAYS_LABEL_AR(u.days)}
                  </li>
                ))}
              </ul>
              <p>تعديل التمارين يصل للعملاء الجدد فقط. العملاء الحاليون يحتفظون ببرنامجهم.</p>
            </>
          )}
        </section>

        <section className="cc-tl-block">
          <div className="cc-xl-label">أيام التمرين في الأسبوع</div>
          <div className="cc-xl-seg" role="group" aria-label="أيام التمرين">
            {[1, 2, 3, 4, 5, 6].map((d) => (
              <button key={d} type="button" className={t.days === d ? "is-on" : ""} disabled={busy || used || editing} onClick={() => changeDays(d)}>
                {d}
              </button>
            ))}
          </div>
          {used ? (
            <p className="cc-xl-hint">لا يمكن تغيير عدد الأيام لقالب مستخدم في برنامج. اضغط «نسخ القالب» وغيّر العدد في النسخة.</p>
          ) : null}

          <div className="cc-xl-label cc-tl-weekdays-label">أي أيام في الأسبوع؟</div>
          <div className="cc-tl-weekdays" role="group" aria-label="أيام الحصص">
            {WEEKDAYS_AR.map(([d, name]) => (
              <button
                key={d}
                type="button"
                className={weekdays.includes(d) ? "is-on" : undefined}
                aria-pressed={weekdays.includes(d)}
                disabled={busy || editing}
                onClick={() => toggleWeekday(d)}
              >
                {name}
              </button>
            ))}
          </div>
          {weekdays.length === t.days ? (
            <p className="cc-tl-weekmap">
              {weekdays.map((d, i) => `الحصة ${i + 1} ← ${weekdayNameAr(d)}`).join(" · ")}
            </p>
          ) : (
            <p className="cc-xl-hint cc-tl-weekwarn">
              اختر {t.days === 1 ? "يوماً واحداً" : t.days === 2 ? "يومين" : `${t.days} أيام`} (اخترت {weekdays.length}).
            </p>
          )}
          {!t.coach_weekdays && !weekdaysChanged ? (
            <p className="cc-xl-hint">
              الآن يحصل العملاء على أيام تلقائية: {automaticWeekdays(savedWeekdays).map(weekdayNameAr).join("، ")}. اختر الأيام
              واحفظ لتصبح أيام هذا القالب.
            </p>
          ) : (
            <p className="cc-xl-hint">العملاء الجدد يتمرنون في هذه الأيام، إلا من حددت له أياماً خاصة في صفحته.</p>
          )}
          {weekdaysChanged || !t.coach_weekdays ? (
            <button
              type="button"
              className="cc-btn cc-btn--primary cc-tl-weeksave"
              disabled={busy || editing || weekdays.length !== t.days}
              onClick={() => void run(() => setLibraryTemplateWeekdays(t.id, weekdays))}
            >
              حفظ الأيام
            </button>
          ) : null}
        </section>

        <section className="cc-tl-block">
          <div className="cc-tpl-sheet__days" role="tablist" aria-label="الحصص">
            {sessions.map((s, i) => (
              <button
                key={s.day}
                type="button"
                role="tab"
                aria-selected={s.day === session?.day}
                className={s.day === session?.day ? "is-active" : undefined}
                disabled={editing && s.day !== session?.day}
                onClick={() => {
                  setDay(s.day);
                  setDayTitle(null);
                }}
              >
                {weekdayNameAr(s.day)}
                <small>{mainExerciseCount(s) === 0 ? `الحصة ${i + 1} · فارغة` : s.title}</small>
              </button>
            ))}
          </div>

          {session ? (
            <>
              {dayTitle != null ? (
                <span className="cc-tl-rename">
                  <input value={dayTitle} onChange={(e) => setDayTitle(e.target.value)} maxLength={60} aria-label="اسم الحصة" placeholder="مثلاً: صدر وترايسبس" autoFocus />
                  <button
                    type="button"
                    className="cc-btn cc-btn--primary"
                    disabled={busy || !dayTitle.trim()}
                    onClick={() => void run(() => updateLibraryTemplate(t.id, null, { [String(session.day)]: dayTitle })).then(() => setDayTitle(null))}
                  >
                    حفظ
                  </button>
                </span>
              ) : (
                <button type="button" className="cc-tl-daytitle" disabled={editing} onClick={() => setDayTitle(session.title ?? "")}>
                  {session.title || "بدون اسم"} <Pencil aria-hidden />
                </button>
              )}

              {editing ? (
                <ProgramSessionEditor
                  key={`${t.id}-${session.day}-${t.updated_at}`}
                  templateId={t.id}
                  templateUpdatedAt={t.updated_at ?? null}
                  environment={t.environment}
                  preferFemale={t.female_media}
                  day={session.day}
                  sessionTitle={session.title}
                  exercises={session.exercises ?? []}
                  thumbFor={(ex) => exerciseThumb(ex, t.female_media)}
                  onCancel={() => setEditing(false)}
                  onSaved={() => {
                    setEditing(false);
                    void run(() => refreshLibraryTemplate(t.id));
                  }}
                />
              ) : (
                <>
                  {(session.exercises ?? []).length ? (
                    <ul className="cc-tl-exercises">
                      {(session.exercises ?? []).map((ex, i) => {
                        const thumb = exerciseThumb(ex, t.female_media);
                        return (
                          <li key={`${ex.id}-${i}`}>
                            <span className="cc-tl-exercises__thumb">
                              <ExerciseThumbMedia ex={ex} preferFemale={t.female_media} still={thumb} version={t.updated_at} />
                            </span>
                            <span className="cc-tl-exercises__body">
                              <b>{ex.name_ar}</b>
                              <small>
                                <span className="cc-sess-row__role" data-role={roleTone(ex.role)}>
                                  {ROLE_LABEL[ex.role ?? ""] ?? "رئيسي"}
                                </span>{" "}
                                {ex.sets ?? 1} × {ex.reps ?? (ex.reps_min && ex.reps_max ? `${ex.reps_min}-${ex.reps_max}` : "—")}
                                {ex.rest_seconds ? ` · راحة ${ex.rest_seconds} ث` : ""}
                              </small>
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <div className="cc-xl-empty">
                      <b>حصة فارغة</b>
                      <p>أضف تمارين الإحماء والتمارين الرئيسية لهذا اليوم.</p>
                    </div>
                  )}
                  <div className="cc-tpl-sheet__session-actions">
                    {(session.exercises ?? []).length ? (
                      <button type="button" className="cc-btn cc-btn--ghost cc-tpl-sheet__edit" onClick={() => setPreviewAt(0)}>
                        <Eye aria-hidden /> معاينة الحصة كما يراها العميل
                      </button>
                    ) : null}
                    <button type="button" className="cc-btn cc-btn--primary cc-tpl-sheet__edit" onClick={() => setEditing(true)}>
                      <Pencil aria-hidden /> {(session.exercises ?? []).length ? "تعديل التمارين (إضافة، حذف، ترتيب)" : "إضافة تمارين"}
                    </button>
                  </div>
                </>
              )}
            </>
          ) : (
            <p className="cc-xl-hint">لا توجد حصص. اختر عدد الأيام أعلاه.</p>
          )}
        </section>
      </LibrarySheet>

      {session ? (
        <AdminClientExercisePreview
          open={previewAt != null}
          exercises={(session.exercises ?? []).map((ex, i) => ({
            exercise_id: ex.id,
            exercise_external_id: ex.external_id,
            exercise_name_ar: ex.name_ar,
            sort_order: i,
            sets: ex.sets ?? 1,
            reps_min: ex.reps_min ?? null,
            reps_max: ex.reps_max ?? null,
            reps_label: ex.reps ?? null,
            rest_seconds: ex.rest_seconds ?? 0,
            suggested_weight_kg: null,
            notes_ar: ex.notes_ar ?? null,
            activity_role: ex.role,
            female_video_path:
              String(ex.female_video ?? "").toUpperCase() === "READY"
                ? `exercises/${ex.external_id.toUpperCase()}/female/exercise.mp4`
                : null,
          }))}
          startIndex={previewAt ?? 0}
          dayTitle={session.title || "حصة اليوم"}
          preferredMediaVariant={t.female_media ? "FEMALE" : "STANDARD"}
          initialPhase="active"
          onClose={() => setPreviewAt(null)}
        />
      ) : null}
      <AdminLibraryDialogs request={confirm} onClose={() => setConfirm(null)} />
    </>
  );
}
