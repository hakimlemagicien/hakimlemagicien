import { exerciseVideoPosterPath } from "@/lib/platform/exercise-media";
import { AnimatePresence } from "framer-motion";
import {
  ChevronLeft,
  Home,
  ImageOff,
  LayoutGrid,
  List,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  VideoOff,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AdminErrorState } from "@/components/admin/AdminPage";
import { useCanAdmin } from "@/components/admin/StaffPermissionsContext";
import { fetchExerciseFilterOptions } from "@/lib/admin/admin-exercises-api";
import { fetchExerciseThumbnailUrls } from "@/lib/admin/admin-exercise-media";
import { translateLibraryError } from "@/lib/admin/admin-libraries";
import {
  DIFFICULTY_LABEL_AR,
  EMPTY_LIBRARY_FILTERS,
  TYPE_LABEL_AR,
  activeFilterCount,
  equipmentLabelAr,
  fetchExerciseLibraryIndex,
  filterLibrary,
  groupLibrarySections,
  isHomeExercise,
  missingVideoInPrograms,
  programsFor,
  hasRealVideoFor,
  sortMusclesForLibrary,
  videoStateFor,
  maleVideoState,
  type LibraryExercise,
  type LibraryFilters,
  type LibraryGender,
  type VideoState,
} from "@/lib/admin/exercise-library-index";
import { resolvePreferredExerciseStillThumb } from "@/lib/platform/exercise-media-variants/still-thumb";
import { bundledVariantVideoUrl } from "@/lib/platform/exercise-real-motion-video";
import { ExerciseAddWizard } from "./exercise-library/ExerciseAddWizard";
import { ExerciseDetailSheet } from "./exercise-library/ExerciseDetailSheet";
import { FilterSheet } from "./exercise-library/FilterSheet";

/**
 * Exercise library — phone-first redesign (owner request 2026-12-01, design B + photo grid):
 * search, gender toggle, quick chips (home / gym / no video), a filter sheet (muscle, difficulty, equipment,
 * type, status), sections by muscle, photo grid or compact list, men/women video badges, an exercise page
 * with both videos on top and folded settings, and a 4-step guided "add exercise" that derives the
 * technical fields so the program engine always recognises a new exercise.
 */

const PAGE = 48;
const PREFS_KEY = "cc-exercise-library-prefs";

function readPrefs(): { view: "grid" | "list"; gender: LibraryGender } {
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}") as Partial<{ view: string; gender: string }>;
    return {
      view: raw.view === "list" ? "list" : "grid",
      gender: raw.gender === "female" ? "female" : "male",
    };
  } catch {
    return { view: "grid", gender: "male" };
  }
}

export function ExerciseLibraryManager() {
  const prefs = useMemo(readPrefs, []);
  const [rows, setRows] = useState<LibraryExercise[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [muscles, setMuscles] = useState<Array<{ id: string; code: string; name_ar: string }>>([]);
  const [filters, setFilters] = useState<LibraryFilters>({ ...EMPTY_LIBRARY_FILTERS, gender: prefs.gender });
  const [view, setView] = useState<"grid" | "list">(prefs.view);
  const [limit, setLimit] = useState(PAGE);
  const [sheet, setSheet] = useState<null | "filters" | "add" | { id: string }>(null);
  const [signed, setSigned] = useState<Record<string, string>>({});
  const canEdit = useCanAdmin("exercise.content_edit");

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    return fetchExerciseLibraryIndex()
      .then((next) => {
        setRows(next);
        setSigned({}); // a re-uploaded video keeps its path: sign again so the new file shows
      })
      .catch((err) => setError(translateLibraryError(err)))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    void load();
    void fetchExerciseFilterOptions()
      .then((o) => setMuscles(o.muscles.map((m) => ({ id: m.id, code: m.code, name_ar: m.name_ar }))))
      .catch(() => undefined);
  }, [load]);

  useEffect(() => {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify({ view, gender: filters.gender }));
    } catch {
      // private mode — preference simply not remembered
    }
  }, [view, filters.gender]);

  const update = (next: LibraryFilters) => {
    setFilters(next);
    setLimit(PAGE);
  };

  const results = useMemo(() => filterLibrary(rows, filters), [rows, filters]);
  const visible = useMemo(() => results.slice(0, limit), [results, limit]);
  const sections = useMemo(() => groupLibrarySections(visible), [visible]);
  const missing = useMemo(() => missingVideoInPrograms(rows, filters.gender), [rows, filters.gender]);
  const muscleOrder = useMemo(() => {
    const present = new Set(rows.map((r) => r.muscle_code));
    const order = sortMusclesForLibrary(muscles.map((m) => m.code));
    return muscles.filter((m) => present.has(m.code)).sort((a, b) => order.indexOf(a.code) - order.indexOf(b.code));
  }, [muscles, rows]);
  const muscleName = useMemo(() => new Map(muscles.map((m) => [m.code, m.name_ar])), [muscles]);
  const variant = filters.gender === "female" ? "FEMALE" : "STANDARD";

  const stillFor = useCallback(
    (ex: LibraryExercise) =>
      resolvePreferredExerciseStillThumb({
        externalId: ex.external_id,
        preferredVariant: variant,
        metadata: { media_variants: ex.media_variants },
      }),
    [variant],
  );

  // Cards without a bundled still: sign the uploaded thumbnail / videos (first frame is used as the picture).
  useEffect(() => {
    // Uploaded videos are signed for every visible card (they win over the photo); thumbnails only when no still.
    const paths = visible
      .flatMap((ex) => [
        // The thumbnail is a frame of the uploaded video: cards show it instead of loading the clip.
        ex.thumbnail_path,
        ex.video_status === "ready" ? ex.video_path : null,
        ex.female_video_status === "READY" ? ex.female_video_path : null,
      ])
      .filter((p): p is string => Boolean(p) && !signed[p as string]);
    if (!paths.length) return;
    let cancelled = false;
    void fetchExerciseThumbnailUrls(paths).then((map) => {
      if (!cancelled) setSigned((cur) => ({ ...cur, ...map }));
    });
    return () => {
      cancelled = true;
    };
  }, [visible, stillFor, signed]);

  const pills: Array<{ key: string; label: string; remove: () => void }> = [
    ...filters.muscles.map((v) => ({ key: `m:${v}`, label: muscleName.get(v) ?? v, remove: () => update({ ...filters, muscles: filters.muscles.filter((x) => x !== v) }) })),
    ...filters.difficulties.map((v) => ({ key: `d:${v}`, label: DIFFICULTY_LABEL_AR[v] ?? v, remove: () => update({ ...filters, difficulties: filters.difficulties.filter((x) => x !== v) }) })),
    ...filters.equipment.map((v) => ({ key: `e:${v}`, label: equipmentLabelAr(v), remove: () => update({ ...filters, equipment: filters.equipment.filter((x) => x !== v) }) })),
    ...filters.types.map((v) => ({ key: `t:${v}`, label: TYPE_LABEL_AR[v] ?? v, remove: () => update({ ...filters, types: filters.types.filter((x) => x !== v) }) })),
    ...(filters.status !== "active"
      ? [{ key: "s", label: filters.status === "archived" ? "مسودة / مؤرشف" : "كل الحالات", remove: () => update({ ...filters, status: "active" }) }]
      : []),
    ...(filters.inPrograms ? [{ key: "p", label: "مستخدم في البرامج", remove: () => update({ ...filters, inPrograms: false }) }] : []),
  ];

  const mediaFor = (ex: LibraryExercise): CardMedia => {
    // An uploaded video of the selected gender wins over the bundled photo (owner report 2026-12-01).
    const uploadedMale = ex.video_status === "ready" && ex.video_path ? signed[ex.video_path] : null;
    const uploadedFemale = ex.female_video_status === "READY" && ex.female_video_path ? signed[ex.female_video_path] : null;
    const uploaded = filters.gender === "female" ? uploadedFemale : uploadedMale;
    // Uploaded standard clip: show its stored frame (thumbnail.webp) — same picture, no video download
    // (Supabase egress + speed, 2026-12-07). Female clips have no own frame and keep the video.
    // Only when the thumbnail is the canonical sibling of this exact video (never a frame of an older clip).
    const frameMatches = Boolean(ex.thumbnail_path) && exerciseVideoPosterPath(ex.video_path) === ex.thumbnail_path;
    const uploadedFrame = frameMatches && ex.thumbnail_path ? signed[ex.thumbnail_path] : null;
    if (uploaded && uploaded === uploadedMale && uploadedFrame) return { still: uploadedFrame, video: null, otherGender: null };
    if (uploaded) return { still: null, video: uploaded, otherGender: null };
    const still = stillFor(ex) ?? (ex.thumbnail_path ? signed[ex.thumbnail_path] : null) ?? null;
    if (still) return { still, video: null, otherGender: null };
    const male = uploadedMale ?? bundledVariantVideoUrl(ex.external_id, "STANDARD");
    const female = uploadedFemale ?? bundledVariantVideoUrl(ex.external_id, "FEMALE");
    if (filters.gender === "female") return { still: null, video: female ?? male, otherGender: !female && male ? "رجالية" : null };
    return { still: null, video: male ?? female, otherGender: !male && female ? "نسائية" : null };
  };

  const openId = sheet && typeof sheet === "object" ? sheet.id : null;
  const openRow = openId ? (rows.find((r) => r.id === openId) ?? null) : null;

  return (
    <div dir="rtl" className="cc-focus-clients cc-xl" style={{ gridColumn: "1 / -1" }}>
      <header className="cc-focus-clients__head">
        <div className="min-w-0 flex-1">
          <h1>مكتبة التمارين</h1>
          <p>{rows.filter((r) => r.is_active).length} تمرين مفعّل · ابحث، فلتر، وافتح أي تمرين لتعديله.</p>
        </div>
        <button type="button" className="cc-focus-inbox__icon" onClick={() => void load()} aria-label="تحديث">
          <RefreshCw className={loading ? "cc-spin-icon" : undefined} aria-hidden />
        </button>
      </header>

      {canEdit ? (
        <button type="button" className="cc-xl-add" onClick={() => setSheet("add")}>
          <Plus aria-hidden />
          <span>
            <b>إضافة تمرين جديد</b>
            <small>4 خطوات بسيطة — النظام يضبط الباقي تلقائياً</small>
          </span>
        </button>
      ) : null}

      <div className="cc-xl-seg cc-xl-gender" role="group" aria-label="الجنس">
        {(["male", "female"] as const).map((g) => (
          <button key={g} type="button" className={filters.gender === g ? "is-on" : ""} onClick={() => update({ ...filters, gender: g })}>
            {g === "male" ? "رجال" : "نساء"}
          </button>
        ))}
      </div>

      <div className="cc-xl-searchbar">
        <label className="cc-xl-search">
          <Search aria-hidden />
          <input
            type="search"
            value={filters.query}
            placeholder="ابحث: سكوات، WU-003، lunge…"
            aria-label="بحث التمارين"
            onChange={(e) => update({ ...filters, query: e.target.value })}
          />
          {filters.query ? (
            <button type="button" aria-label="مسح البحث" onClick={() => update({ ...filters, query: "" })}>
              <X aria-hidden />
            </button>
          ) : null}
        </label>
        <button type="button" className={`cc-xl-filter-btn${activeFilterCount(filters) ? " is-on" : ""}`} onClick={() => setSheet("filters")}>
          <SlidersHorizontal aria-hidden />
          فلترة{activeFilterCount(filters) ? ` (${activeFilterCount(filters)})` : ""}
        </button>
      </div>

      <div className="cc-xl-chips cc-xl-quick">
        <button type="button" className={`cc-xl-chip${filters.place === "home" ? " is-on" : ""}`} onClick={() => update({ ...filters, place: filters.place === "home" ? "" : "home" })}>
          <Home aria-hidden /> منزل
        </button>
        <button type="button" className={`cc-xl-chip${filters.place === "gym" ? " is-on" : ""}`} onClick={() => update({ ...filters, place: filters.place === "gym" ? "" : "gym" })}>
          صالة
        </button>
        <button type="button" className={`cc-xl-chip${filters.types.includes("warmup") && filters.types.length === 1 ? " is-on" : ""}`} onClick={() => update({ ...filters, types: filters.types.length === 1 && filters.types[0] === "warmup" ? [] : ["warmup"] })}>
          إحماء
        </button>
      </div>

      {/* 2026-12-05: every exercise now has a real video, so the «بلا فيديو» chip gave way to one chip per muscle. */}
      <div className="cc-xl-chips cc-xl-muscle-chips" role="group" aria-label="العضلة">
        {muscleOrder.filter((m) => m.code !== "warm_up").map((m) => {
          const on = filters.muscles.length === 1 && filters.muscles[0] === m.code;
          return (
            <button
              key={m.code}
              type="button"
              className={`cc-xl-chip${on ? " is-on" : ""}`}
              onClick={() => update({ ...filters, muscles: on ? [] : [m.code] })}
            >
              {m.name_ar}
            </button>
          );
        })}
      </div>

      {pills.length ? (
        <div className="cc-xl-pills">
          {pills.map((p) => (
            <button key={p.key} type="button" className="cc-xl-pill" onClick={p.remove} aria-label={`إزالة ${p.label}`}>
              {p.label} <X aria-hidden />
            </button>
          ))}
        </div>
      ) : null}

      {missing.length && !(filters.inPrograms && filters.missingVideo) ? (
        <button
          type="button"
          className="cc-xl-banner"
          onClick={() => update({ ...EMPTY_LIBRARY_FILTERS, gender: filters.gender, inPrograms: true, missingVideo: true })}
        >
          <VideoOff aria-hidden />
          <span>
            <b>
              {missing.length} تمرين في برامج {filters.gender === "female" ? "النساء" : "الرجال"}{" "}
              {filters.gender === "female" ? "بلا أي فيديو حقيقي (لا نسائي ولا رجالي)" : "بلا فيديو رجالي حقيقي"}
            </b>
            <small>الأكثر استخداماً: {missing.slice(0, 3).map((m) => m.name_ar).join("، ")}</small>
          </span>
          <ChevronLeft aria-hidden />
        </button>
      ) : null}

      <div className="cc-xl-resultbar">
        <span>{loading ? "جارٍ التحميل…" : `${results.length} تمرين`}</span>
        <div className="cc-xl-viewtoggle" role="group" aria-label="طريقة العرض">
          <button type="button" className={view === "grid" ? "is-on" : ""} aria-label="شبكة صور" aria-pressed={view === "grid"} onClick={() => setView("grid")}>
            <LayoutGrid aria-hidden />
          </button>
          <button type="button" className={view === "list" ? "is-on" : ""} aria-label="قائمة" aria-pressed={view === "list"} onClick={() => setView("list")}>
            <List aria-hidden />
          </button>
        </div>
      </div>

      {error ? <AdminErrorState message={error} onRetry={() => void load()} /> : null}

      {loading && !rows.length ? (
        <div className="cc-xl-grid" aria-busy="true">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="cc-xl-card cc-xl-card--skeleton" />
          ))}
        </div>
      ) : !results.length && !error ? (
        <div className="cc-xl-empty">
          <b>لا تمارين مطابقة</b>
          <p>أزل فلتراً أو غيّر كلمة البحث.</p>
          <button type="button" className="cc-btn cc-btn--ghost" onClick={() => update({ ...EMPTY_LIBRARY_FILTERS, gender: filters.gender })}>
            مسح كل الفلاتر
          </button>
        </div>
      ) : (
        sections.map((section) => (
          <section key={section.code} className="cc-xl-section-group" aria-label={section.title}>
            <h2 className="cc-xl-section-title">
              {section.title} <small>({results.filter((r) => r.muscle_code === section.code).length})</small>
            </h2>
            {view === "grid" ? (
              <div className="cc-xl-grid">
                {section.items.map((ex) => (
                  <ExerciseCard
                    key={ex.id}
                    ex={ex}
                    gender={filters.gender}
                    media={mediaFor(ex)}
                    onOpen={() => setSheet({ id: ex.id })}
                  />
                ))}
              </div>
            ) : (
              <ul className="cc-prog-list cc-xl-list">
                {section.items.map((ex) => (
                  <li key={ex.id}>
                    <ExerciseRow
                      ex={ex}
                      gender={filters.gender}
                      media={mediaFor(ex)}
                      onOpen={() => setSheet({ id: ex.id })}
                    />
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))
      )}

      {results.length > limit ? (
        <button type="button" className="cc-btn cc-btn--ghost cc-xl-more" onClick={() => setLimit((l) => l + PAGE)}>
          عرض المزيد ({results.length - limit} متبقي)
        </button>
      ) : null}

      <AnimatePresence>
        {sheet === "filters" ? (
          <FilterSheet key="filters" rows={rows} filters={filters} muscles={muscleOrder} onChange={update} onClose={() => setSheet(null)} />
        ) : null}
        {sheet === "add" ? (
          <ExerciseAddWizard
            key="add"
            muscles={muscleOrder.length ? muscleOrder : muscles}
            existing={rows}
            onClose={() => setSheet(null)}
            onCreated={() => void load()}
            onOpenExercise={(id) => setSheet({ id })}
          />
        ) : null}
        {openId ? (
          <ExerciseDetailSheet
            key={openId}
            exerciseId={openId}
            indexRow={openRow}
            muscles={muscles}
            onClose={() => setSheet(null)}
            onChanged={() => void load()}
          />
        ) : null}
      </AnimatePresence>
    </div>
  );
}

const STATE_LABEL: Record<VideoState, string> = { ready: "✓", fallback: "← رجالي", temporary: "مؤقت", missing: "✗" };

function VideoBadges({ ex, gender }: { ex: LibraryExercise; gender: LibraryGender }) {
  const male = maleVideoState(ex);
  const female = videoStateFor(ex, "female");
  return (
    <span className="cc-xl-badges">
      <span className="cc-xl-badge" data-state={male} data-current={gender === "male" || undefined}>
        رجالي {STATE_LABEL[male]}
      </span>
      <span className="cc-xl-badge" data-state={female} data-current={gender === "female" || undefined}>
        نسائي {STATE_LABEL[female]}
      </span>
    </span>
  );
}

type CardMedia = { still: string | null; video: string | null; /** Picture comes from the other gender's clip. */ otherGender: string | null };

function Thumb({ media, name }: { media: CardMedia; name: string }) {
  const [broken, setBroken] = useState(false);
  if (!broken && !media.still && media.video) {
    return (
      <video
        className="cc-xl-thumb"
        src={`${media.video}#t=0.1`}
        muted
        playsInline
        preload="metadata"
        aria-label={`صورة من فيديو ${name}`}
        onError={() => setBroken(true)}
      />
    );
  }
  const src = media.still;
  if (!src || broken) {
    return (
      <span className="cc-xl-thumb cc-xl-thumb--empty" role="img" aria-label={`لا توجد صورة لتمرين ${name}`}>
        <ImageOff aria-hidden />
      </span>
    );
  }
  return <img className="cc-xl-thumb" src={src} alt="" loading="lazy" decoding="async" onError={() => setBroken(true)} />;
}

function meta(ex: LibraryExercise): string {
  return [ex.difficulty ? DIFFICULTY_LABEL_AR[ex.difficulty] : null, equipmentLabelAr(ex.equipment)].filter(Boolean).join(" · ");
}

function ExerciseCard({ ex, gender, media, onOpen }: { ex: LibraryExercise; gender: LibraryGender; media: CardMedia; onOpen: () => void }) {
  const used = programsFor(ex, gender);
  return (
    <button type="button" className="cc-xl-card" onClick={onOpen} data-missing={!hasRealVideoFor(ex, gender) || undefined}>
      <span className="cc-xl-card__media">
        <Thumb media={media} name={ex.name_ar} />
        {isHomeExercise(ex) ? (
          <span className="cc-xl-card__home" title="يصلح للمنزل">
            <Home aria-hidden />
          </span>
        ) : null}
        {!ex.is_active ? <span className="cc-xl-card__draft">مسودة</span> : null}
        {media.otherGender ? <span className="cc-xl-card__other">صورة {media.otherGender}</span> : null}
      </span>
      <span className="cc-xl-card__body">
        <b>{ex.name_ar}</b>
        <small>{meta(ex)}</small>
        <VideoBadges ex={ex} gender={gender} />
        {used ? <small className="cc-xl-card__used">في {used} برنامج</small> : null}
      </span>
    </button>
  );
}

function ExerciseRow({ ex, gender, media, onOpen }: { ex: LibraryExercise; gender: LibraryGender; media: CardMedia; onOpen: () => void }) {
  const used = programsFor(ex, gender);
  return (
    <button type="button" className="cc-prog-row cc-xl-row" onClick={onOpen}>
      <span className="cc-prog-row__cover">
        <Thumb media={media} name={ex.name_ar} />
      </span>
      <span className="cc-prog-row__body">
        <b>
          {ex.name_ar}
          {!ex.is_active ? <em className="cc-xl-row__draft">مسودة</em> : null}
        </b>
        <small>
          <bdi>{ex.external_id}</bdi> · {meta(ex)}
          {isHomeExercise(ex) ? " · منزل" : ""}
        </small>
        <VideoBadges ex={ex} gender={gender} />
      </span>
      <small className="cc-xl-row__used">{used ? `${used} برنامج` : ""}</small>
      <ChevronLeft className="cc-prog-row__chev" aria-hidden />
    </button>
  );
}
