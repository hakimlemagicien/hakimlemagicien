import { AnimatePresence, motion } from "framer-motion";
import { Check, ChevronRight, Plus, Search, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { ExerciseChoice } from "@/lib/admin/admin-templates-review";
import { supabase } from "@/integrations/supabase/client";
import { EXERCISE_MEDIA_BUCKET } from "@/lib/platform/exercise-media";
import { normalizeArabic, sortMusclesForLibrary } from "@/lib/admin/exercise-library-index";

/**
 * Video-first exercise picker (owner request 2026-12-04): the coach recognises an exercise by its movement,
 * not its name. Full-screen grid of large tiles that play their video silently while on screen, type and
 * muscle filters that work together (e.g. «إحماء» + «أكتاف»), a large preview on tap and multi-select.
 */

const TYPE_FILTERS: Array<[string, string]> = [
  ["", "الكل"],
  ["warmup", "إحماء"],
  ["strength", "رئيسي"],
  ["cardio", "كارديو"],
  ["mobility", "مرونة"],
];
const TYPE_AR: Record<string, string> = {
  warmup: "إحماء",
  strength: "رئيسي",
  cardio: "كارديو",
  mobility: "مرونة",
};
const NON_MUSCLE_CODES = new Set(["warm_up", "cardio", "mobility"]);
const SIGN_TTL = 60 * 60;

function homeSafe(places: string[] | null | undefined): boolean {
  if (!places || places.length === 0) return true;
  return places.includes("HOME") || places.includes("NO_EQUIPMENT");
}

function matchesType(c: ExerciseChoice, type: string): boolean {
  return !type || (c.type ?? "strength") === type || (c.also_types ?? []).includes(type);
}

function matchesMuscle(c: ExerciseChoice, muscle: string): boolean {
  return !muscle || c.muscle_code === muscle || (c.also_muscles ?? []).includes(muscle);
}

/** Storage path of the video to show: a women's template prefers the uploaded female video. */
function videoPath(c: ExerciseChoice, preferFemale: boolean): string | null {
  const id = c.external_id.toUpperCase();
  if (preferFemale && String(c.female_video ?? "").toUpperCase() === "READY")
    return `exercises/${id}/female/exercise.mp4`;
  if (String(c.video_status ?? "").toLowerCase() === "ready") return `exercises/${id}/exercise.mp4`;
  return null;
}

/** Signs thumbnail + video paths for the visible list in two batched calls; keeps earlier results. */
function useSignedUrls(paths: string[]): Record<string, string> {
  const [urls, setUrls] = useState<Record<string, string>>({});
  const key = paths.join("|");
  useEffect(() => {
    const missing = paths.filter((p) => !urls[p]);
    if (missing.length === 0) return;
    let cancelled = false;
    void (async () => {
      const out: Record<string, string> = {};
      for (let i = 0; i < missing.length; i += 100) {
        const chunk = missing.slice(i, i + 100);
        const { data } = await supabase.storage
          .from(EXERCISE_MEDIA_BUCKET)
          .createSignedUrls(chunk, SIGN_TTL);
        for (const row of data ?? []) if (row.path && row.signedUrl) out[row.path] = row.signedUrl;
      }
      if (!cancelled) setUrls((prev) => ({ ...prev, ...out }));
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return urls;
}

/**
 * Phones (2026-12-06): many looping videos at once used up the phone's memory — scrolling lagged and iOS
 * reloaded the page (black screen). Only the MAX_PLAYING tiles nearest the top of the screen play; the rest
 * show their thumbnail, and a video that leaves the screen releases its buffer.
 */
const MAX_PLAYING = 2;
const visibleTiles = new Map<HTMLElement, (on: boolean) => void>();
let rankQueued = false;
function rankTiles() {
  if (rankQueued) return;
  rankQueued = true;
  requestAnimationFrame(() => {
    rankQueued = false;
    const ordered = [...visibleTiles.entries()]
      .map(([el, set]) => ({ set, r: el.getBoundingClientRect() }))
      .sort((a, b) => a.r.top - b.r.top || b.r.left - a.r.left);
    ordered.forEach((t, i) => t.set(i < MAX_PLAYING));
  });
}

/** Stops a video and frees its decoded frames (iOS keeps them until the source is cleared). */
function releaseVideo(v: HTMLVideoElement | null) {
  if (!v) return;
  try {
    v.pause();
    v.removeAttribute("src");
    v.load();
  } catch {
    /* already gone */
  }
}

/** Tile: thumbnail first; the muted looping video plays only for the first visible tiles. */
function VideoTile({
  thumb,
  video,
  label,
  paused,
}: {
  thumb: string | undefined;
  video: string | undefined;
  label: string;
  /** While the big preview is open, the grid stays still. */
  paused?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) visibleTiles.set(el, setPlaying);
        else {
          visibleTiles.delete(el);
          setPlaying(false);
        }
        rankTiles();
      },
      { threshold: 0.6 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      visibleTiles.delete(el);
      rankTiles();
    };
  }, []);
  useEffect(() => {
    const v = videoRef.current;
    return () => releaseVideo(v);
  }, [playing, video, paused]);
  return (
    <div ref={ref} className="cc-vpick__media" aria-label={label}>
      {thumb ? <img src={thumb} alt="" loading="lazy" decoding="async" /> : null}
      {playing && !paused && video ? (
        <video
          ref={videoRef}
          src={video}
          poster={thumb}
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          aria-hidden
        />
      ) : null}
    </div>
  );
}

export function ExerciseVideoPicker({
  mode,
  currentName,
  currentExternalId,
  initialType,
  initialMuscle,
  environment,
  preferFemale,
  choices,
  inSession,
  onClose,
  onPick,
  onPickMany,
  onCreateNew,
}: {
  mode: "swap" | "add";
  currentName?: string | null;
  currentExternalId?: string | null;
  /** Opens on these filters (e.g. a session hint «لا يوجد إحماء» → إحماء). */
  initialType?: string;
  initialMuscle?: string;
  environment: string;
  preferFemale: boolean;
  choices: ExerciseChoice[] | null;
  inSession: Set<string>;
  onClose: () => void;
  /** `asType`: the type filter in use, so an exercise picked under «إحماء» is added as a warm-up. */
  onPick: (c: ExerciseChoice, asType?: string) => void;
  onPickMany: (list: ExerciseChoice[], asType?: string) => void;
  onCreateNew: () => void;
}) {
  const current = currentExternalId
    ? (choices ?? []).find((c) => c.external_id === currentExternalId)
    : undefined;
  // Swapping opens on the same type and muscle, so alternatives show straight away.
  const [type, setType] = useState(
    initialType ?? (mode === "swap" && current ? (current.type ?? "strength") : ""),
  );
  const [muscle, setMuscle] = useState(
    initialMuscle ??
      (mode === "swap" && current?.muscle_code && !NON_MUSCLE_CODES.has(current.muscle_code)
        ? current.muscle_code
        : ""),
  );
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [preview, setPreview] = useState<ExerciseChoice | null>(null);
  // Tiles are added 24 at a time as the coach scrolls (a full library at once made phones lag).
  const [shown, setShown] = useState(24);
  const moreRef = useRef<HTMLLIElement>(null);

  const pool = useMemo(
    () =>
      (choices ?? []).filter((c) => {
        if (c.external_id === currentExternalId) return false;
        if (inSession.has(c.external_id)) return false;
        if (environment === "HOME" && !homeSafe(c.places)) return false;
        return Boolean(videoPath(c, preferFemale));
      }),
    [choices, currentExternalId, inSession, environment, preferFemale],
  );

  // Muscle chips for the chosen type, with counts — the filter works with every type (warm-up + shoulders…).
  const muscleChips = useMemo(() => {
    const names = new Map<string, string>();
    for (const c of choices ?? [])
      if (c.muscle_code && c.muscle_name_ar) names.set(c.muscle_code, c.muscle_name_ar);
    const counts = new Map<string, number>();
    for (const c of pool) {
      if (!matchesType(c, type)) continue;
      for (const code of new Set([c.muscle_code ?? "", ...(c.also_muscles ?? [])])) {
        if (code && !NON_MUSCLE_CODES.has(code)) counts.set(code, (counts.get(code) ?? 0) + 1);
      }
    }
    return sortMusclesForLibrary([...counts.keys()]).map((code) => ({
      code,
      name: names.get(code) ?? code,
      count: counts.get(code) ?? 0,
    }));
  }, [choices, pool, type]);

  useEffect(() => {
    if (muscle && !muscleChips.some((m) => m.code === muscle)) setMuscle("");
  }, [muscle, muscleChips]);

  const list = useMemo(() => {
    const q = normalizeArabic(query.trim());
    return pool
      .filter((c) => matchesType(c, type) && matchesMuscle(c, muscle))
      .filter((c) => {
        if (!q) return true;
        const hay = normalizeArabic(`${c.name_ar} ${c.external_id} ${c.muscle_name_ar ?? ""}`);
        return q.split(/\s+/).every((w) => hay.includes(w));
      })
      .sort(
        (a, b) =>
          Number(Boolean(b.beginner)) - Number(Boolean(a.beginner)) ||
          a.name_ar.localeCompare(b.name_ar, "ar"),
      );
  }, [pool, type, muscle, query]);

  useEffect(() => setShown(24), [type, muscle, query]);
  useEffect(() => {
    const el = moreRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => e?.isIntersecting && setShown((n) => n + 24), {
      rootMargin: "600px 0px",
    });
    io.observe(el);
    return () => io.disconnect();
  }, [shown, list.length]);

  const paths = useMemo(() => {
    const out: string[] = [];
    for (const c of list.slice(0, shown + 24)) {
      out.push(`exercises/${c.external_id.toUpperCase()}/thumbnail.webp`);
      const v = videoPath(c, preferFemale);
      if (v) out.push(v);
    }
    if (preview) {
      const v = videoPath(preview, preferFemale);
      if (v) out.push(v);
    }
    return out;
  }, [list, shown, preview, preferFemale]);
  const urls = useSignedUrls(paths);

  const byId = useMemo(() => new Map((choices ?? []).map((c) => [c.id, c])), [choices]);
  const toggle = (c: ExerciseChoice) =>
    setSelected((s) => (s.includes(c.id) ? s.filter((x) => x !== c.id) : [...s, c.id]));
  const thumbOf = (c: ExerciseChoice) =>
    urls[`exercises/${c.external_id.toUpperCase()}/thumbnail.webp`];
  const videoOf = (c: ExerciseChoice) => {
    const v = videoPath(c, preferFemale);
    return v ? urls[v] : undefined;
  };
  const describe = (c: ExerciseChoice) =>
    [
      TYPE_AR[c.type ?? "strength"],
      c.type && c.type !== "strength" ? null : c.muscle_name_ar,
      (c.places ?? []).includes("GYM") && homeSafe(c.places)
        ? "منزل وصالة"
        : homeSafe(c.places)
          ? "منزل"
          : "صالة",
    ]
      .filter(Boolean)
      .join(" · ");

  // Rendered at body level (like LibrarySheet): the template sheet is transformed and the admin shell isolates
  // its stacking, so either would keep the picker under the sheet. The wrapper keeps the `.cc-shell` styles.
  if (typeof document === "undefined") return null;
  return createPortal(
    <div className="cc-shell cc-xl-portal">
      <motion.div
        className="cc-vpick"
        role="dialog"
        aria-label={mode === "swap" ? "استبدال تمرين" : "إضافة تمرين"}
        initial={{ y: "100%" }}
        animate={{ y: 0 }}
        exit={{ y: "100%" }}
        transition={{ type: "spring", stiffness: 320, damping: 34 }}
      >
        <header className="cc-vpick__head">
          <button type="button" className="cc-vpick__icon" aria-label="إغلاق" onClick={onClose}>
            <X aria-hidden />
          </button>
          <strong>
            {mode === "swap" && currentName ? (
              <>
                استبدال: <bdi>{currentName}</bdi>
              </>
            ) : (
              "إضافة تمرين"
            )}
          </strong>
          <button
            type="button"
            className="cc-vpick__icon"
            aria-label="بحث بالاسم"
            aria-pressed={searchOpen}
            onClick={() => setSearchOpen((v) => !v)}
          >
            <Search aria-hidden />
          </button>
        </header>

        {searchOpen ? (
          <label className="cc-vpick__search">
            <Search aria-hidden />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ابحث بالاسم…"
            />
          </label>
        ) : null}

        <div className="cc-vpick__chips" role="group" aria-label="نوع التمرين">
          {TYPE_FILTERS.map(([key, label]) => (
            <button
              key={key || "all"}
              type="button"
              data-type={key || "all"}
              className={type === key ? "is-on" : undefined}
              onClick={() => setType(key)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="cc-vpick__chips" role="group" aria-label="العضلة">
          <button
            type="button"
            className={muscle === "" ? "is-on" : undefined}
            onClick={() => setMuscle("")}
          >
            كل العضلات
          </button>
          {muscleChips.map((m) => (
            <button
              key={m.code}
              type="button"
              className={muscle === m.code ? "is-on" : undefined}
              onClick={(e) => {
                setMuscle(muscle === m.code ? "" : m.code);
                e.currentTarget.scrollIntoView({
                  block: "nearest",
                  inline: "center",
                  behavior: "smooth",
                });
              }}
            >
              {m.name} <small>{m.count}</small>
            </button>
          ))}
        </div>

        <div className="cc-vpick__scroll">
          {choices === null ? (
            <p className="cc-vpick__empty">جارٍ تحميل التمارين…</p>
          ) : list.length === 0 ? (
            <p className="cc-vpick__empty">
              لا توجد تمارين لهذا الاختيار. جرّب نوعاً أو عضلة أخرى.
            </p>
          ) : (
            <ul className="cc-vpick__grid">
              {list.slice(0, shown).map((c) => {
                const on = selected.includes(c.id);
                return (
                  <li key={c.id} data-selected={on}>
                    <button
                      type="button"
                      className="cc-vpick__tile"
                      onClick={() => setPreview(c)}
                      aria-label={`معاينة ${c.name_ar}`}
                    >
                      <VideoTile thumb={thumbOf(c)} video={videoOf(c)} label={c.name_ar} paused={Boolean(preview)} />
                      <span className="cc-vpick__name">
                        <bdi>{c.name_ar}</bdi>
                      </span>
                    </button>
                    {mode === "add" ? (
                      <button
                        type="button"
                        className="cc-vpick__check"
                        aria-label={on ? `إلغاء اختيار ${c.name_ar}` : `اختيار ${c.name_ar}`}
                        aria-pressed={on}
                        onClick={() => toggle(c)}
                      >
                        {on ? <Check aria-hidden /> : <Plus aria-hidden />}
                      </button>
                    ) : null}
                  </li>
                );
              })}
              {shown < list.length ? <li ref={moreRef} className="cc-vpick__more" aria-hidden /> : null}
            </ul>
          )}
          <button type="button" className="cc-vpick__new" onClick={onCreateNew}>
            <Plus aria-hidden />
            <span>
              <b>تمرين غير موجود؟</b>
              <small>أضفه للمكتبة وارفع فيديوه.</small>
            </span>
          </button>
        </div>

        {mode === "add" && selected.length > 0 ? (
          <div className="cc-vpick__foot">
            <button type="button" className="cc-vpick__clear" onClick={() => setSelected([])}>
              إلغاء الاختيار
            </button>
            <button
              type="button"
              className="cc-vpick__add"
              onClick={() =>
                onPickMany(
                  selected.map((id) => byId.get(id)).filter((c): c is ExerciseChoice => Boolean(c)),
                  type || undefined,
                )
              }
            >
              أضف {selected.length === 1 ? "تمريناً واحداً" : `${selected.length} تمارين`} للحصة
            </button>
          </div>
        ) : null}

        <AnimatePresence>
          {preview ? (
            <motion.div
              className="cc-vpick__preview"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setPreview(null)}
            >
              <motion.div
                className="cc-vpick__card"
                initial={{ scale: 0.94, y: 12 }}
                animate={{ scale: 1, y: 0 }}
                exit={{ scale: 0.96, y: 8 }}
                transition={{ type: "spring", stiffness: 380, damping: 30 }}
                onClick={(e) => e.stopPropagation()}
              >
                <div className="cc-vpick__big">
                  {videoOf(preview) ? (
                    <video
                      key={videoOf(preview)}
                      src={videoOf(preview)}
                      poster={thumbOf(preview)}
                      autoPlay
                      muted
                      loop
                      playsInline
                      controls
                    />
                  ) : thumbOf(preview) ? (
                    <img src={thumbOf(preview)} alt="" />
                  ) : null}
                </div>
                <strong>
                  <bdi>{preview.name_ar}</bdi>
                </strong>
                <small>{describe(preview)}</small>
                <div className="cc-vpick__card-actions">
                  <button
                    type="button"
                    className="cc-vpick__add"
                    onClick={() => {
                      const c = preview;
                      setPreview(null);
                      if (mode === "swap") onPick(c);
                      else if (selected.length > 0) {
                        if (!selected.includes(c.id)) setSelected((s) => [...s, c.id]);
                      } else onPick(c, type || undefined);
                    }}
                  >
                    {mode === "swap"
                      ? "استبدال بهذا"
                      : selected.length > 0
                        ? selected.includes(preview.id)
                          ? "مختار ✓"
                          : "أضفه للاختيار"
                        : "إضافة للحصة"}
                  </button>
                  <button type="button" className="cc-vpick__back" onClick={() => setPreview(null)}>
                    <ChevronRight aria-hidden />
                    رجوع
                  </button>
                </div>
              </motion.div>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </motion.div>
    </div>,
    document.body,
  );
}
