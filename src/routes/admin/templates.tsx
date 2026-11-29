import { createFileRoute, Link } from "@tanstack/react-router";
import { AnimatePresence, motion } from "framer-motion";
import {
  ChevronLeft,
  Dumbbell,
  Home,
  ImageIcon,
  RefreshCw,
  Search,
  Sparkles,
  Users,
  Video,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AdminErrorState } from "@/components/admin/AdminPage";
import { ExerciseVideoUploader } from "@/components/admin/ExerciseVideoUploader";
import {
  buildAudienceMap,
  exerciseMediaState,
  fetchTemplatesReview,
  summarizeAudience,
  templateVideoCoverage,
  type ReviewExercise,
  type ReviewTemplate,
} from "@/lib/admin/admin-templates-review";
import { templateCoverSrc } from "@/lib/admin/template-cover";

/**
 * «مراجعة القوالب» — Focus page to review every training template: who receives it (same matching
 * rules as the app), what each session contains, which exercises still need a real video, and a
 * one-tap video upload per exercise. Editing structure stays in «قوالب التدريب».
 */
export const Route = createFileRoute("/admin/templates")({
  ssr: false,
  head: () => ({ meta: [{ title: "مراجعة القوالب | مركز التشغيل" }] }),
  component: TemplatesReviewPage,
});

type Filter = "all" | "auto" | "manual" | "video";

const ROLE_AR: Record<string, string> = {
  GENERAL_WARM_UP: "إحماء",
  TARGETED_DYNAMIC_WARM_UP: "إحماء",
  EXERCISE_SPECIFIC_RAMP_UP: "تمهيد",
  MAIN_RESISTANCE: "رئيسي",
  POST_WORKOUT_CARDIO: "كارديو",
};

function TemplatesReviewPage() {
  const [templates, setTemplates] = useState<ReviewTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setTemplates(await fetchTemplatesReview());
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

  const audience = useMemo(() => buildAudienceMap(templates), [templates]);
  const rows = useMemo(() => {
    const q = query.trim();
    return templates
      .map((t) => ({ t, reach: audience.get(t.id) ?? [], cov: templateVideoCoverage(t) }))
      .filter(({ t, reach, cov }) => {
        if (q && !t.name_ar.includes(q)) return false;
        if (filter === "auto") return reach.length > 0;
        if (filter === "manual") return reach.length === 0;
        if (filter === "video") return cov.pct < 50;
        return true;
      })
      .sort((a, b) => b.reach.length - a.reach.length || a.t.name_ar.localeCompare(b.t.name_ar));
  }, [templates, audience, filter, query]);

  const counts = useMemo(
    () => ({
      all: templates.length,
      auto: templates.filter((t) => (audience.get(t.id) ?? []).length > 0).length,
      manual: templates.filter((t) => (audience.get(t.id) ?? []).length === 0).length,
      video: templates.filter((t) => templateVideoCoverage(t).pct < 50).length,
    }),
    [templates, audience],
  );
  const open = templates.find((t) => t.id === openId) ?? null;

  return (
    <div dir="rtl" className="cc-focus-clients" style={{ gridColumn: "1 / -1" }}>
      <header className="cc-focus-clients__head">
        <div className="min-w-0 flex-1">
          <h1>مراجعة القوالب</h1>
          <p>
            {loading ? "نحمّل القوالب…" : `${templates.length} قالباً · لمن يظهر كل قالب وما ينقصه`}
          </p>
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

      <label className="cc-focus-inbox__search">
        <span className="cc-vh">بحث القوالب</span>
        <Search aria-hidden />
        <input
          id="templates-review-search"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="ابحث: تكبير المؤخرة، منزل، مبتدئ…"
        />
      </label>

      <div className="cc-focus-clients__tabs" role="tablist" aria-label="تصفية القوالب">
        {(
          [
            ["all", "الكل", counts.all, "#2A1E14"],
            ["auto", "تلقائي", counts.auto, "#16A34A"],
            ["manual", "يدوي فقط", counts.manual, "#A8A29E"],
            ["video", "فيديو ناقص", counts.video, "#E11D48"],
          ] as const
        ).map(([id, label, n, dot]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={filter === id}
            className={filter === id ? "is-active" : undefined}
            onClick={() => setFilter(id)}
          >
            <b>{loading ? "–" : n}</b>
            <span>
              <i style={{ background: dot }} aria-hidden />
              {label}
            </span>
          </button>
        ))}
      </div>

      {error ? <AdminErrorState message={error} onRetry={() => void load()} /> : null}

      {loading ? (
        <div className="cc-focus-clients__list" aria-busy="true">
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="cc-focus-clients__skeleton">
              <span />
              <div>
                <span />
                <span />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <ul className="cc-tpl-review__list">
          {rows.map(({ t, reach, cov }, index) => {
            const lines = summarizeAudience(reach);
            const cover = templateCoverSrc(t.strategy);
            return (
              <motion.li
                key={t.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22, delay: Math.min(index, 10) * 0.025 }}
              >
                <button
                  type="button"
                  className="cc-tpl-review__card"
                  onClick={() => setOpenId(t.id)}
                >
                  <span className="cc-tpl-review__cover">
                    {cover ? (
                      <img src={cover} alt="" loading="lazy" decoding="async" />
                    ) : (
                      <Dumbbell aria-hidden />
                    )}
                    <span className="cc-tpl-review__env">
                      {t.environment === "HOME" ? <Home aria-hidden /> : <Dumbbell aria-hidden />}
                    </span>
                  </span>
                  <span className="cc-tpl-review__body">
                    <strong>{t.name_ar}</strong>
                    {lines.length ? (
                      <span className="cc-tpl-review__who">
                        <Users aria-hidden />
                        {lines
                          .slice(0, 2)
                          .map((l) => `${l.gender} · ${l.goal}`)
                          .join("، ")}
                        {lines.length > 2 ? ` +${lines.length - 2}` : ""}
                      </span>
                    ) : (
                      <span className="cc-tpl-review__who is-manual">
                        يدوي فقط — لا يصله الاختبار تلقائياً
                      </span>
                    )}
                    <span className="cc-tpl-review__meter">
                      <span className="cc-tpl-review__bar">
                        <i style={{ width: `${cov.pct}%` }} />
                      </span>
                      <small>
                        <Video aria-hidden /> {cov.pct}% فيديو
                        {t.active_clients ? ` · ${t.active_clients} عميل نشط` : ""}
                      </small>
                    </span>
                  </span>
                  <ChevronLeft className="cc-client-card__chev" aria-hidden />
                </button>
              </motion.li>
            );
          })}
        </ul>
      )}

      <AnimatePresence>
        {open ? (
          <TemplateSheet
            key={open.id}
            template={open}
            lines={summarizeAudience(audience.get(open.id) ?? [])}
            onClose={() => setOpenId(null)}
            onUploaded={() => void load()}
          />
        ) : null}
      </AnimatePresence>
    </div>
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
  const session = workoutDays.find((s) => s.day === day) ?? workoutDays[0];
  const cover = templateCoverSrc(template.strategy);
  const cov = templateVideoCoverage(template);

  return (
    <>
      <motion.div
        className="fixed inset-0 bg-black/40"
        style={{ zIndex: 80 }}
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
              <Users aria-hidden /> لمن يظهر هذا القالب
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
                  onClick={() => setDay(s.day)}
                >
                  الحصة {i + 1}
                  <small>{s.title}</small>
                </button>
              ))}
            </div>
            <ul className="cc-tpl-sheet__exercises">
              {(session?.exercises ?? []).map((ex) => {
                const m = exerciseMediaState(ex);
                return (
                  <li key={`${ex.id}-${ex.role}`}>
                    <span className="cc-tpl-sheet__ex-main">
                      <b>
                        <bdi>{ex.name_ar}</bdi>
                      </b>
                      <small>
                        {ROLE_AR[ex.role ?? ""] ?? "تمرين"} · {ex.sets ?? 1}×
                        {(ex.reps ?? "—").replace(/\s*sec\b/i, " ث")} ·{" "}
                        <code>{ex.external_id}</code>
                      </small>
                    </span>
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
                    </span>
                    <button
                      type="button"
                      className="cc-tpl-sheet__upload"
                      onClick={() => setUploadFor(ex)}
                      aria-label={`رفع فيديو ${ex.name_ar}`}
                    >
                      <Video aria-hidden />
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>

          <Link to="/admin/programs" className="cc-btn cc-btn--ghost cc-tpl-sheet__edit">
            <Sparkles aria-hidden /> تعديل هيكل القالب في «قوالب التدريب»
          </Link>
        </div>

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
