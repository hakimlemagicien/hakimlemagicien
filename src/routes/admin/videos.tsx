import { createFileRoute } from "@tanstack/react-router";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Clapperboard, Dumbbell, RefreshCw, Video, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AdminErrorState } from "@/components/admin/AdminPage";
import { ExerciseVideoUploader } from "@/components/admin/ExerciseVideoUploader";
import {
  VIDEO_TASK_LABEL,
  VIDEO_TIER_LABEL,
  fetchVideoQueue,
  setVideoTask,
  type VideoQueueItem,
  type VideoTaskStatus,
  type VideoTier,
  type VideoVariant,
} from "@/lib/admin/admin-video-queue";

/**
 * «الفيديوهات المطلوبة» — filming queue for real exercise videos, ranked by how many published
 * training templates use each exercise. Focus design (same family as the clients page).
 */
export const Route = createFileRoute("/admin/videos")({
  ssr: false,
  head: () => ({ meta: [{ title: "الفيديوهات المطلوبة | مركز التشغيل" }] }),
  component: AdminVideoQueuePage,
});

type Filter = VideoTier | "ready";

const TASK_ORDER: VideoTaskStatus[] = ["needed", "filming", "filmed", "uploaded"];

function AdminVideoQueuePage() {
  const [items, setItems] = useState<VideoQueueItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("p1");
  const [open, setOpen] = useState<VideoQueueItem | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setItems(await fetchVideoQueue());
    } catch (err) {
      console.error(err);
      setError("تعذر تحميل قائمة الفيديوهات. أعد المحاولة.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const todo = useMemo(() => items.filter((item) => !item.ready), [items]);
  const counts = useMemo(
    () => ({
      p1: todo.filter((item) => item.tier === "p1").length,
      p2: todo.filter((item) => item.tier === "p2").length,
      p3: todo.filter((item) => item.tier === "p3").length,
      ready: items.length - todo.length,
    }),
    [items, todo],
  );
  const pct = items.length ? Math.round((counts.ready / items.length) * 100) : 0;
  const rows =
    filter === "ready"
      ? items.filter((item) => item.ready)
      : todo.filter((item) => item.tier === filter);

  const updateTask = async (
    item: VideoQueueItem,
    variant: VideoVariant,
    status: VideoTaskStatus,
  ) => {
    await setVideoTask({ exerciseId: item.id, variant, status });
    setItems((prev) =>
      prev.map((row) =>
        row.id === item.id
          ? { ...row, [variant === "standard" ? "standardTask" : "femaleTask"]: status }
          : row,
      ),
    );
    setOpen((current) =>
      current && current.id === item.id
        ? { ...current, [variant === "standard" ? "standardTask" : "femaleTask"]: status }
        : current,
    );
  };

  return (
    <div dir="rtl" className="cc-focus-clients" style={{ gridColumn: "1 / -1" }}>
      <header className="cc-focus-clients__head">
        <div className="min-w-0 flex-1">
          <h1>الفيديوهات المطلوبة</h1>
          <p>
            {loading
              ? "نحسب الأولويات…"
              : `${todo.length.toLocaleString("ar-AE")} تمريناً في البرامج بلا فيديو حقيقي`}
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

      <section className="cc-video-progress" aria-label="تقدم الفيديوهات">
        <div className="cc-video-progress__row">
          <strong>{pct}%</strong>
          <span>
            من تمارين البرامج لها فيديو حقيقي ({counts.ready.toLocaleString("ar-AE")} من{" "}
            {items.length.toLocaleString("ar-AE")})
          </span>
        </div>
        <div className="cc-video-progress__bar">
          <motion.span
            initial={false}
            animate={{ width: `${pct}%` }}
            transition={{ type: "spring", stiffness: 120, damping: 20 }}
          />
        </div>
        <p>صوّر من الأعلى: كل فيديو في «أولوية قصوى» يحسّن 20 برنامجاً أو أكثر دفعة واحدة.</p>
      </section>

      <div className="cc-focus-clients__tabs" role="tablist" aria-label="الأولوية">
        {(
          [
            ["p1", VIDEO_TIER_LABEL.p1, counts.p1, "#E11D48"],
            ["p2", VIDEO_TIER_LABEL.p2, counts.p2, "#F26B1D"],
            ["p3", VIDEO_TIER_LABEL.p3, counts.p3, "#A8A29E"],
            ["ready", "جاهز", counts.ready, "#16A34A"],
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
            <b>{loading ? "–" : n.toLocaleString("ar-AE")}</b>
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
          {Array.from({ length: 6 }, (_, index) => (
            <div key={index} className="cc-focus-clients__skeleton">
              <span />
              <div>
                <span />
                <span />
              </div>
            </div>
          ))}
        </div>
      ) : rows.length === 0 ? (
        <div className="cc-focus-clients__empty">
          <Clapperboard aria-hidden />
          <strong>{filter === "ready" ? "لا فيديوهات جاهزة بعد" : "لا شيء هنا 🎉"}</strong>
          <p>
            {filter === "ready"
              ? "ستظهر هنا التمارين التي لها فيديو حقيقي."
              : "كل تمارين هذه الأولوية لها فيديو."}
          </p>
        </div>
      ) : (
        <ul className="cc-focus-inbox__list">
          {rows.map((item, index) => (
            <motion.li
              key={item.id}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22, delay: Math.min(index, 12) * 0.02 }}
            >
              <button type="button" className="cc-video-row" onClick={() => setOpen(item)}>
                <span className="cc-video-row__rank">
                  {filter === "ready" ? <Check aria-hidden /> : index + 1}
                </span>
                <span className="cc-video-row__thumb">
                  {item.thumb ? (
                    <img src={item.thumb} alt="" loading="lazy" decoding="async" />
                  ) : (
                    <Dumbbell aria-hidden />
                  )}
                </span>
                <span className="cc-video-row__body">
                  <strong>
                    <bdi>{item.name_ar}</bdi>
                  </strong>
                  <small>
                    <code>{item.external_id}</code> · في {item.templates} قالب
                  </small>
                </span>
                <span
                  className="cc-video-row__status"
                  data-status={item.ready ? "ready" : item.standardTask}
                >
                  {item.ready ? "جاهز" : VIDEO_TASK_LABEL[item.standardTask]}
                </span>
              </button>
            </motion.li>
          ))}
        </ul>
      )}

      <AnimatePresence>
        {open ? (
          <>
            <motion.div
              className="fixed inset-0 bg-black/40"
              style={{ zIndex: 80 }}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setOpen(null)}
            />
            <motion.div
              dir="rtl"
              role="dialog"
              aria-modal="true"
              aria-label={open.name_ar}
              className="cc-focus-clients__sheet"
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ type: "spring", stiffness: 320, damping: 32 }}
            >
              <div className="cc-focus-clients__sheet-head">
                <strong>
                  <bdi>{open.name_ar}</bdi>
                </strong>
                <button type="button" aria-label="إغلاق" onClick={() => setOpen(null)}>
                  <X aria-hidden />
                </button>
              </div>
              <p className="cc-video-sheet__meta">
                <code>{open.external_id}</code> · يستخدمه {open.templates} قالب ({open.slots} موضع)
              </p>
              <div className="cc-video-sheet__have">
                <span data-ok={open.hasVideo}>
                  <Video aria-hidden /> فيديو رجالي {open.hasVideo ? "موجود" : "غير موجود"}
                </span>
                <span data-ok={open.hasFemaleVideo}>
                  <Video aria-hidden /> فيديو نسائي {open.hasFemaleVideo ? "موجود" : "غير موجود"}
                </span>
                <span data-ok={open.hasStills}>
                  صور المراحل {open.hasStills ? "موجودة" : "غير موجودة"}
                </span>
              </div>
              {(["standard", "female"] as const).map((variant) => {
                const current = variant === "standard" ? open.standardTask : open.femaleTask;
                return (
                  <div key={variant} className="cc-video-sheet__task">
                    <span>
                      {variant === "standard" ? "نسخة رجالية" : "نسخة نسائية"}
                      {variant === "female" && open.needsFemale ? " · مهمة لبرامج الألوية" : ""}
                    </span>
                    <div className="cc-video-sheet__steps">
                      {TASK_ORDER.map((status) => (
                        <button
                          key={status}
                          type="button"
                          className={current === status ? "is-active" : undefined}
                          onClick={() => void updateTask(open, variant, status)}
                        >
                          {VIDEO_TASK_LABEL[status]}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
              <ExerciseVideoUploader
                exerciseId={open.id}
                externalId={open.external_id}
                hasStandard={open.hasVideo}
                hasFemale={open.hasFemaleVideo}
                onUploaded={(variant) => {
                  void updateTask(open, variant, "uploaded");
                  void load();
                }}
              />
            </motion.div>
          </>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
