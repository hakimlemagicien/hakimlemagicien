import { createFileRoute, Link } from "@tanstack/react-router";
import { AnimatePresence, motion } from "framer-motion";
import {
  Check,
  CheckCircle2,
  ChevronLeft,
  Copy,
  Dumbbell,
  Home,
  ImageIcon,
  Lock,
  Pencil,
  RefreshCw,
  Repeat,
  Play,
  Users,
  Video,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AdminErrorState } from "@/components/admin/AdminPage";
import { ExerciseVideoUploader } from "@/components/admin/ExerciseVideoUploader";
import { ProgramSessionEditor } from "@/components/admin/programs/ProgramSessionEditor";
import {
  ENV_LABEL_AR,
  GOAL_ENVS,
  GOAL_LEVELS,
  LEVEL_LABEL_AR,
  QUIZ_GOALS,
  copyTemplateForGoal,
  exerciseMediaState,
  fetchGoalMapping,
  fetchTemplatesReview,
  setGoalReview,
  setGoalTemplate,
  templateVideoCoverage,
  type GoalCell,
  type GoalReview,
  type ReviewExercise,
  type ReviewTemplate,
  type summarizeAudience,
} from "@/lib/admin/admin-templates-review";
import { goalCoverSrc, templateCoverSrc } from "@/lib/admin/template-cover";
import { bundledExerciseMedia } from "@/lib/platform/exercise-media-manifest.generated";
import { bundledVariantVideoUrl } from "@/lib/platform/exercise-real-motion-video";
import { fetchExerciseMediaUrl } from "@/lib/platform/exercise-media";
import { getExerciseStageListThumb } from "@/lib/platform/exercise-stage-media";

/**
 * «البرامج التدريبية» — one program per quiz goal (owner decisions 2026-11-29 / 2026-11-30).
 * Goal-first: pick a quiz goal (same list and pictures as the quiz), see exactly which template a client
 * gets for each place × level, change it, make a private copy, review sessions/videos, then close the goal.
 * Clients receive ONLY the template the coach set here. Progression (reps, loads, difficulty) stays automatic.
 */
export const Route = createFileRoute("/admin/templates")({
  ssr: false,
  head: () => ({ meta: [{ title: "البرامج التدريبية | مركز التشغيل" }] }),
  component: TemplatesReviewPage,
});

const ROLE_AR: Record<string, string> = {
  GENERAL_WARM_UP: "إحماء",
  TARGETED_DYNAMIC_WARM_UP: "إحماء",
  EXERCISE_SPECIFIC_RAMP_UP: "تمهيد",
  MAIN_RESISTANCE: "رئيسي",
  POST_WORKOUT_CARDIO: "كارديو",
};

type Goal = (typeof QUIZ_GOALS)[number];
type CellKey = {
  gender: Goal["gender"];
  goal_id: string;
  environment: GoalCell["environment"];
  level: GoalCell["level"];
};

function audienceLinesFor(
  templateId: string,
  cells: GoalCell[],
): ReturnType<typeof summarizeAudience> {
  const groups = new Map<string, GoalCell[]>();
  for (const c of cells.filter((c) => c.template_id === templateId)) {
    const k = `${c.gender}:${c.goal_id}`;
    groups.set(k, [...(groups.get(k) ?? []), c]);
  }
  return [...groups.values()].map((list) => {
    const goal = QUIZ_GOALS.find(
      (g) => g.gender === list[0]!.gender && g.goalId === list[0]!.goal_id,
    );
    const parts = GOAL_ENVS.filter((e) => list.some((c) => c.environment === e)).map(
      (e) =>
        `${ENV_LABEL_AR[e]}: ${GOAL_LEVELS.filter((l) =>
          list.some((c) => c.environment === e && c.level === l),
        )
          .map((l) => LEVEL_LABEL_AR[l])
          .join("/")}`,
    );
    return {
      gender: list[0]!.gender === "female" ? "نساء" : "رجال",
      goal: goal?.label ?? list[0]!.goal_id,
      detail: parts.join(" · "),
      fallback: false,
    };
  });
}

function TemplatesReviewPage() {
  const [templates, setTemplates] = useState<ReviewTemplate[]>([]);
  const [cells, setCells] = useState<GoalCell[]>([]);
  const [reviews, setReviews] = useState<GoalReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [gender, setGender] = useState<Goal["gender"]>("female");
  const [openGoal, setOpenGoal] = useState<Goal | null>(null);
  const [manualOpen, setManualOpen] = useState(false);
  const [openTemplateId, setOpenTemplateId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [t, m] = await Promise.all([fetchTemplatesReview(), fetchGoalMapping()]);
      setTemplates(t);
      setCells(m.cells);
      setReviews(m.reviews);
    } catch (err) {
      console.error(err);
      setError("تعذر تحميل القوالب. أعد المحاولة.");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const byId = useMemo(() => new Map(templates.map((t) => [t.id, t])), [templates]);
  const isClosed = (g: Goal) =>
    reviews.some((r) => r.gender === g.gender && r.goal_id === g.goalId && r.closed);
  const usedIds = new Set(cells.map((c) => c.template_id));
  const manualTemplates = templates.filter((t) => !usedIds.has(t.id));
  const openTemplate = openTemplateId ? (byId.get(openTemplateId) ?? null) : null;

  const goalStats = (g: Goal) => {
    const own = cells.filter((c) => c.gender === g.gender && c.goal_id === g.goalId);
    const ids = [...new Set(own.map((c) => c.template_id))];
    const ts = ids.map((id) => byId.get(id)).filter(Boolean) as ReviewTemplate[];
    const video = ts.length
      ? Math.round(ts.reduce((s, t) => s + templateVideoCoverage(t).pct, 0) / ts.length)
      : 0;
    const suggested = own.filter((c) => c.source === "seeded").length;
    const offGoal = ts.filter((t) => t.strategy !== g.strategy).length;
    return { templates: ids.length, video, suggested, missing: 6 - own.length, offGoal };
  };
  const goalStatus = (g: Goal): { tone: "ok" | "warn" | "bad"; label: string } => {
    const st = goalStats(g);
    if (st.missing > 0) return { tone: "bad", label: `ناقص ${st.missing}` };
    if (!isClosed(g)) return { tone: "warn", label: "يحتاج مراجعة" };
    return { tone: "ok", label: "جاهز" };
  };
  const readyCount = QUIZ_GOALS.filter((g) => goalStatus(g).tone === "ok").length;

  return (
    <div dir="rtl" className="cc-focus-clients" style={{ gridColumn: "1 / -1" }}>
      <header className="cc-focus-clients__head">
        <div className="min-w-0 flex-1">
          <h1>البرامج التدريبية</h1>
          <p>هدف واحد = برنامج واحد باسمه. افتح الهدف لترى ما يحصل عليه العميل.</p>
        </div>
        <button
          type="button"
          className="cc-focus-inbox__icon"
          onClick={() => void load()}
          aria-label="تحديث"
        >
          <RefreshCw className={loading ? "cc-spin-icon" : undefined} aria-hidden />
        </button>
      </header>

      <section className="cc-video-progress" aria-label="جاهزية البرامج">
        <div className="cc-video-progress__row">
          <strong>
            {readyCount}/{QUIZ_GOALS.length}
          </strong>
          <span>برنامجاً جاهزاً</span>
        </div>
        <div className="cc-video-progress__bar">
          <motion.span
            initial={false}
            animate={{ width: `${Math.round((readyCount / QUIZ_GOALS.length) * 100)}%` }}
            transition={{ type: "spring", stiffness: 120, damping: 20 }}
          />
        </div>
        <p>
          العميل يحصل على برنامج هدفه، والنسخة حسب المكان والمستوى. الأوزان والتكرارات تتقدّم
          تلقائياً.
        </p>
      </section>

      <div className="cc-goal-tabs" role="tablist" aria-label="الجنس">
        {(
          [
            ["female", "نساء"],
            ["male", "رجال"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={gender === id}
            className={gender === id ? "is-active" : undefined}
            onClick={() => setGender(id)}
          >
            {label}
            <small>
              {QUIZ_GOALS.filter((g) => g.gender === id && goalStatus(g).tone === "ok").length}/6
            </small>
          </button>
        ))}
      </div>

      {error ? <AdminErrorState message={error} onRetry={() => void load()} /> : null}

      <ul className="cc-prog-list" aria-label="البرامج">
        {QUIZ_GOALS.filter((g) => g.gender === gender).map((g, index) => {
          const st = goalStats(g);
          const status = goalStatus(g);
          const cover = goalCoverSrc(g.gender, g.goalId);
          return (
            <motion.li
              key={g.goalId}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2, delay: index * 0.03 }}
            >
              <button type="button" className="cc-prog-row" onClick={() => setOpenGoal(g)}>
                <span className="cc-prog-row__cover">
                  {cover ? <img src={cover} alt="" loading="lazy" decoding="async" /> : null}
                </span>
                <span className="cc-prog-row__body">
                  <b>{g.label}</b>
                  <small>
                    {loading
                      ? "…"
                      : `${st.templates} ${st.templates === 1 ? "نسخة" : "نسخ"} · فيديو ${st.video}%`}
                  </small>
                </span>
                {loading ? null : (
                  <span className="cc-prog-pill" data-tone={status.tone}>
                    {status.tone === "ok" ? <CheckCircle2 aria-hidden /> : null}
                    {status.label}
                  </span>
                )}
                <ChevronLeft className="cc-prog-row__chev" aria-hidden />
              </button>
            </motion.li>
          );
        })}
      </ul>

      {manualTemplates.length ? (
        <button type="button" className="cc-prog-manual" onClick={() => setManualOpen(true)}>
          <Lock aria-hidden />
          <span>
            <b>قوالب خارج البرامج</b>
            <small>{manualTemplates.length} قالب لا يصله أي هدف · تعيّنها من ملف العميل</small>
          </span>
          <ChevronLeft aria-hidden />
        </button>
      ) : null}

      <Link to="/admin/programs" className="cc-prog-advanced" preload={false}>
        <span>
          <b>أدوات متقدمة</b>
          <small>إضافة أو حذف يوم تدريب، أو إنشاء قالب من الصفر. نادراً ما تحتاجها.</small>
        </span>
        <ChevronLeft aria-hidden />
      </Link>

      <AnimatePresence>
        {openGoal ? (
          <GoalSheet
            key={`${openGoal.gender}-${openGoal.goalId}`}
            goal={openGoal}
            templates={templates}
            cells={cells}
            closed={isClosed(openGoal)}
            onClose={() => setOpenGoal(null)}
            onOpenTemplate={setOpenTemplateId}
            onChanged={() => void load()}
          />
        ) : null}
      </AnimatePresence>

      <AnimatePresence>
        {manualOpen ? (
          <ManualSheet
            templates={manualTemplates}
            onClose={() => setManualOpen(false)}
            onOpenTemplate={setOpenTemplateId}
          />
        ) : null}
      </AnimatePresence>

      <AnimatePresence>
        {openTemplate ? (
          <TemplateSheet
            key={openTemplate.id}
            template={openTemplate}
            lines={audienceLinesFor(openTemplate.id, cells)}
            onClose={() => setOpenTemplateId(null)}
            onUploaded={() => void load()}
          />
        ) : null}
      </AnimatePresence>
    </div>
  );
}

function SheetShell({
  label,
  cover,
  title,
  subtitle,
  onClose,
  children,
  z = 81,
}: {
  label: string;
  cover: string | null;
  title: string;
  subtitle: string;
  onClose: () => void;
  children: React.ReactNode;
  z?: number;
}) {
  return (
    <>
      <motion.div
        className="fixed inset-0 bg-black/40"
        style={{ zIndex: z - 1 }}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
      />
      <motion.div
        dir="rtl"
        role="dialog"
        aria-modal="true"
        aria-label={label}
        className="cc-tpl-sheet"
        style={{ zIndex: z }}
        initial={{ y: "100%" }}
        animate={{ y: 0 }}
        exit={{ y: "100%" }}
        transition={{ type: "spring", stiffness: 300, damping: 32 }}
      >
        <div className="cc-tpl-sheet__hero">
          {cover ? <img src={cover} alt="" /> : null}
          <div className="cc-tpl-sheet__shade" />
          <button
            type="button"
            className="cc-tpl-sheet__close"
            aria-label="إغلاق"
            onClick={onClose}
          >
            <X aria-hidden />
          </button>
          <div className="cc-tpl-sheet__title">
            <h2>{title}</h2>
            <p>{subtitle}</p>
          </div>
        </div>
        <div className="cc-tpl-sheet__scroll">{children}</div>
      </motion.div>
    </>
  );
}

function GoalSheet({
  goal,
  templates,
  cells,
  closed,
  onClose,
  onOpenTemplate,
  onChanged,
}: {
  goal: Goal;
  templates: ReviewTemplate[];
  cells: GoalCell[];
  closed: boolean;
  onClose: () => void;
  onOpenTemplate: (id: string) => void;
  onChanged: () => void;
}) {
  const [picking, setPicking] = useState<CellKey | null>(null);
  // The place chosen in «شاهد كما يراه العميل» also filters the versions shown below.
  const [place, setPlace] = useState<GoalCell["environment"]>("GYM");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const byId = new Map(templates.map((t) => [t.id, t]));
  const cellFor = (env: GoalCell["environment"], level: GoalCell["level"]) =>
    cells.find(
      (c) =>
        c.gender === goal.gender &&
        c.goal_id === goal.goalId &&
        c.environment === env &&
        c.level === level,
    );
  const sharedWith = (templateId: string) => {
    const others = new Set(
      cells
        .filter(
          (c) =>
            c.template_id === templateId &&
            !(c.gender === goal.gender && c.goal_id === goal.goalId),
        )
        .map((c) => `${c.gender}:${c.goal_id}`),
    );
    return [...others].map((k) => {
      const [g, id] = k.split(":");
      const q = QUIZ_GOALS.find((x) => x.gender === g && x.goalId === id);
      return `${g === "female" ? "نساء" : "رجال"} · ${q?.label ?? id}`;
    });
  };

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    setError(null);
    try {
      await fn();
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر الحفظ");
    } finally {
      setBusy(null);
    }
  };

  return (
    <SheetShell
      label={goal.label}
      cover={goalCoverSrc(goal.gender, goal.goalId)}
      title={`${goal.gender === "female" ? "نساء" : "رجال"} · ${goal.label}`}
      subtitle="نسخ البرنامج حسب المكان والمستوى"
      onClose={onClose}
    >
      {error ? <p className="cc-goal-error">{error}</p> : null}
      <ClientPreview
        env={place}
        onEnv={setPlace}
        resolve={(env, level) => {
          const cell = cellFor(env, level);
          return cell ? (byId.get(cell.template_id) ?? null) : null;
        }}
        onOpenTemplate={onOpenTemplate}
      />
      {GOAL_ENVS.filter((env) => env === place).map((env) => (
        <section key={env} className="cc-tpl-sheet__section">
          <h3>
            {env === "HOME" ? <Home aria-hidden /> : <Dumbbell aria-hidden />}{" "}
            {env === "HOME" ? "نسخ المنزل" : "نسخ الصالة"}
          </h3>
          <div className="cc-goal-cells">
            {GOAL_LEVELS.map((level) => {
              const cell = cellFor(env, level);
              const t = cell ? byId.get(cell.template_id) : undefined;
              const cov = t ? templateVideoCoverage(t) : null;
              const shared = t ? sharedWith(t.id) : [];
              const key = `${env}-${level}`;
              return (
                <div
                  key={level}
                  className="cc-goal-cell"
                  data-suggested={cell?.source === "seeded"}
                >
                  <span className="cc-goal-cell__level">{LEVEL_LABEL_AR[level]}</span>
                  {t ? (
                    <button
                      type="button"
                      className="cc-goal-cell__tpl"
                      onClick={() => onOpenTemplate(t.id)}
                    >
                      <span className="cc-goal-cell__cover">
                        {templateCoverSrc(t.strategy) ? (
                          <img src={templateCoverSrc(t.strategy)!} alt="" />
                        ) : null}
                      </span>
                      <span className="cc-goal-cell__body">
                        <b>{t.name_ar}</b>
                        <small>
                          {t.days} أيام · فيديو {cov?.pct ?? 0}%
                          {t.strategy !== goal.strategy ? " · هدف مختلف" : ""}
                        </small>
                        {shared.length ? (
                          <em title={shared.join("، ")}>
                            <Users aria-hidden /> مشترك مع {shared.length}{" "}
                            {shared.length === 1 ? "هدف آخر" : "أهداف أخرى"}
                          </em>
                        ) : (
                          <em className="is-own">خاص بهذا الهدف</em>
                        )}
                      </span>
                      <ChevronLeft className="cc-client-card__chev" aria-hidden />
                    </button>
                  ) : (
                    <p className="cc-goal-cell__empty">
                      لم تحدد قالباً — العميل سينتظرك في «ما يحتاجك الآن»
                    </p>
                  )}
                  <div className="cc-goal-cell__actions">
                    {cell?.source === "seeded" && t ? (
                      <button
                        type="button"
                        disabled={busy === key}
                        onClick={() =>
                          void run(key, () =>
                            setGoalTemplate({
                              gender: goal.gender,
                              goal_id: goal.goalId,
                              environment: env,
                              level,
                              template_id: t.id,
                            }),
                          )
                        }
                        className="is-primary"
                      >
                        <Check aria-hidden /> تأكيد
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() =>
                        setPicking({
                          gender: goal.gender,
                          goal_id: goal.goalId,
                          environment: env,
                          level,
                        })
                      }
                    >
                      <Repeat aria-hidden /> تغيير
                    </button>
                    {t && shared.length ? (
                      <button
                        type="button"
                        disabled={busy === `${key}-copy`}
                        onClick={() =>
                          void run(`${key}-copy`, async () => {
                            const id = await copyTemplateForGoal(
                              t.id,
                              `${goal.label} · ${LEVEL_LABEL_AR[level]} · ${ENV_LABEL_AR[env]} · ${t.days} أيام`,
                            );
                            await setGoalTemplate({
                              gender: goal.gender,
                              goal_id: goal.goalId,
                              environment: env,
                              level,
                              template_id: id,
                            });
                          })
                        }
                      >
                        <Copy aria-hidden /> نسخة خاصة
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ))}

      <button
        type="button"
        className={closed ? "cc-goal-close is-closed" : "cc-goal-close"}
        disabled={busy === "close"}
        onClick={() => void run("close", () => setGoalReview(goal.gender, goal.goalId, !closed))}
      >
        {closed ? (
          <>
            <CheckCircle2 aria-hidden /> مغلق — إعادة الفتح
          </>
        ) : (
          <>
            <Lock aria-hidden /> إغلاق هذا الهدف بعد المراجعة
          </>
        )}
      </button>

      <AnimatePresence>
        {picking ? (
          <TemplatePicker
            cell={picking}
            goal={goal}
            templates={templates}
            currentId={cellFor(picking.environment, picking.level)?.template_id ?? null}
            onClose={() => setPicking(null)}
            onPick={(templateId) =>
              void run(`${picking.environment}-${picking.level}`, async () => {
                await setGoalTemplate({ ...picking, template_id: templateId });
                setPicking(null);
              })
            }
          />
        ) : null}
      </AnimatePresence>
    </SheetShell>
  );
}

const PREVIEW_DAYS = [2, 3, 4, 5, 6] as const;

/** «شاهد كما يراه العميل»: answer like the quiz, see the exact version this client gets. */
function ClientPreview({
  env,
  onEnv: setEnv,
  resolve,
  onOpenTemplate,
}: {
  env: GoalCell["environment"];
  onEnv: (env: GoalCell["environment"]) => void;
  resolve: (env: GoalCell["environment"], level: GoalCell["level"]) => ReviewTemplate | null;
  onOpenTemplate: (id: string) => void;
}) {
  const [level, setLevel] = useState<GoalCell["level"]>("BEGINNER");
  const [days, setDays] = useState<number>(3);
  const t = resolve(env, level);
  return (
    <section className="cc-prog-preview" aria-label="شاهد كما يراه العميل">
      <h3>
        <Users aria-hidden /> شاهد كما يراه العميل
      </h3>
      <div className="cc-prog-preview__row" role="radiogroup" aria-label="المكان">
        {GOAL_ENVS.map((e) => (
          <button
            key={e}
            type="button"
            role="radio"
            aria-checked={env === e}
            className={env === e ? "is-on" : undefined}
            onClick={() => setEnv(e)}
          >
            {ENV_LABEL_AR[e]}
          </button>
        ))}
      </div>
      <div className="cc-prog-preview__row" role="radiogroup" aria-label="المستوى">
        {GOAL_LEVELS.map((l) => (
          <button
            key={l}
            type="button"
            role="radio"
            aria-checked={level === l}
            className={level === l ? "is-on" : undefined}
            onClick={() => setLevel(l)}
          >
            {LEVEL_LABEL_AR[l]}
          </button>
        ))}
      </div>
      <div className="cc-prog-preview__row is-days" role="radiogroup" aria-label="أيام التمرين">
        {PREVIEW_DAYS.map((d) => (
          <button
            key={d}
            type="button"
            role="radio"
            aria-checked={days === d}
            className={days === d ? "is-on" : undefined}
            onClick={() => setDays(d)}
          >
            {d}
          </button>
        ))}
        <span>أيام</span>
      </div>
      {t ? (
        <button
          type="button"
          className="cc-prog-preview__result"
          onClick={() => onOpenTemplate(t.id)}
        >
          <span>
            <small>يحصل على</small>
            <b>{t.name_ar}</b>
            {t.days !== days ? (
              <em>
                اختار {days} أيام ويأخذ نسخة {t.days} أيام. اعتماد اختيار الأيام في مرحلة قادمة.
              </em>
            ) : null}
          </span>
          <ChevronLeft aria-hidden />
        </button>
      ) : (
        <p className="cc-prog-preview__missing">
          لا توجد نسخة لهذا الاختيار. العميل سينتظرك في «ما يحتاجك الآن».
        </p>
      )}
    </section>
  );
}

function TemplatePicker({
  cell,
  goal,
  templates,
  currentId,
  onClose,
  onPick,
}: {
  cell: CellKey;
  goal: Goal;
  templates: ReviewTemplate[];
  currentId: string | null;
  onClose: () => void;
  onPick: (templateId: string) => void;
}) {
  const options = templates
    .filter((t) => (cell.environment === "HOME" ? t.environment === "HOME" : true))
    .sort(
      (a, b) =>
        (a.strategy === goal.strategy ? 0 : 1) - (b.strategy === goal.strategy ? 0 : 1) ||
        (a.environment === cell.environment ? 0 : 1) -
          (b.environment === cell.environment ? 0 : 1) ||
        (a.level === cell.level ? 0 : 1) - (b.level === cell.level ? 0 : 1) ||
        a.name_ar.localeCompare(b.name_ar),
    );
  return (
    <motion.div
      className="cc-tpl-sheet__upload-panel cc-goal-picker"
      initial={{ y: "100%" }}
      animate={{ y: 0 }}
      exit={{ y: "100%" }}
      transition={{ type: "spring", stiffness: 320, damping: 32 }}
    >
      <div className="cc-focus-clients__sheet-head">
        <strong>
          {ENV_LABEL_AR[cell.environment]} · {LEVEL_LABEL_AR[cell.level]}
        </strong>
        <button type="button" aria-label="إغلاق" onClick={onClose}>
          <X aria-hidden />
        </button>
      </div>
      {cell.environment === "HOME" ? (
        <p className="cc-goal-picker__hint">
          قوالب المنزل فقط — لا يمكن إعطاء صالة لمن يتدرب في البيت.
        </p>
      ) : null}
      <ul>
        {options.map((t) => (
          <li key={t.id}>
            <button
              type="button"
              className={t.id === currentId ? "is-current" : undefined}
              onClick={() => onPick(t.id)}
            >
              <span className="cc-goal-cell__cover">
                {templateCoverSrc(t.strategy) ? (
                  <img src={templateCoverSrc(t.strategy)!} alt="" />
                ) : null}
              </span>
              <span className="cc-goal-cell__body">
                <b>{t.name_ar}</b>
                <small>
                  فيديو {templateVideoCoverage(t).pct}%
                  {t.strategy === goal.strategy ? " · نفس الهدف" : ""}
                </small>
              </span>
              {t.id === currentId ? <CheckCircle2 aria-hidden /> : null}
            </button>
          </li>
        ))}
      </ul>
    </motion.div>
  );
}

function ManualSheet({
  templates,
  onClose,
  onOpenTemplate,
}: {
  templates: ReviewTemplate[];
  onClose: () => void;
  onOpenTemplate: (id: string) => void;
}) {
  return (
    <SheetShell
      label="قوالب يدوية"
      cover={null}
      title="قوالب يدوية"
      subtitle="لا يصلها أي هدف من الاختبار — تعيّنها يدوياً من ملف العميل ← التدريب"
      onClose={onClose}
    >
      <ul className="cc-tpl-review__list">
        {templates.map((t) => (
          <li key={t.id}>
            <button
              type="button"
              className="cc-tpl-review__card"
              onClick={() => onOpenTemplate(t.id)}
            >
              <span className="cc-tpl-review__cover">
                {templateCoverSrc(t.strategy) ? (
                  <img src={templateCoverSrc(t.strategy)!} alt="" />
                ) : (
                  <Dumbbell aria-hidden />
                )}
              </span>
              <span className="cc-tpl-review__body">
                <strong>{t.name_ar}</strong>
                <span className="cc-tpl-review__meter">
                  <span className="cc-tpl-review__bar">
                    <i style={{ width: `${templateVideoCoverage(t).pct}%` }} />
                  </span>
                  <small>
                    <Video aria-hidden /> {templateVideoCoverage(t).pct}% فيديو
                  </small>
                </span>
              </span>
              <ChevronLeft className="cc-client-card__chev" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
    </SheetShell>
  );
}

function TemplateSheet({
  template,
  lines,
  onClose,
  onUploaded,
}: {
  template: ReviewTemplate;
  lines: ReturnType<typeof summarizeAudience>;
  onClose: () => void;
  onUploaded: () => void;
}) {
  const workoutDays = (template.sessions ?? []).filter((s) => (s.exercises ?? []).length > 0);
  const [day, setDay] = useState(workoutDays[0]?.day ?? 1);
  const [uploadFor, setUploadFor] = useState<ReviewExercise | null>(null);
  const [playing, setPlaying] = useState<ReviewExercise | null>(null);
  const [editing, setEditing] = useState(false);
  const session = workoutDays.find((s) => s.day === day) ?? workoutDays[0];
  const cover = templateCoverSrc(template.strategy);
  const cov = templateVideoCoverage(template);

  return (
    <>
      <motion.div
        className="fixed inset-0 bg-black/40"
        style={{ zIndex: 84 }}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
      />
      <motion.div
        dir="rtl"
        role="dialog"
        aria-modal="true"
        aria-label={template.name_ar}
        className="cc-tpl-sheet"
        style={{ zIndex: 85 }}
        initial={{ y: "100%" }}
        animate={{ y: 0 }}
        exit={{ y: "100%" }}
        transition={{ type: "spring", stiffness: 300, damping: 32 }}
      >
        <div className="cc-tpl-sheet__hero">
          {cover ? <img src={cover} alt="" /> : null}
          <div className="cc-tpl-sheet__shade" />
          <button
            type="button"
            className="cc-tpl-sheet__close"
            aria-label="إغلاق"
            onClick={onClose}
          >
            <X aria-hidden />
          </button>
          <div className="cc-tpl-sheet__title">
            <h2>{template.name_ar}</h2>
            <p>
              {template.weeks} أسابيع · {workoutDays.length} حصص · {cov.pct}% فيديو
              {template.female_media ? " · يفضّل فيديو نسائي" : ""}
            </p>
          </div>
        </div>

        <div className="cc-tpl-sheet__scroll">
          <section className="cc-tpl-sheet__section">
            <h3>
              <Users aria-hidden /> من يحصل على هذه النسخة
            </h3>
            {lines.length ? (
              <ul className="cc-tpl-sheet__who">
                {lines.map((l) => (
                  <li key={`${l.gender}-${l.goal}`} data-fallback={l.fallback}>
                    <b>
                      {l.gender} · {l.goal}
                    </b>
                    <span>{l.detail}</span>
                    {l.fallback ? <em>كبديل أقرب</em> : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="cc-tpl-sheet__manual">
                لا يصله أي عميل تلقائياً من الاختبار. عيّنه يدوياً من ملف العميل ← تبويب التدريب عند
                الحاجة.
              </p>
            )}
          </section>

          <section className="cc-tpl-sheet__section">
            <h3>
              <Dumbbell aria-hidden /> محتوى الحصص
            </h3>
            <div className="cc-tpl-sheet__days" role="tablist" aria-label="الحصص">
              {workoutDays.map((s, i) => (
                <button
                  key={s.day}
                  type="button"
                  role="tab"
                  aria-selected={s.day === day}
                  className={s.day === day ? "is-active" : undefined}
                  disabled={editing && s.day !== day}
                  onClick={() => setDay(s.day)}
                >
                  الحصة {i + 1}
                  <small>{s.title}</small>
                </button>
              ))}
            </div>
            {editing && session ? (
              <ProgramSessionEditor
                key={`${template.id}-${session.day}-${template.updated_at ?? ""}`}
                templateId={template.id}
                templateUpdatedAt={template.updated_at ?? null}
                environment={template.environment}
                preferFemale={template.female_media}
                day={session.day}
                sessionTitle={session.title}
                exercises={session.exercises ?? []}
                thumbFor={(ex) => exerciseThumb(ex, template.female_media)}
                onCancel={() => setEditing(false)}
                onSaved={() => {
                  setEditing(false);
                  onUploaded();
                }}
              />
            ) : (
              <>
                <ul className="cc-tpl-sheet__exercises">
                  {(session?.exercises ?? []).map((ex, index) => (
                    <ExerciseCard
                      key={`${ex.id}-${ex.role}-${index}`}
                      ex={ex}
                      index={index}
                      preferFemale={template.female_media}
                      onPlay={() => setPlaying(ex)}
                      onUpload={() => setUploadFor(ex)}
                    />
                  ))}
                </ul>
                {session ? (
                  <button
                    type="button"
                    className="cc-btn cc-btn--primary cc-tpl-sheet__edit"
                    onClick={() => setEditing(true)}
                  >
                    <Pencil aria-hidden /> تعديل الحصة
                  </button>
                ) : null}
              </>
            )}
          </section>
        </div>

        <AnimatePresence>
          {playing ? (
            <ExercisePlayerPanel
              key={playing.id}
              ex={playing}
              preferFemale={template.female_media}
              onClose={() => setPlaying(null)}
              onUpload={() => {
                setUploadFor(playing);
                setPlaying(null);
              }}
            />
          ) : null}
        </AnimatePresence>
        <AnimatePresence>
          {uploadFor ? (
            <motion.div
              className="cc-tpl-sheet__upload-panel"
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ type: "spring", stiffness: 320, damping: 32 }}
            >
              <div className="cc-focus-clients__sheet-head">
                <strong>
                  <bdi>{uploadFor.name_ar}</bdi>
                </strong>
                <button type="button" aria-label="إغلاق" onClick={() => setUploadFor(null)}>
                  <X aria-hidden />
                </button>
              </div>
              <ExerciseVideoUploader
                exerciseId={uploadFor.id}
                externalId={uploadFor.external_id}
                hasStandard={exerciseMediaState(uploadFor).standard}
                hasFemale={exerciseMediaState(uploadFor).female}
                onUploaded={onUploaded}
              />
            </motion.div>
          ) : null}
        </AnimatePresence>
      </motion.div>
    </>
  );
}

/* ───────── exercise card + player (session content) ───────── */

function exerciseThumb(ex: { external_id: string }, preferFemale: boolean): string | null {
  const b = bundledExerciseMedia(ex.external_id);
  const id = ex.external_id.toUpperCase();
  const female = b.femaleStills ? `/exercises/${id}/female/stages/stage-b-thumb.webp` : null;
  const standard =
    getExerciseStageListThumb(id) ??
    (b.stills ? `/exercises/${id}/stages/stage-b-thumb.webp` : null);
  // Mirror the client runtime: a template that does not prefer female media only ever plays the
  // standard (men's) media, so never fall back to the female demonstrator here.
  return preferFemale ? (female ?? standard) : standard;
}

type VideoSource = { variant: "female" | "standard"; storage?: string; url?: string };

function exerciseVideoSources(ex: ReviewExercise): VideoSource[] {
  const id = ex.external_id.toUpperCase();
  const out: VideoSource[] = [];
  if (String(ex.female_video ?? "").toUpperCase() === "READY")
    out.push({ variant: "female", storage: `exercises/${id}/female/exercise.mp4` });
  const bf = bundledVariantVideoUrl(id, "FEMALE");
  if (bf) out.push({ variant: "female", url: bf });
  if (String(ex.video_status ?? "").toLowerCase() === "ready")
    out.push({ variant: "standard", storage: `exercises/${id}/exercise.mp4` });
  const bs = bundledVariantVideoUrl(id, "STANDARD");
  if (bs) out.push({ variant: "standard", url: bs });
  return out;
}

function ExerciseCard({
  ex,
  index,
  preferFemale,
  onPlay,
  onUpload,
}: {
  ex: ReviewExercise;
  index: number;
  preferFemale: boolean;
  onPlay: () => void;
  onUpload: () => void;
}) {
  const m = exerciseMediaState(ex);
  const thumb = exerciseThumb(ex, preferFemale);
  // What the template's clients actually get (see exerciseThumb).
  const hasVideo = preferFemale ? m.female || m.standard : m.standard;
  const femaleOnly = !preferFemale && m.female && !m.standard;
  const [broken, setBroken] = useState(false);
  return (
    <motion.li
      className="cc-ex-card"
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, delay: Math.min(index, 10) * 0.03 }}
    >
      <button
        type="button"
        className="cc-ex-card__media"
        onClick={hasVideo ? onPlay : onUpload}
        aria-label={hasVideo ? `تشغيل فيديو ${ex.name_ar}` : `رفع فيديو ${ex.name_ar}`}
      >
        {thumb && !broken ? (
          <img src={thumb} alt="" loading="lazy" decoding="async" onError={() => setBroken(true)} />
        ) : (
          <Dumbbell aria-hidden />
        )}
        {hasVideo ? (
          <span className="cc-ex-card__play">
            <Play aria-hidden />
          </span>
        ) : (
          <span className="cc-ex-card__novideo">
            {femaleOnly ? "بلا فيديو رجالي" : "بلا فيديو"}
          </span>
        )}
      </button>
      <span className="cc-ex-card__body">
        <b>
          <bdi>{ex.name_ar}</bdi>
        </b>
        <small>
          <span className="cc-ex-card__role" data-role={ex.role ?? ""}>
            {ROLE_AR[ex.role ?? ""] ?? "تمرين"}
          </span>
          {ex.sets ?? 1}×{(ex.reps ?? "—").replace(/\s*sec\b/i, " ث")}
        </small>
        <span className="cc-tpl-sheet__badges">
          <i data-on={m.female} title="فيديو نسائي">
            ♀
          </i>
          <i data-on={m.standard} title="فيديو رجالي">
            ♂
          </i>
          <i data-on={m.stills} title="صور">
            <ImageIcon aria-hidden />
          </i>
          <code>{ex.external_id}</code>
        </span>
      </span>
      <button
        type="button"
        className="cc-tpl-sheet__upload"
        onClick={onUpload}
        aria-label={`رفع فيديو ${ex.name_ar}`}
      >
        <Video aria-hidden />
      </button>
    </motion.li>
  );
}

function ExercisePlayerPanel({
  ex,
  preferFemale,
  onClose,
  onUpload,
}: {
  ex: ReviewExercise;
  preferFemale: boolean;
  onClose: () => void;
  onUpload: () => void;
}) {
  const sources = exerciseVideoSources(ex);
  const variants = [...new Set(sources.map((s) => s.variant))];
  const [variant, setVariant] = useState<"female" | "standard">(
    preferFemale && variants.includes("female") ? "female" : (variants[0] ?? "standard"),
  );
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setUrl(null);
    setFailed(false);
    void (async () => {
      for (const s of sources.filter((x) => x.variant === variant)) {
        if (s.url) {
          if (!cancelled) setUrl(s.url);
          return;
        }
        try {
          const signed = s.storage ? await fetchExerciseMediaUrl(s.storage) : null;
          if (signed) {
            if (!cancelled) setUrl(signed);
            return;
          }
        } catch {
          // next source
        }
      }
      if (!cancelled) setFailed(true);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [variant, ex.id]);

  return (
    <motion.div
      className="cc-tpl-sheet__upload-panel cc-ex-player"
      initial={{ y: "100%" }}
      animate={{ y: 0 }}
      exit={{ y: "100%" }}
      transition={{ type: "spring", stiffness: 320, damping: 32 }}
    >
      <div className="cc-focus-clients__sheet-head">
        <strong>
          <bdi>{ex.name_ar}</bdi>
        </strong>
        <button type="button" aria-label="إغلاق" onClick={onClose}>
          <X aria-hidden />
        </button>
      </div>
      {variants.length > 1 ? (
        <div className="cc-ex-player__switch" role="tablist" aria-label="نسخة الفيديو">
          {variants.map((v) => (
            <button
              key={v}
              type="button"
              role="tab"
              aria-selected={variant === v}
              className={variant === v ? "is-active" : undefined}
              onClick={() => setVariant(v)}
            >
              {v === "female" ? "♀ نسائي" : "♂ رجالي"}
            </button>
          ))}
        </div>
      ) : null}
      <div className="cc-ex-player__frame">
        {url ? (
          <video key={url} src={url} autoPlay muted loop playsInline controls />
        ) : failed ? (
          <p>تعذر تشغيل الفيديو. ارفعه من جديد.</p>
        ) : (
          <p>نحمّل الفيديو…</p>
        )}
      </div>
      <button type="button" className="cc-btn cc-btn--ghost" onClick={onUpload}>
        <Video aria-hidden /> استبدال أو رفع نسخة أخرى
      </button>
    </motion.div>
  );
}
