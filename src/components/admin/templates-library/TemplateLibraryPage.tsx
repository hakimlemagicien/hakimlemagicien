import { Link } from "@tanstack/react-router";
import { AnimatePresence } from "framer-motion";
import { ChevronLeft, Plus, RefreshCw, Search, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AdminErrorState } from "@/components/admin/AdminPage";
import { Chip } from "@/components/admin/libraries/exercise-library/LibrarySheet";
import { DAYS_LABEL_AR, ENV_LABEL_AR, LEVEL_LABEL_AR } from "@/lib/admin/admin-templates-review";
import { templateCoverSrc } from "@/lib/admin/template-cover";
import {
  EMPTY_TEMPLATE_FILTERS,
  fetchTemplateLibrary,
  filterTemplates,
  templateGoalLabelAr,
  templateStatus,
  type LibraryTemplate,
  type TemplateFilters,
} from "@/lib/admin/template-library";
import { CreateTemplateSheet } from "./CreateTemplateSheet";
import { TemplateDetailSheet } from "./TemplateDetailSheet";

/**
 * «مكتبة القوالب» — create, edit and delete training templates (owner request 2026-12-01).
 * «البرامج التدريبية» picks one per goal × place × level × days with «تغيير».
 */
export function TemplateLibraryPage() {
  const [rows, setRows] = useState<LibraryTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filters, setFilters] = useState<TemplateFilters>(EMPTY_TEMPLATE_FILTERS);
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState<null | { sourceId: string | null }>(null);
  const [startEditing, setStartEditing] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    return fetchTemplateLibrary()
      .then(setRows)
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const results = useMemo(() => filterTemplates(rows, filters), [rows, filters]);
  const open = openId ? (rows.find((t) => t.id === openId) ?? null) : null;
  const counts = useMemo(
    () => ({
      used: rows.filter((t) => templateStatus(t) === "used").length,
      unused: rows.filter((t) => templateStatus(t) === "unused").length,
      incomplete: rows.filter((t) => templateStatus(t) === "incomplete").length,
    }),
    [rows],
  );
  const toggle = <K extends keyof TemplateFilters>(key: K, value: TemplateFilters[K]) =>
    setFilters((f) => ({ ...f, [key]: f[key] === value ? EMPTY_TEMPLATE_FILTERS[key] : value }));

  return (
    <div dir="rtl" className="cc-focus-clients cc-xl cc-tl" style={{ gridColumn: "1 / -1" }}>
      <header className="cc-focus-clients__head">
        <div className="min-w-0 flex-1">
          <h1>مكتبة القوالب</h1>
          <p>أنشئ القوالب وعدّلها هنا، ثم اخترها لكل برنامج من «البرامج التدريبية».</p>
        </div>
        <button type="button" className="cc-focus-inbox__icon" onClick={() => void load()} aria-label="تحديث">
          <RefreshCw className={loading ? "cc-spin-icon" : undefined} aria-hidden />
        </button>
      </header>

      <button type="button" className="cc-xl-add" onClick={() => setCreating({ sourceId: null })}>
        <Plus aria-hidden />
        <span>
          <b>قالب جديد</b>
          <small>من الصفر أو بنسخ قالب موجود — اختر الأيام ثم أضف التمارين</small>
        </span>
      </button>

      <div className="cc-xl-searchbar">
        <label className="cc-xl-search">
          <Search aria-hidden />
          <input
            type="search"
            value={filters.query}
            placeholder="ابحث باسم القالب أو تمرين فيه…"
            aria-label="بحث القوالب"
            onChange={(e) => setFilters((f) => ({ ...f, query: e.target.value }))}
          />
          {filters.query ? (
            <button type="button" aria-label="مسح البحث" onClick={() => setFilters((f) => ({ ...f, query: "" }))}>
              <X aria-hidden />
            </button>
          ) : null}
        </label>
      </div>

      <div className="cc-xl-chips cc-xl-quick">
        <Chip on={filters.gender === "male"} onClick={() => toggle("gender", "male")}>رجال</Chip>
        <Chip on={filters.gender === "female"} onClick={() => toggle("gender", "female")}>نساء</Chip>
        <Chip on={filters.place === "GYM"} onClick={() => toggle("place", "GYM")}>صالة</Chip>
        <Chip on={filters.place === "HOME"} onClick={() => toggle("place", "HOME")}>منزل</Chip>
        {(["BEGINNER", "INTERMEDIATE", "ADVANCED"] as const).map((l) => (
          <Chip key={l} on={filters.level === l} onClick={() => toggle("level", l)}>
            {LEVEL_LABEL_AR[l]}
          </Chip>
        ))}
      </div>
      <div className="cc-xl-chips cc-xl-quick">
        {[2, 3, 4, 5, 6].map((d) => (
          <Chip key={d} on={filters.days === d} onClick={() => toggle("days", d)}>
            {DAYS_LABEL_AR(d)}
          </Chip>
        ))}
        <Chip on={filters.status === "used"} count={counts.used} onClick={() => toggle("status", "used")}>مستخدم</Chip>
        <Chip on={filters.status === "unused"} count={counts.unused} onClick={() => toggle("status", "unused")}>غير مستخدم</Chip>
        <Chip on={filters.status === "incomplete"} count={counts.incomplete} onClick={() => toggle("status", "incomplete")}>ناقص</Chip>
      </div>

      <div className="cc-xl-resultbar">
        <span>{loading ? "جارٍ التحميل…" : `${results.length} قالب`}</span>
      </div>

      {error ? <AdminErrorState message={error} onRetry={() => void load()} /> : null}

      {loading && !rows.length ? (
        <div className="cc-xl-skeleton" aria-busy="true" />
      ) : !results.length && !error ? (
        <div className="cc-xl-empty">
          <b>لا قوالب مطابقة</b>
          <p>غيّر البحث أو الفلاتر، أو أنشئ قالباً جديداً.</p>
          <button type="button" className="cc-btn cc-btn--ghost" onClick={() => setFilters(EMPTY_TEMPLATE_FILTERS)}>
            مسح الفلاتر
          </button>
        </div>
      ) : (
        <ul className="cc-prog-list">
          {results.map((t) => (
            <li key={t.id}>
              <TemplateRow t={t} onOpen={() => { setStartEditing(false); setOpenId(t.id); }} />
            </li>
          ))}
        </ul>
      )}

      <Link to="/admin/templates" className="cc-prog-advanced cc-tl-back">
        <span>
          <b>اختيار القالب لكل برنامج</b>
          <small>البرامج التدريبية ← الهدف ← النسخة ← «تغيير» ← اختر القالب من هذه المكتبة.</small>
        </span>
        <ChevronLeft aria-hidden />
      </Link>

      <AnimatePresence>
        {creating ? (
          <CreateTemplateSheet
            key="create"
            rows={rows}
            initialSourceId={creating.sourceId}
            onClose={() => setCreating(null)}
            onCreated={(id, blank) => {
              setCreating(null);
              void load().then(() => {
                setStartEditing(blank);
                setOpenId(id);
              });
            }}
          />
        ) : null}
        {open ? (
          <TemplateDetailSheet
            key={open.id}
            template={open}
            startEditing={startEditing}
            onClose={() => setOpenId(null)}
            onChanged={() => load()}
            onDuplicate={() => {
              setOpenId(null);
              setCreating({ sourceId: open.id });
            }}
            onArchived={() => {
              setOpenId(null);
              void load();
            }}
          />
        ) : null}
      </AnimatePresence>
    </div>
  );
}

function TemplateRow({ t, onOpen }: { t: LibraryTemplate; onOpen: () => void }) {
  const status = templateStatus(t);
  const cover = templateCoverSrc(t.strategy);
  return (
    <button type="button" className="cc-prog-row" onClick={onOpen}>
      <span className="cc-prog-row__cover">{cover ? <img src={cover} alt="" loading="lazy" /> : null}</span>
      <span className="cc-prog-row__body">
        <b>{t.name_ar}</b>
        <small>
          {t.gender === "female" ? "نساء" : t.gender === "male" ? "رجال" : "للجميع"} · {ENV_LABEL_AR[t.environment] ?? t.environment} ·{" "}
          {LEVEL_LABEL_AR[t.level] ?? t.level} · {DAYS_LABEL_AR(t.days)} · {templateGoalLabelAr(t)}
        </small>
      </span>
      <span
        className="cc-prog-pill"
        data-tone={status === "used" ? "ok" : status === "unused" ? "warn" : "bad"}
      >
        {status === "used" ? (t.used_in.length === 1 ? "في برنامج واحد" : `في ${t.used_in.length} برامج`) : status === "unused" ? "غير مستخدم" : "ناقص"}
      </span>
      <ChevronLeft className="cc-prog-row__chev" aria-hidden />
    </button>
  );
}
