import { AnimatePresence } from "framer-motion";
import { Clock, EyeOff, Flame, RefreshCw, Search, Settings2, TriangleAlert, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AdminErrorState } from "@/components/admin/AdminPage";
import { useCanAdmin } from "@/components/admin/StaffPermissionsContext";
import {
  ALLERGEN_AR,
  MEAL_CATEGORIES,
  QUICK_FILTERS,
  TAG_AR,
  categoryCounts,
  fetchCoachMeals,
  fetchMealPlanUsage,
  filterCoachMeals,
  mealCategoryOf,
  setCoachMealVisible,
  type CoachMeal,
  type MealCategoryId,
  type QuickFilterId,
} from "@/lib/admin/meal-library-v2";
import { translateLibraryError } from "@/lib/admin/admin-libraries";
import { Chip, LibrarySheet } from "./exercise-library/LibrarySheet";
import { NutritionLibraryManager } from "./NutritionLibraryManager";

/**
 * Coach meal library — phone-first (owner request 2026-12-07), same feel as the exercise library:
 * photo tiles per category (breakfast, lunch, dinner, pre / post workout, light snack), quick filter chips,
 * a 2-column photo grid and a meal page with macros, the ingredient ranges the portion engine uses, tags,
 * allergens and steps. Hiding a meal warns when active client plans use it.
 */

const r0 = (value: number) => Math.round(value);

function categoryLabel(id: MealCategoryId) {
  return MEAL_CATEGORIES.find((c) => c.id === id)?.label ?? "";
}

export function MealLibraryV2() {
  const [meals, setMeals] = useState<CoachMeal[]>([]);
  const [usage, setUsage] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [category, setCategory] = useState<MealCategoryId>("all");
  const [quick, setQuick] = useState<QuickFilterId[]>([]);
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [advanced, setAdvanced] = useState(false);
  const canEdit = useCanAdmin("nutrition.manage");

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    return Promise.all([fetchCoachMeals(), fetchMealPlanUsage()])
      .then(([rows, used]) => {
        setMeals(rows);
        setUsage(used);
      })
      .catch((err) => setError(translateLibraryError(err)))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const counts = useMemo(() => categoryCounts(meals), [meals]);
  const results = useMemo(
    () => filterCoachMeals(meals, { category, quick, query }),
    [meals, category, quick, query],
  );
  const covers = useMemo(() => {
    const out: Partial<Record<MealCategoryId, string>> = {};
    for (const meal of [...meals].sort((a, b) =>
      a.external_id.localeCompare(b.external_id, "en", { numeric: true }),
    )) {
      const id = mealCategoryOf(meal);
      if (meal.is_active && !out[id]) out[id] = meal.thumb;
      if (meal.is_active && !out.all) out.all = meal.thumb;
    }
    return out;
  }, [meals]);
  const hiddenCount = useMemo(() => meals.filter((m) => !m.is_active).length, [meals]);
  const open = openId ? (meals.find((m) => m.id === openId) ?? null) : null;

  const toggleQuick = (id: QuickFilterId) =>
    setQuick((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));

  if (advanced) {
    return (
      <div dir="rtl" style={{ gridColumn: "1 / -1" }}>
        <button
          type="button"
          className="cc-xl-chip"
          style={{ marginBottom: 10 }}
          onClick={() => {
            setAdvanced(false);
            void load();
          }}
        >
          ← الرجوع إلى المكتبة
        </button>
        <NutritionLibraryManager />
      </div>
    );
  }

  return (
    <div dir="rtl" className="cc-xl cc-ml" style={{ gridColumn: "1 / -1" }}>
      <header className="cc-ml__head">
        <div>
          <h1>مكتبة الوجبات</h1>
          <p>
            {counts.all} وجبة لكل الأهداف — الكميات تُضبط تلقائياً لكل عميل
            {hiddenCount ? ` · ${hiddenCount} مخفية` : ""}
          </p>
        </div>
        <div className="cc-ml__head-actions">
          <button
            type="button"
            className="cc-ml__icon"
            aria-label="تحديث"
            onClick={() => void load()}
          >
            <RefreshCw aria-hidden />
          </button>
          {canEdit ? (
            <button
              type="button"
              className="cc-ml__icon"
              aria-label="التعديل المتقدم"
              onClick={() => setAdvanced(true)}
            >
              <Settings2 aria-hidden />
            </button>
          ) : null}
        </div>
      </header>

      {/* Category photo tiles — filter by the picture itself. */}
      <nav className="cc-ml-cats" aria-label="فئات الوجبات">
        {MEAL_CATEGORIES.map((c) => (
          <button
            key={c.id}
            type="button"
            className={`cc-ml-cat${category === c.id ? " is-on" : ""}`}
            aria-pressed={category === c.id}
            onClick={() => setCategory(c.id)}
          >
            <span className="cc-ml-cat__img">
              {covers[c.id] ? (
                <img src={covers[c.id]} alt="" loading="lazy" decoding="async" />
              ) : null}
            </span>
            <b>{c.label}</b>
            <small>{counts[c.id] ?? 0}</small>
          </button>
        ))}
      </nav>

      <div className="cc-xl-searchbar">
        <label className="cc-xl-search">
          <Search size={18} aria-hidden />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ابحث باسم الوجبة أو مكوّن (دجاج، شوفان...)"
            aria-label="بحث في الوجبات"
          />
          {query ? (
            <button type="button" aria-label="مسح البحث" onClick={() => setQuery("")}>
              <X size={14} aria-hidden />
            </button>
          ) : null}
        </label>
      </div>

      <div className="cc-xl-chips cc-xl-quick">
        {QUICK_FILTERS.filter((f) => f.id !== "hidden" || hiddenCount > 0).map((f) => (
          <Chip key={f.id} on={quick.includes(f.id)} onClick={() => toggleQuick(f.id)}>
            {f.label}
          </Chip>
        ))}
      </div>

      <div className="cc-xl-resultbar">
        <span>
          {category === "all" ? "كل الوجبات" : categoryLabel(category)} · {results.length}
        </span>
        {quick.length || query ? (
          <button
            type="button"
            className="cc-ml__clear"
            onClick={() => {
              setQuick([]);
              setQuery("");
            }}
          >
            مسح الفلاتر
          </button>
        ) : null}
      </div>

      {error ? <AdminErrorState message={error} onRetry={() => void load()} /> : null}

      {loading ? (
        <div className="cc-xl-grid">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="cc-xl-card cc-xl-card--skeleton" />
          ))}
        </div>
      ) : results.length === 0 ? (
        <div className="cc-xl-empty">
          <b>لا توجد وجبات بهذه الفلاتر</b>
          <p>جرّب فئة أخرى أو امسح الفلاتر.</p>
        </div>
      ) : (
        <div className="cc-xl-grid">
          {results.map((meal) => (
            <button
              key={meal.id}
              type="button"
              className="cc-xl-card"
              onClick={() => setOpenId(meal.id)}
            >
              <span className="cc-xl-card__media">
                <img
                  className="cc-xl-thumb"
                  src={meal.thumb}
                  alt=""
                  loading="lazy"
                  decoding="async"
                />
                {!meal.is_active ? (
                  <span className="cc-xl-card__draft">
                    <EyeOff size={11} aria-hidden /> مخفية
                  </span>
                ) : null}
                {category === "all" ? (
                  <span className="cc-ml-card__cat">{categoryLabel(mealCategoryOf(meal))}</span>
                ) : null}
              </span>
              <span className="cc-xl-card__body">
                <b>{meal.name_ar}</b>
                <small>
                  {r0(meal.calories)} سعرة · بروتين {r0(meal.protein_g)} غ
                </small>
                {usage[meal.external_id] ? (
                  <small className="cc-xl-card__used">في {usage[meal.external_id]} خطة نشطة</small>
                ) : null}
              </span>
            </button>
          ))}
        </div>
      )}

      <AnimatePresence>
        {open ? (
          <MealSheet
            key={open.id}
            meal={open}
            usedBy={usage[open.external_id] ?? 0}
            canEdit={canEdit}
            onClose={() => setOpenId(null)}
            onChanged={() => void load()}
          />
        ) : null}
      </AnimatePresence>
    </div>
  );
}

function MealSheet({
  meal,
  usedBy,
  canEdit,
  onClose,
  onChanged,
}: {
  meal: CoachMeal;
  usedBy: number;
  canEdit: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [confirmHide, setConfirmHide] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const toggle = async (visible: boolean) => {
    setBusy(true);
    setErr(null);
    try {
      await setCoachMealVisible(meal.id, visible);
      onChanged();
      onClose();
    } catch (e) {
      setErr(translateLibraryError(e));
    } finally {
      setBusy(false);
    }
  };

  const footer = canEdit ? (
    meal.is_active ? (
      confirmHide ? (
        <div className="cc-xl-foot-row">
          <button
            type="button"
            className="cc-btn cc-btn--ghost"
            disabled={busy}
            onClick={() => setConfirmHide(false)}
          >
            إلغاء
          </button>
          <button
            type="button"
            className="cc-btn cc-btn--danger"
            disabled={busy}
            onClick={() => void toggle(false)}
          >
            نعم، أخفِ الوجبة
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="cc-btn cc-btn--ghost"
          style={{ width: "100%" }}
          onClick={() => setConfirmHide(true)}
        >
          <EyeOff size={16} aria-hidden /> إخفاء عن العملاء
        </button>
      )
    ) : (
      <button
        type="button"
        className="cc-btn cc-btn--primary"
        style={{ width: "100%" }}
        disabled={busy}
        onClick={() => void toggle(true)}
      >
        إظهار للعملاء
      </button>
    )
  ) : undefined;

  return (
    <LibrarySheet
      label={`وجبة ${meal.name_ar}`}
      title={meal.name_ar}
      subtitle={`${categoryLabel(mealCategoryOf(meal))} · ${meal.external_id}`}
      onClose={onClose}
      footer={footer}
    >
      <img className="cc-ml-sheet__cover" src={meal.cover} alt={meal.name_ar} decoding="async" />
      {meal.description_ar ? <p className="cc-xl-hint">{meal.description_ar}</p> : null}

      <div className="cc-ml-macros">
        <span>
          <Flame size={14} aria-hidden />
          <b>{r0(meal.calories)}</b>
          <small>سعرة</small>
        </span>
        <span>
          <b>{r0(meal.protein_g)}</b>
          <small>بروتين غ</small>
        </span>
        <span>
          <b>{r0(meal.carbs_g)}</b>
          <small>كربوهيدرات غ</small>
        </span>
        <span>
          <b>{r0(meal.fat_g)}</b>
          <small>دهون غ</small>
        </span>
        {meal.fiber_g != null ? (
          <span>
            <b>{r0(meal.fiber_g)}</b>
            <small>ألياف غ</small>
          </span>
        ) : null}
      </div>
      <p className="cc-xl-hint">
        <Clock size={13} aria-hidden /> {meal.total_time_minutes ?? "—"} دقيقة · القيم للحصة
        المرجعية، والنظام يعدّل الغرامات لكل عميل داخل النطاقات أدناه.
      </p>

      {confirmHide && usedBy > 0 ? (
        <p className="cc-xl-warn">
          <TriangleAlert aria-hidden />
          هذه الوجبة في {usedBy} خطة نشطة. إخفاؤها يزيلها من مكتبة العملاء وقد تظهر خاناتهم ناقصة
          حتى تُعاد خطتهم.
        </p>
      ) : null}
      {err ? <p className="cc-xl-error">{err}</p> : null}

      {meal.tags.length ? (
        <section>
          <h3 className="cc-xl-label">الوسوم</h3>
          <div className="cc-xl-chips">
            {meal.tags.map((t) => (
              <span key={t} className="cc-ml-tag">
                {TAG_AR[t] ?? t}
              </span>
            ))}
          </div>
        </section>
      ) : null}

      <section>
        <h3 className="cc-xl-label">الحساسية</h3>
        <div className="cc-xl-chips">
          {meal.allergens.length ? (
            meal.allergens.map((a) => (
              <span key={a} className="cc-ml-tag cc-ml-tag--allergen">
                {ALLERGEN_AR[a] ?? a}
              </span>
            ))
          ) : (
            <span className="cc-ml-tag">بدون مسببات حساسية رئيسية</span>
          )}
        </div>
      </section>

      <section>
        <h3 className="cc-xl-label">المكونات (المرجع · النطاق المسموح)</h3>
        <ul className="cc-ml-ings">
          {meal.ingredients.map((i) => (
            <li key={i.key}>
              <span>{i.name_ar}</span>
              <b>{i.quantity} غ</b>
              <small>
                {i.min_g != null && i.max_g != null ? `${i.min_g}–${i.max_g} غ` : "ثابت"}
              </small>
            </li>
          ))}
        </ul>
      </section>

      {meal.steps_ar.length ? (
        <section>
          <h3 className="cc-xl-label">التحضير</h3>
          <ol className="cc-ml-steps">
            {meal.steps_ar.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ol>
        </section>
      ) : null}
    </LibrarySheet>
  );
}
