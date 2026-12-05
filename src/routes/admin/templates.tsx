import { createFileRoute, Link } from "@tanstack/react-router";
import { AnimatePresence, motion } from "framer-motion";
import {
  Check,
  CheckCircle2,
  ChevronLeft,
  Copy,
  Dumbbell,
  Eye,
  FileClock,
  Home,
  ImageIcon,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Repeat,
  Play,
  Trash2,
  Users,
  Video,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AdminErrorState } from "@/components/admin/AdminPage";
import { ExerciseVideoUploader } from "@/components/admin/ExerciseVideoUploader";
import { AdminClientExercisePreview } from "@/components/admin/programs/AdminClientExercisePreview";
import { ProgramSessionEditor } from "@/components/admin/programs/ProgramSessionEditor";
import {
  ENV_LABEL_AR,
  GOAL_ENVS,
  QUIZ_GOALS,
  DAYS_IN_SENTENCE_AR,
  DAYS_LABEL_AR,
  copyTemplateForGoal,
  createProgramVersion,
  exerciseMediaState,
  fetchGoalMapping,
  fetchProgramRequests,
  fetchTemplatesReview,
  discardProgramDraft,
  pickVersionForDays,
  publishProgramDraft,
  removeProgramVersion,
  setGoalTemplate,
  templateVideoCoverage,
  type GoalCell,
  type ProgramRequest,
  type ReviewExercise,
  type ReviewTemplate,
  type summarizeAudience,
} from "@/lib/admin/admin-templates-review";
import { goalCoverSrc, templateCoverSrc } from "@/lib/admin/template-cover";
import { bundledExerciseMedia } from "@/lib/platform/exercise-media-manifest.generated";
import { bundledVariantVideoUrl } from "@/lib/platform/exercise-real-motion-video";
import { fetchExerciseMediaUrl } from "@/lib/platform/exercise-media";
import { UploadedVideoFrame, uploadedExerciseVideoPath } from "@/components/admin/exercise-media/UploadedVideoFrame";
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
    // 2026-12-04: one template serves every level (links are mirrored), so only the place matters here.
    const parts = GOAL_ENVS.filter((e) => list.some((c) => c.environment === e)).map(
      (e) => ENV_LABEL_AR[e]!,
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
  const [requests, setRequests] = useState<ProgramRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [gender, setGender] = useState<Goal["gender"]>("female");
  const [openGoal, setOpenGoal] = useState<Goal | null>(null);
  const [openAt, setOpenAt] = useState<{ place: Place; days: number } | null>(null);
  const [manualOpen, setManualOpen] = useState(false);
  const [openTemplateId, setOpenTemplateId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [t, m, req] = await Promise.all([
        fetchTemplatesReview(),
        fetchGoalMapping(),
        fetchProgramRequests().catch(() => [] as ProgramRequest[]),
      ]);
      setTemplates(t);
      setCells(m.cells);
      setRequests(req);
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
  const usedIds = new Set(cells.map((c) => c.template_id));
  const manualTemplates = templates.filter((t) => !usedIds.has(t.id) && !t.draft);
  const draftsOf = (g: Goal) =>
    templates.filter(
      (t) => t.draft && t.pending_cell?.gender === g.gender && t.pending_cell?.goal_id === g.goalId,
    );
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
    const covered = new Set(own.map((c) => c.environment)).size;
    return { templates: ids.length, video, suggested, missing: GOAL_ENVS.length - covered, offGoal };
  };
  const goalStatus = (g: Goal): { tone: "ok" | "warn" | "bad"; label: string } => {
    const st = goalStats(g);
    if (draftsOf(g).length) return { tone: "warn", label: "مسودة بانتظارك" };
    if (st.missing > 0) return { tone: "bad", label: `ناقص ${st.missing}` };
    // 2026-12-06: no manual «إغلاق» any more — a goal with gym and home versions is ready; a client who picks
    // other days gets the nearest version, and «طلبات العملاء» shows which days are worth adding.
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
          العميل يحصل على برنامج هدفه، والنسخة حسب المكان وعدد الأيام الذي يختاره. الأوزان والتكرارات تتقدّم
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

      {!loading && requests.length ? (
        <RequestsPanel
          requests={requests}
          cells={cells}
          onOpen={(g, place, days) => {
            setGender(g.gender);
            setOpenAt({ place, days });
            setOpenGoal(g);
          }}
        />
      ) : null}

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
              <button
                type="button"
                className="cc-prog-row"
                onClick={() => {
                  setOpenAt(null);
                  setOpenGoal(g);
                }}
              >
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
            initialPlace={openAt?.place}
            initialDays={openAt?.days}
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

/** «طلبات العملاء» (2026-12-06): what new clients chose, and the choices with no exact version yet. */
function RequestsPanel({
  requests,
  cells,
  onOpen,
}: {
  requests: ProgramRequest[];
  cells: GoalCell[];
  onOpen: (goal: Goal, place: Place, days: number) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const goalOf = (r: ProgramRequest) =>
    QUIZ_GOALS.find((g) => g.gender === r.gender && g.goalId === r.goal_id) ?? null;
  const placeOf = (r: ProgramRequest): Place | null =>
    r.environment === "HOME" || r.environment === "GYM" ? r.environment : null;
  const versions = (r: ProgramRequest) =>
    cells
      .filter(
        (c) =>
          c.gender === r.gender && c.goal_id === r.goal_id && c.environment === placeOf(r) && c.level === "BEGINNER",
      )
      .sort((a, b) => a.days - b.days);
  const rows = requests
    .map((r) => {
      const goal = goalOf(r);
      const place = placeOf(r);
      const vs = versions(r);
      const exact = r.days != null && vs.some((v) => v.days === r.days);
      const nearest = exact ? null : pickVersionForDays(vs, r.days);
      return { r, goal, place, exact, nearest };
    })
    .filter((x) => x.goal && x.place && x.r.days);
  const gaps = new Map<string, { goal: Goal; place: Place; days: number; count: number; nearest: number | null; last: string }>();
  for (const x of rows) {
    if (x.exact) continue;
    const key = `${x.r.gender}|${x.r.goal_id}|${x.place}|${x.r.days}`;
    const g = gaps.get(key);
    if (g) {
      g.count += 1;
      if (x.r.created_at > g.last) g.last = x.r.created_at;
    } else {
      gaps.set(key, {
        goal: x.goal!,
        place: x.place!,
        days: x.r.days!,
        count: 1,
        nearest: x.nearest?.days ?? null,
        last: x.r.created_at,
      });
    }
  }
  const gapList = [...gaps.values()].sort((a, b) => b.count - a.count || b.last.localeCompare(a.last));
  const recent = showAll ? rows : rows.slice(0, 5);
  const dateAr = (iso: string) =>
    new Date(iso).toLocaleDateString("ar", { day: "numeric", month: "short" });
  const choice = (gender: string, label: string, place: Place, days: number) =>
    `${gender === "female" ? "نساء" : "رجال"} · ${label} · ${ENV_LABEL_AR[place]} · ${DAYS_LABEL_AR(days)}`;

  return (
    <section className="cc-req" aria-label="طلبات العملاء">
      <h2>
        <Users aria-hidden /> طلبات العملاء
      </h2>
      <p className="cc-req__hint">
        ما اختاره العملاء الجدد في الاختبار. إذا تكرر اختيار بدون نسخة مطابقة، أنشئ نسخته من هنا.
      </p>

      {gapList.length ? (
        <ul className="cc-req__gaps">
          {gapList.map((g) => (
            <li key={`${g.goal.gender}-${g.goal.goalId}-${g.place}-${g.days}`} data-hot={g.count >= 2}>
              <div>
                <b>{choice(g.goal.gender, g.goal.label, g.place, g.days)}</b>
                <small>
                  {g.count} {g.count === 1 ? "عميل" : "عملاء"} ·{" "}
                  {g.nearest ? `يحصلون الآن على نسخة ${DAYS_LABEL_AR(g.nearest)}` : "ينتظرون: لا توجد نسخة لهذا المكان"}
                </small>
              </div>
              {g.count >= 2 ? <em>مطلوب</em> : null}
              <button type="button" onClick={() => onOpen(g.goal, g.place, g.days)}>
                <Plus aria-hidden /> إنشاء
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="cc-req__ok">
          <CheckCircle2 aria-hidden /> كل اختيارات العملاء لها نسخة مطابقة.
        </p>
      )}

      <h3>آخر العملاء</h3>
      <ul className="cc-req__list">
        {recent.map((x) => (
          <li key={x.r.user_id}>
            <span>
              <b>{x.r.name ?? "عميل"}</b>
              <small>
                {choice(x.r.gender, x.goal!.label, x.place!, x.r.days!)} · {dateAr(x.r.created_at)}
              </small>
            </span>
            <i data-ok={x.exact}>{x.exact ? "مطابق" : x.nearest ? `أقرب: ${DAYS_LABEL_AR(x.nearest.days)}` : "ينتظر"}</i>
          </li>
        ))}
      </ul>
      {rows.length > 5 ? (
        <button type="button" className="cc-req__more" onClick={() => setShowAll((v) => !v)}>
          {showAll ? "عرض أقل" : `عرض الكل (${rows.length})`}
        </button>
      ) : null}
    </section>
  );
}

type Place = GoalCell["environment"];
type Level = GoalCell["level"];
const PREVIEW_DAYS = [2, 3, 4, 5, 6] as const;
const PLACE_TITLE: Record<Place, string> = { GYM: "نسخ الصالة", HOME: "نسخ المنزل" };

function GoalSheet({
  goal,
  templates,
  cells,
  initialPlace,
  initialDays,
  onClose,
  onOpenTemplate,
  onChanged,
}: {
  goal: Goal;
  templates: ReviewTemplate[];
  cells: GoalCell[];
  /** Opened from «طلبات العملاء»: start on the client's choice. */
  initialPlace?: Place;
  initialDays?: number;
  onClose: () => void;
  onOpenTemplate: (id: string) => void;
  onChanged: () => void;
}) {
  // The answers chosen in «شاهد كما يراه العميل» drive the whole sheet (owner request 2026-12-01).
  const [place, setPlace] = useState<Place>(initialPlace ?? "GYM");
  // No level choice since 2026-12-04: every link is mirrored to the three levels by the database, so the
  // beginner cells stand for all of them.
  const level: Level = "BEGINNER";
  const [days, setDays] = useState<number>(initialDays ?? 3);
  const [picking, setPicking] = useState<(CellKey & { days: number; currentId: string }) | null>(
    null,
  );
  const [adding, setAdding] = useState<{ days: number | null; convert: boolean } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const byId = new Map(templates.map((t) => [t.id, t]));
  const own = cells.filter((c) => c.gender === goal.gender && c.goal_id === goal.goalId);
  const versionsFor = (env: Place, lvl: Level) =>
    own.filter((c) => c.environment === env && c.level === lvl).sort((a, b) => a.days - b.days);
  const versions = versionsFor(place, level);
  const exact = versions.find((v) => v.days === days) ?? null;
  const nearest = exact ? null : pickVersionForDays(versions, days);
  const nearestT = nearest ? (byId.get(nearest.template_id) ?? null) : null;
  const exactT = exact ? (byId.get(exact.template_id) ?? null) : null;
  const samePlaceSources = own.filter((c) => c.environment === place);
  const gymSources = own.filter((c) => c.environment === "GYM");
  const canConvert = place === "HOME" && gymSources.length > 0;
  const drafts = templates.filter(
    (t) =>
      t.draft && t.pending_cell?.gender === goal.gender && t.pending_cell?.goal_id === goal.goalId,
  );
  const draftsHere = drafts
    .filter((t) => t.pending_cell?.environment === place && t.pending_cell?.level === level)
    .sort((a, b) => (a.pending_cell?.days ?? 0) - (b.pending_cell?.days ?? 0));
  const draftExact = draftsHere.find((t) => t.pending_cell?.days === days) ?? null;
  const draftNotice = draftExact ? (
    <button
      type="button"
      className="cc-btn cc-btn--primary"
      onClick={() => onOpenTemplate(draftExact.id)}
    >
      <FileClock aria-hidden /> مسودة بانتظار اعتمادك — افتحها
    </button>
  ) : null;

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
    return [...others];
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

  const Seg = <T extends string | number>({
    label,
    items,
    value,
    onChange,
    render,
    suffix,
  }: {
    label: string;
    items: readonly T[];
    value: T;
    onChange: (v: T) => void;
    render: (v: T) => string;
    suffix?: string;
  }) => (
    <div
      className={`cc-prog-preview__row${suffix ? " is-days" : ""}`}
      role="radiogroup"
      aria-label={label}
    >
      {items.map((v) => (
        <button
          key={String(v)}
          type="button"
          role="radio"
          aria-checked={value === v}
          className={value === v ? "is-on" : undefined}
          onClick={() => onChange(v)}
        >
          {render(v)}
        </button>
      ))}
      {suffix ? <span>{suffix}</span> : null}
    </div>
  );

  return (
    <SheetShell
      label={goal.label}
      cover={goalCoverSrc(goal.gender, goal.goalId)}
      title={`${goal.gender === "female" ? "نساء" : "رجال"} · ${goal.label}`}
      subtitle="اختر كما يختار العميل في الاختبار"
      onClose={onClose}
    >
      {error ? <p className="cc-goal-error">{error}</p> : null}

      <section className="cc-prog-preview" aria-label="شاهد كما يراه العميل">
        <h3>
          <Users aria-hidden /> شاهد كما يراه العميل
        </h3>
        <Seg
          label="المكان"
          items={GOAL_ENVS}
          value={place}
          onChange={setPlace}
          render={(e) => ENV_LABEL_AR[e]!}
        />
        <Seg
          label="أيام التمرين"
          items={PREVIEW_DAYS}
          value={days}
          onChange={setDays}
          render={(d) => String(d)}
          suffix="أيام"
        />

        {exactT ? (
          <button
            type="button"
            className="cc-prog-preview__result"
            onClick={() => onOpenTemplate(exactT.id)}
          >
            <span>
              <small>يحصل على</small>
              <b>{exactT.name_ar}</b>
            </span>
            <ChevronLeft aria-hidden />
          </button>
        ) : nearestT ? (
          // 2026-12-06: no warning — the client simply gets the nearest version (owner decision).
          <button
            type="button"
            className="cc-prog-preview__result"
            onClick={() => onOpenTemplate(nearestT.id)}
          >
            <span>
              <small>يحصل على · أقرب نسخة</small>
              <b>{nearestT.name_ar}</b>
            </span>
            <ChevronLeft aria-hidden />
          </button>
        ) : (
          <div className="cc-prog-preview__gap is-missing">
            <b>
              لا توجد أي نسخة {ENV_LABEL_AR[place]}.
            </b>
            <p>العميل الذي يختار هذا سينتظرك في «ما يحتاجك الآن» حتى تضيف نسخة.</p>
            {draftNotice ??
              (samePlaceSources.length ? (
                <button
                  type="button"
                  className="cc-btn cc-btn--primary"
                  onClick={() => setAdding({ days, convert: false })}
                >
                  <Plus aria-hidden /> إضافة نسخة {DAYS_IN_SENTENCE_AR(days)}
                </button>
              ) : canConvert ? (
                <button
                  type="button"
                  className="cc-btn cc-btn--primary"
                  onClick={() => setAdding({ days, convert: true })}
                >
                  <Home aria-hidden /> تحويل نسخة الصالة إلى المنزل
                </button>
              ) : (
                <button
                  type="button"
                  className="cc-btn cc-btn--primary"
                  onClick={() =>
                    setPicking({
                      gender: goal.gender,
                      goal_id: goal.goalId,
                      environment: place,
                      level,
                      days,
                      currentId: "",
                    })
                  }
                >
                  <Plus aria-hidden /> اختيار قالب من المكتبة
                </button>
              ))}
          </div>
        )}
      </section>

      <section className="cc-tpl-sheet__section">
        <h3>
          {place === "HOME" ? <Home aria-hidden /> : <Dumbbell aria-hidden />} {PLACE_TITLE[place]}
        </h3>
        <div className="cc-goal-cells">
          {versions.length === 0 ? (
            <p className="cc-goal-cell__empty">
              لا توجد نسخ لهذا المكان بعد. القالب الذي تكمله في «مكتبة القوالب» لهذا الهدف يُضاف هنا تلقائياً.
            </p>
          ) : null}
          {versions.map((cell) => {
            const t = byId.get(cell.template_id);
            const cov = t ? templateVideoCoverage(t) : null;
            const shared = t ? sharedWith(t.id) : [];
            const key = `${place}-${level}-${cell.days}`;
            return (
              <div
                key={key}
                className="cc-goal-cell"
                data-suggested={cell.source === "seeded"}
                data-current={cell.days === days}
              >
                <span className="cc-goal-cell__level">{DAYS_LABEL_AR(cell.days)}</span>
                {t ? (
                  <button
                    type="button"
                    className="cc-goal-cell__tpl"
                    onClick={() => onOpenTemplate(t.id)}
                  >
                    <span className="cc-goal-cell__cover">
                      {templateCoverSrc(t.strategy, t.gender) ? (
                        <img src={templateCoverSrc(t.strategy, t.gender)!} alt="" />
                      ) : null}
                    </span>
                    <span className="cc-goal-cell__body">
                      <b>{t.name_ar}</b>
                      <small>فيديو {cov?.pct ?? 0}%</small>
                      {shared.length ? (
                        <em>
                          <Users aria-hidden /> مشترك مع {shared.length}{" "}
                          {shared.length === 1 ? "هدف آخر" : "أهداف أخرى"}
                        </em>
                      ) : (
                        <em className="is-own">خاص بهذا الهدف</em>
                      )}
                    </span>
                    <ChevronLeft className="cc-client-card__chev" aria-hidden />
                  </button>
                ) : null}
                <div className="cc-goal-cell__actions">
                  {cell.source === "seeded" && t ? (
                    <button
                      type="button"
                      disabled={busy === key}
                      className="is-primary"
                      onClick={() =>
                        void run(key, () =>
                          setGoalTemplate({
                            gender: goal.gender,
                            goal_id: goal.goalId,
                            environment: place,
                            level,
                            template_id: t.id,
                            replaceDays: cell.days,
                          }),
                        )
                      }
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
                        environment: place,
                        level,
                        days: cell.days,
                        currentId: cell.template_id,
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
                            `${goal.label} · ${ENV_LABEL_AR[place]} · ${DAYS_LABEL_AR(cell.days)}`,
                          );
                          await setGoalTemplate({
                            gender: goal.gender,
                            goal_id: goal.goalId,
                            environment: place,
                            level,
                            template_id: id,
                            replaceDays: cell.days,
                          });
                        })
                      }
                    >
                      <Copy aria-hidden /> نسخة خاصة
                    </button>
                  ) : null}
                  {versions.length > 1 ? (
                    <button
                      type="button"
                      className="is-danger"
                      disabled={busy === `${key}-rm`}
                      onClick={() =>
                        void run(`${key}-rm`, () =>
                          removeProgramVersion({
                            gender: goal.gender,
                            goalId: goal.goalId,
                            environment: place,
                            level,
                            days: cell.days,
                          }),
                        )
                      }
                    >
                      <Trash2 aria-hidden /> حذف
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
          {draftsHere.map((t) => (
            <div key={t.id} className="cc-goal-cell" data-draft="true">
              <span className="cc-goal-cell__level">
                مسودة · {DAYS_LABEL_AR(t.pending_cell?.days ?? t.days)}
              </span>
              <button
                type="button"
                className="cc-goal-cell__tpl"
                onClick={() => onOpenTemplate(t.id)}
              >
                <span className="cc-goal-cell__cover">
                  <FileClock aria-hidden />
                </span>
                <span className="cc-goal-cell__body">
                  <b>{t.name_ar}</b>
                  <small>
                    لا يراها العملاء بعد · {t.conversion_report?.length ?? 0} تبديل تلقائي
                  </small>
                  <em className="is-draft">افتحها لمراجعة التبديلات ثم اعتمدها</em>
                </span>
                <ChevronLeft className="cc-client-card__chev" aria-hidden />
              </button>
            </div>
          ))}
          {samePlaceSources.length || canConvert ? (
            <button
              type="button"
              className="cc-sess-edit__add"
              onClick={() => setAdding({ days, convert: !samePlaceSources.length })}
            >
              {samePlaceSources.length ? <Plus aria-hidden /> : <Home aria-hidden />}{" "}
              {samePlaceSources.length ? "إضافة نسخة جديدة" : "تحويل نسخة الصالة إلى المنزل"}
            </button>
          ) : null}
        </div>
      </section>


      <AnimatePresence>
        {picking ? (
          <TemplatePicker
            cell={picking}
            goal={goal}
            templates={templates}
            currentId={picking.currentId}
            onClose={() => setPicking(null)}
            onPick={(templateId) =>
              void run(`${picking.environment}-${picking.level}`, async () => {
                await setGoalTemplate({
                  gender: picking.gender,
                  goal_id: picking.goal_id,
                  environment: picking.environment,
                  level: picking.level,
                  template_id: templateId,
                  replaceDays: picking.currentId ? picking.days : null,
                });
                setPicking(null);
              })
            }
          />
        ) : null}
      </AnimatePresence>

      <AnimatePresence>
        {adding ? (
          <AddVersionSheet
            goal={goal}
            place={place}
            level={level}
            initialDays={adding.days}
            existingDays={[
              ...versions.map((v) => v.days),
              ...draftsHere.map((t) => t.pending_cell?.days ?? t.days),
            ]}
            sources={(place === "HOME" ? [...samePlaceSources, ...gymSources] : samePlaceSources)
              .map((c) => ({ cell: c, t: byId.get(c.template_id) }))
              .filter((x): x is { cell: GoalCell; t: ReviewTemplate } => Boolean(x.t))}
            onClose={() => setAdding(null)}
            onCreated={(id, d) => {
              setAdding(null);
              setDays(d);
              onChanged();
              onOpenTemplate(id);
            }}
          />
        ) : null}
      </AnimatePresence>
    </SheetShell>
  );
}

function AddVersionSheet({
  goal,
  place,
  level,
  initialDays,
  existingDays,
  sources,
  onClose,
  onCreated,
}: {
  goal: Goal;
  place: Place;
  level: Level;
  initialDays: number | null;
  existingDays: number[];
  sources: Array<{ cell: GoalCell; t: ReviewTemplate }>;
  onClose: () => void;
  onCreated: (templateId: string, days: number) => void;
}) {
  const free = PREVIEW_DAYS.filter((d) => !existingDays.includes(d));
  const [days, setDays] = useState<number | null>(
    initialDays != null && free.includes(initialDays as (typeof PREVIEW_DAYS)[number])
      ? initialDays
      : (free[0] ?? null),
  );
  // Unique source templates, closest first: same level, then same place, then nearest days.
  // (one template can serve two levels, e.g. intermediate + advanced: keep the entry for this level)
  const unique = new Map<string, (typeof sources)[number]>();
  for (const x of sources) {
    const prev = unique.get(x.t.id);
    if (!prev || (prev.cell.level !== level && x.cell.level === level)) unique.set(x.t.id, x);
  }
  const ordered = [...unique.values()].sort(
    (a, b) =>
      Number(b.cell.level === level) - Number(a.cell.level === level) ||
      Number(b.cell.environment === place) - Number(a.cell.environment === place) ||
      Math.abs(a.cell.days - (days ?? 3)) - Math.abs(b.cell.days - (days ?? 3)),
  );
  const [sourceId, setSourceId] = useState<string | null>(ordered[0]?.t.id ?? null);
  const source = ordered.find((x) => x.t.id === sourceId);
  // A gym version chosen for a home version is converted (draft for review).
  const convert = place === "HOME" && source?.cell.environment === "GYM";
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const create = async () => {
    if (!days || !sourceId) return;
    setSaving(true);
    setError(null);
    try {
      const res = await createProgramVersion({
        gender: goal.gender,
        goalId: goal.goalId,
        goalLabel: goal.label,
        environment: place,
        level,
        days,
        sourceTemplateId: sourceId,
        convertGym: convert,
      });
      onCreated(res.id, days);
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر إنشاء النسخة.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <motion.div
      className="cc-tpl-sheet__upload-panel cc-add-version"
      initial={{ y: "100%" }}
      animate={{ y: 0 }}
      exit={{ y: "100%" }}
      transition={{ type: "spring", stiffness: 320, damping: 32 }}
    >
      <div className="cc-focus-clients__sheet-head">
        <strong>
          {convert ? "تحويل من الصالة" : "نسخة جديدة"} · {ENV_LABEL_AR[place]}
        </strong>
        <button type="button" aria-label="إغلاق" onClick={onClose}>
          <X aria-hidden />
        </button>
      </div>
      <div className="cc-add-version__field">
        <span>أيام التمرين في الأسبوع</span>
        <div className="cc-prog-preview__row">
          {PREVIEW_DAYS.map((d) => (
            <button
              key={d}
              type="button"
              disabled={existingDays.includes(d)}
              className={days === d ? "is-on" : undefined}
              onClick={() => setDays(d)}
            >
              {d}
            </button>
          ))}
        </div>
      </div>
      <div className="cc-add-version__field">
        <span>ابدأ من</span>
        <ul className="cc-add-version__sources">
          {ordered.map(({ t, cell }) => (
            <li key={t.id}>
              <button
                type="button"
                className={sourceId === t.id ? "is-on" : undefined}
                onClick={() => setSourceId(t.id)}
              >
                <span>
                  <b>{t.name_ar}</b>
                  {place === "HOME" && cell.environment === "GYM" ? (
                    <small>يُحوَّل من الصالة: تُستبدل تمارين الجيم وتبقى مسودة</small>
                  ) : null}
                </span>
                {sourceId === t.id ? <CheckCircle2 aria-hidden /> : null}
              </button>
            </li>
          ))}
        </ul>
      </div>
      {convert ? (
        <p className="cc-add-version__convert">
          سيستبدل النظام كل تمرين يحتاج جيم بأقرب تمرين منزلي (دمبل، شريط، أو وزن الجسم)، وتبقى
          النسخة <b>مسودة لا يراها العملاء</b> حتى تراجع التبديلات وتعتمدها.
        </p>
      ) : null}
      {days && source ? (
        <p className="cc-add-version__who">
          <b>من سيحصل عليها:</b> {goal.gender === "female" ? "نساء" : "رجال"} · {goal.label} ·{" "}
          {ENV_LABEL_AR[place]} · كل المستويات · اختاروا {DAYS_IN_SENTENCE_AR(days)}
          {convert ? "، بعد اعتمادك." : "."} العملاء الحاليون لا يتأثرون.
          {days !== source.t.days
            ? days > source.t.days
              ? ` الحصص الإضافية تُنسخ من حصص «${source.t.name_ar}»، ثم تعدّلها من «تعديل الحصة».`
              : ` تُحذف آخر ${source.t.days - days === 1 ? "حصة" : `${source.t.days - days} حصص`} من النسخة المصدر.`
            : ""}
        </p>
      ) : null}
      {!free.length ? <p className="cc-goal-error">كل أعداد الأيام موجودة لهذا الاختيار.</p> : null}
      {error ? <p className="cc-goal-error">{error}</p> : null}
      <button
        type="button"
        className="cc-btn cc-btn--primary"
        disabled={saving || !days || !sourceId}
        onClick={() => void create()}
      >
        {saving
          ? "جارٍ الإنشاء…"
          : days
            ? `إنشاء نسخة ${DAYS_IN_SENTENCE_AR(days)}`
            : "إنشاء النسخة"}
      </button>
    </motion.div>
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
    .filter((t) => !t.draft)
    .filter((t) => t.gender === goal.gender || t.gender === "all")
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
          {ENV_LABEL_AR[cell.environment]}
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
      <p className="cc-goal-picker__hint">
        تريد قالباً جديداً؟ أنشئه في <Link to="/admin/template-library">مكتبة القوالب</Link> ثم اختره هنا.
      </p>
      <ul>
        {options.map((t) => (
          <li key={t.id}>
            <button
              type="button"
              className={t.id === currentId ? "is-current" : undefined}
              onClick={() => onPick(t.id)}
            >
              <span className="cc-goal-cell__cover">
                {templateCoverSrc(t.strategy, t.gender) ? (
                  <img src={templateCoverSrc(t.strategy, t.gender)!} alt="" />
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
                {templateCoverSrc(t.strategy, t.gender) ? (
                  <img src={templateCoverSrc(t.strategy, t.gender)!} alt="" />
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
  const [previewAt, setPreviewAt] = useState<number | null>(null);
  const session = workoutDays.find((s) => s.day === day) ?? workoutDays[0];
  const cover = templateCoverSrc(template.strategy, template.gender);
  const cov = templateVideoCoverage(template);
  const [draftBusy, setDraftBusy] = useState<"approve" | "discard" | null>(null);
  const [draftError, setDraftError] = useState<string | null>(null);
  const draftAction = async (kind: "approve" | "discard") => {
    setDraftBusy(kind);
    setDraftError(null);
    try {
      if (kind === "approve") await publishProgramDraft(template.id);
      else await discardProgramDraft(template.id);
      onUploaded();
      if (kind === "discard") onClose();
    } catch (err) {
      setDraftError(err instanceof Error ? err.message : "تعذر تنفيذ الطلب.");
    } finally {
      setDraftBusy(null);
    }
  };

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
          {template.draft ? (
            <section className="cc-draft-panel" aria-label="مسودة">
              <h3>
                <FileClock aria-hidden /> مسودة لا يراها العملاء بعد
              </h3>
              <p>
                حُوّلت من الصالة إلى المنزل. راجع التبديلات والحصص أدناه، عدّل ما تريد، ثم اعتمدها
                لتصل للعملاء الذين يختارون هذا.
              </p>
              {template.conversion_report?.length ? (
                <ul className="cc-draft-panel__changes">
                  {template.conversion_report.map((c, i) => (
                    <li key={`${c.day}-${c.from_id}-${i}`}>
                      <span className="cc-draft-panel__day">
                        الحصة {c.day}
                        {c.day_title ? ` · ${c.day_title}` : ""}
                      </span>
                      <span className="cc-draft-panel__swap">
                        <s>{c.from_name}</s>
                        <ChevronLeft aria-hidden />
                        {c.to_name ? <b>{c.to_name}</b> : <em>حُذف (لا يوجد بديل منزلي)</em>}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>لم يحتج أي تمرين إلى تبديل.</p>
              )}
              {draftError ? <p className="cc-goal-error">{draftError}</p> : null}
              <div className="cc-draft-panel__actions">
                <button
                  type="button"
                  className="cc-btn cc-btn--ghost"
                  disabled={draftBusy !== null}
                  onClick={() => void draftAction("discard")}
                >
                  {draftBusy === "discard" ? "جارٍ الحذف…" : "حذف المسودة"}
                </button>
                <button
                  type="button"
                  className="cc-btn cc-btn--primary"
                  disabled={draftBusy !== null}
                  onClick={() => void draftAction("approve")}
                >
                  <CheckCircle2 aria-hidden />{" "}
                  {draftBusy === "approve" ? "جارٍ الاعتماد…" : "اعتماد ونشر"}
                </button>
              </div>
            </section>
          ) : null}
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
            ) : template.draft && template.pending_cell ? (
              <p className="cc-tpl-sheet__manual">
                بعد اعتمادك يصل إلى: {template.pending_cell.gender === "female" ? "نساء" : "رجال"} ·{" "}
                {QUIZ_GOALS.find(
                  (g) =>
                    g.gender === template.pending_cell!.gender &&
                    g.goalId === template.pending_cell!.goal_id,
                )?.label ?? template.pending_cell.goal_id}{" "}
                · {ENV_LABEL_AR[template.pending_cell.environment]} · من يختار{" "}
                {DAYS_IN_SENTENCE_AR(template.pending_cell.days)}.
              </p>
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
                      onPreview={() => setPreviewAt(index)}
                    />
                  ))}
                </ul>
                {session ? (
                  <div className="cc-tpl-sheet__session-actions">
                    <button
                      type="button"
                      className="cc-btn cc-btn--ghost cc-tpl-sheet__edit"
                      onClick={() => setPreviewAt(0)}
                    >
                      <Eye aria-hidden /> معاينة الحصة كما يراها العميل
                    </button>
                    <button
                      type="button"
                      className="cc-btn cc-btn--primary cc-tpl-sheet__edit"
                      onClick={() => setEditing(true)}
                    >
                      <Pencil aria-hidden /> تعديل الحصة
                    </button>
                  </div>
                ) : null}
              </>
            )}
          </section>
        </div>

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
            preferredMediaVariant={template.female_media ? "FEMALE" : "STANDARD"}
            initialPhase="active"
            onClose={() => setPreviewAt(null)}
          />
        ) : null}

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
  if (String(ex.video_status ?? "").toLowerCase() === "ready")
    out.push({ variant: "standard", storage: `exercises/${id}/exercise.mp4` });
  const bs = bundledVariantVideoUrl(id, "STANDARD");
  if (bs) out.push({ variant: "standard", url: bs });
  // The bundled female clip is temporary (made from photos): last, after any real video.
  const bf = bundledVariantVideoUrl(id, "FEMALE");
  if (bf) out.push({ variant: "female", url: bf });
  return out;
}

function ExerciseCard({
  ex,
  index,
  preferFemale,
  onPlay,
  onUpload,
  onPreview,
}: {
  ex: ReviewExercise;
  index: number;
  preferFemale: boolean;
  onPlay: () => void;
  onUpload: () => void;
  onPreview: () => void;
}) {
  const m = exerciseMediaState(ex);
  const thumb = exerciseThumb(ex, preferFemale);
  // A video uploaded from the admin replaces the bundled still: show its first frame.
  const uploadedPath = uploadedExerciseVideoPath(ex, preferFemale);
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
        {uploadedPath ? (
          <UploadedVideoFrame
            path={uploadedPath}
            fallback={thumb && !broken ? thumb : null}
            version={ex.female_video ?? ex.video_status ?? ""}
          />
        ) : thumb && !broken ? (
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
      <span className="cc-ex-card__tools">
        <button
          type="button"
          className="cc-tpl-sheet__upload is-preview"
          onClick={onPreview}
          aria-label={`معاينة ${ex.name_ar} كما يراه العميل`}
          title="معاينة كما يراه العميل"
        >
          <Eye aria-hidden />
        </button>
        <button
          type="button"
          className="cc-tpl-sheet__upload"
          onClick={onUpload}
          aria-label={`رفع فيديو ${ex.name_ar}`}
          title="رفع فيديو"
        >
          <Video aria-hidden />
        </button>
      </span>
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
