import { createFileRoute } from "@tanstack/react-router";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  RefreshCw,
  Salad,
  Sparkles,
  Utensils,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AdminErrorState } from "@/components/admin/AdminPage";
import {
  fetchNutritionGoalMenus,
  saveNutritionGoalMenu,
  setNutritionGoalClosed,
} from "@/lib/admin/admin-nutrition-goals";
import { QUIZ_GOALS } from "@/lib/admin/admin-templates-review";
import { goalCoverSrc } from "@/lib/admin/template-cover";
import { getMealLibraryCatalog, type MealLibraryRecord } from "@/lib/platform/meal-library";
import { hydrateMealLibraryFromSupabase } from "@/lib/platform/meal-library-api";
import type { NutritionGoalMenuRow } from "@/lib/platform/nutrition-goal-menu";
import {
  buildMealCandidatePool,
  buildStrategyAssignmentPayload,
  dayContextForTrainingMealWindow,
  isFailClosed,
  mapQuizGoalToClientGoalId,
  resolveNutritionGoalProfile,
  type ClientNutritionProfile,
  type NutritionGoalProfile,
  type NutritionSlotKey,
  type StrategyAssignmentSlotPayload,
} from "@/lib/platform/nutrition-strategy";

/**
 * «البرامج الغذائية» — goal-first nutrition (owner decision 2026-11-29, option «قائمة وجبات لكل هدف»).
 * Same flow as «مراجعة القوالب»: pick a quiz goal, choose the meals allowed in each slot, preview a sample
 * week, then close the goal. The engine still computes calories, macros and portions per client and still
 * removes allergens; it only picks among the coach's meals. A slot with no meal chosen stays automatic.
 */
export const Route = createFileRoute("/admin/nutrition/goals")({
  ssr: false,
  head: () => ({ meta: [{ title: "البرامج الغذائية | مركز التشغيل" }] }),
  component: NutritionGoalsPage,
});

type Goal = (typeof QUIZ_GOALS)[number];

const SLOTS: Array<{ key: NutritionSlotKey; label: string; hint: string }> = [
  { key: "breakfast", label: "الفطور", hint: "8:00 ص" },
  { key: "snack", label: "سناك", hint: "11:00 ص" },
  { key: "lunch", label: "الغداء", hint: "2:00 م" },
  { key: "pre_workout", label: "قبل التمرين", hint: "خفيفة" },
  { key: "post_workout", label: "بعد التمرين", hint: "بروتين" },
  { key: "dinner", label: "العشاء", hint: "8:00 م" },
];
const SLOT_LABEL = Object.fromEntries(SLOTS.map((s) => [s.key, s.label])) as Record<string, string>;

/** Minimum meals per chosen slot so a client does not eat the same thing every day. */
const MIN_PER_SLOT = 3;

const OBJECTIVE_AR: Record<string, { label: string; tone: string }> = {
  FAT_LOSS: { label: "عجز سعرات · خسارة دهون", tone: "loss" },
  MUSCLE_GAIN: { label: "فائض خفيف · بناء عضل", tone: "gain" },
  BODY_RECOMPOSITION: { label: "ثبات السعرات · إعادة تشكيل", tone: "keep" },
  MAINTENANCE: { label: "ثبات السعرات", tone: "keep" },
  PERFORMANCE_MAINTENANCE: { label: "ثبات · أداء", tone: "keep" },
};

function sampleProfile(gender: Goal["gender"]): ClientNutritionProfile {
  return gender === "female"
    ? {
        gender,
        age: 28,
        weight_kg: 65,
        height_cm: 163,
        activity_level: "moderate",
        body_fat_category: "moderate",
        lean_mass_focus: false,
        recomposition_signal: true,
      }
    : {
        gender,
        age: 28,
        weight_kg: 80,
        height_cm: 178,
        activity_level: "moderate",
        body_fat_category: "moderate",
        lean_mass_focus: false,
        recomposition_signal: true,
      };
}

function goalProfileFor(goal: Goal): NutritionGoalProfile | null {
  const clientGoal = mapQuizGoalToClientGoalId(goal.goalId);
  if (!clientGoal) return null;
  const p = resolveNutritionGoalProfile({ clientGoal, profile: sampleProfile(goal.gender) });
  return "code" in p ? null : p;
}

function mealsAr(n: number) {
  if (n === 1) return "وجبة واحدة";
  if (n === 2) return "وجبتان";
  if (n >= 3 && n <= 10) return `${n} وجبات`;
  return `${n} وجبة`;
}

function mealThumb(id: string) {
  return `/nutrition/meals/${id}/cover-thumb.webp`;
}

function NutritionGoalsPage() {
  const [menus, setMenus] = useState<NutritionGoalMenuRow[]>([]);
  const [catalogReady, setCatalogReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [gender, setGender] = useState<Goal["gender"]>("female");
  const [openGoal, setOpenGoal] = useState<Goal | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [rows] = await Promise.all([
        fetchNutritionGoalMenus(),
        catalogReady ? Promise.resolve() : hydrateMealLibraryFromSupabase().then(() => undefined),
      ]);
      setMenus(rows);
      setCatalogReady(true);
    } catch (err) {
      console.error(err);
      setError("تعذر تحميل البرامج الغذائية. أعد المحاولة.");
    } finally {
      setLoading(false);
    }
  }, [catalogReady]);
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const menuFor = (g: Goal) =>
    menus.find((m) => m.gender === g.gender && m.goal_id === g.goalId) ?? null;
  const closedCount = QUIZ_GOALS.filter((g) => menuFor(g)?.closed).length;

  return (
    <div dir="rtl" className="cc-focus-clients" style={{ gridColumn: "1 / -1" }}>
      <header className="cc-focus-clients__head">
        <div className="min-w-0 flex-1">
          <h1>البرامج الغذائية</h1>
          <p>اختر هدفاً، ثم حدّد الوجبات التي يأكل منها عملاء هذا الهدف</p>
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

      <section className="cc-video-progress" aria-label="تقدم المراجعة">
        <div className="cc-video-progress__row">
          <strong>
            {closedCount}/{QUIZ_GOALS.length}
          </strong>
          <span>هدفاً مغلقاً بعد المراجعة</span>
        </div>
        <div className="cc-video-progress__bar">
          <motion.span
            initial={false}
            animate={{ width: `${Math.round((closedCount / QUIZ_GOALS.length) * 100)}%` }}
            transition={{ type: "spring", stiffness: 120, damping: 20 }}
          />
        </div>
        <p>
          السعرات والبروتين والكميات تُحسب تلقائياً لكل عميل، والوجبات التي فيها حساسية تُستبعد. أنت
          تختار فقط أي الوجبات تظهر لكل هدف.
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
              {QUIZ_GOALS.filter((g) => g.gender === id && menuFor(g)?.closed).length}/6
            </small>
          </button>
        ))}
      </div>

      {error ? <AdminErrorState message={error} onRetry={() => void load()} /> : null}

      <div className="cc-goal-grid">
        {QUIZ_GOALS.filter((g) => g.gender === gender).map((g, index) => {
          const menu = menuFor(g);
          const count = menu?.meal_external_ids.length ?? 0;
          const cover = goalCoverSrc(g.gender, g.goalId);
          return (
            <motion.button
              key={g.goalId}
              type="button"
              className="cc-goal-tile"
              data-closed={Boolean(menu?.closed)}
              onClick={() => setOpenGoal(g)}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22, delay: index * 0.04 }}
            >
              {cover ? <img src={cover} alt="" loading="lazy" decoding="async" /> : null}
              <span className="cc-goal-tile__shade" />
              <span className="cc-goal-tile__status">
                {menu?.closed ? (
                  <>
                    <CheckCircle2 aria-hidden /> مغلق
                  </>
                ) : (
                  "لم يُراجع"
                )}
              </span>
              <span className="cc-goal-tile__text">
                <b>{g.label}</b>
                <small>
                  {loading
                    ? "…"
                    : count
                      ? `${mealsAr(count)} مختارة`
                      : "تلقائي · كل الوجبات المناسبة"}
                </small>
              </span>
            </motion.button>
          );
        })}
      </div>

      <AnimatePresence>
        {openGoal && catalogReady ? (
          <GoalMenuSheet
            key={`${openGoal.gender}-${openGoal.goalId}`}
            goal={openGoal}
            menu={menuFor(openGoal)}
            onClose={() => setOpenGoal(null)}
            onChanged={() => void load()}
          />
        ) : null}
      </AnimatePresence>
    </div>
  );
}

function GoalMenuSheet({
  goal,
  menu,
  onClose,
  onChanged,
}: {
  goal: Goal;
  menu: NutritionGoalMenuRow | null;
  onClose: () => void;
  onChanged: () => void;
}) {
  const goalProfile = useMemo(() => goalProfileFor(goal), [goal]);
  const pools = useMemo(() => {
    if (!goalProfile) return {} as Record<NutritionSlotKey, MealLibraryRecord[]>;
    const catalog = getMealLibraryCatalog();
    return Object.fromEntries(
      SLOTS.map((s) => [
        s.key,
        buildMealCandidatePool({
          slot_key: s.key,
          goal_profile: goalProfile,
          allergy: { status: "CONFIRMED_NONE", confirmed_at: new Date(0).toISOString() },
          restrictions: [],
          catalog,
        }),
      ]),
    ) as Record<NutritionSlotKey, MealLibraryRecord[]>;
  }, [goalProfile]);

  const saved = useMemo(() => new Set(menu?.meal_external_ids ?? []), [menu]);
  const [selected, setSelected] = useState<Set<string>>(() => new Set(saved));
  const [tab, setTab] = useState<"meals" | "week">("meals");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const dirty = selected.size !== saved.size || [...selected].some((id) => !saved.has(id));
  const slotCount = (key: NutritionSlotKey) =>
    (pools[key] ?? []).filter((m) => selected.has(m.external_id)).length;
  const thinSlots = SLOTS.filter((s) => {
    const n = slotCount(s.key);
    return n > 0 && n < MIN_PER_SLOT;
  });

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const setSlot = (key: NutritionSlotKey, on: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev);
      for (const m of pools[key] ?? []) {
        if (on) next.add(m.external_id);
        else next.delete(m.external_id);
      }
      return next;
    });

  const run = async (key: string, fn: () => Promise<void>, ok: string) => {
    setBusy(key);
    setError(null);
    setNotice(null);
    try {
      await fn();
      setNotice(ok);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر الحفظ");
    } finally {
      setBusy(null);
    }
  };

  const objective = goalProfile ? OBJECTIVE_AR[goalProfile.nutrition_objective] : null;
  const closed = Boolean(menu?.closed);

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
        aria-label={goal.label}
        className="cc-tpl-sheet"
        style={{ zIndex: 81 }}
        initial={{ y: "100%" }}
        animate={{ y: 0 }}
        exit={{ y: "100%" }}
        transition={{ type: "spring", stiffness: 300, damping: 32 }}
      >
        <div className="cc-tpl-sheet__hero">
          {goalCoverSrc(goal.gender, goal.goalId) ? (
            <img src={goalCoverSrc(goal.gender, goal.goalId)!} alt="" />
          ) : null}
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
            <h2>
              {goal.gender === "female" ? "نساء" : "رجال"} · {goal.label}
            </h2>
            <p>الوجبات التي يختار منها النظام لعملاء هذا الهدف</p>
          </div>
        </div>

        <div className="cc-tpl-sheet__scroll cc-nut-sheet">
          {objective ? (
            <div className="cc-nut-strategy" data-tone={objective.tone}>
              <Sparkles aria-hidden />
              <span>
                <b>{objective.label}</b>
                <small>الكميات تُضبط حسب وزن وطول ونشاط كل عميل</small>
              </span>
            </div>
          ) : (
            <p className="cc-goal-error">هذا الهدف غير مربوط باستراتيجية تغذية.</p>
          )}

          <div className="cc-nut-tabs" role="tablist" aria-label="العرض">
            <button
              type="button"
              role="tab"
              aria-selected={tab === "meals"}
              className={tab === "meals" ? "is-active" : undefined}
              onClick={() => setTab("meals")}
            >
              <Utensils aria-hidden /> الوجبات
              <small>{selected.size || "تلقائي"}</small>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "week"}
              className={tab === "week" ? "is-active" : undefined}
              onClick={() => setTab("week")}
            >
              <Salad aria-hidden /> مثال أسبوع
            </button>
          </div>

          {error ? <p className="cc-goal-error">{error}</p> : null}

          {tab === "meals" ? (
            <>
              {selected.size === 0 ? (
                <p className="cc-nut-note">
                  لم تختر أي وجبة بعد — النظام يختار تلقائياً من كل الوجبات المناسبة لهذا الهدف.
                  اضغط على وجبة لإضافتها.
                </p>
              ) : null}
              {SLOTS.map((slot) => {
                const pool = pools[slot.key] ?? [];
                const n = slotCount(slot.key);
                return (
                  <section key={slot.key} className="cc-tpl-sheet__section cc-nut-slot">
                    <div className="cc-nut-slot__head">
                      <h3>
                        {slot.label} <small>{slot.hint}</small>
                      </h3>
                      <span
                        className="cc-nut-slot__count"
                        data-state={n === 0 ? "auto" : n < MIN_PER_SLOT ? "thin" : "ok"}
                      >
                        {n === 0 ? `تلقائي · ${pool.length}` : `${n}/${pool.length}`}
                      </span>
                    </div>
                    <div className="cc-nut-slot__actions">
                      <button type="button" onClick={() => setSlot(slot.key, true)}>
                        اختيار الكل
                      </button>
                      <button
                        type="button"
                        onClick={() => setSlot(slot.key, false)}
                        disabled={n === 0}
                      >
                        إلغاء الكل
                      </button>
                    </div>
                    <ul className="cc-nut-meals">
                      {pool.map((meal) => (
                        <MealTile
                          key={meal.external_id}
                          meal={meal}
                          on={selected.has(meal.external_id)}
                          onToggle={() => toggle(meal.external_id)}
                        />
                      ))}
                    </ul>
                  </section>
                );
              })}
            </>
          ) : (
            <SampleWeek
              goal={goal}
              goalProfile={goalProfile}
              selected={selected}
              slotHasSelection={(key) => slotCount(key as NutritionSlotKey) > 0}
            />
          )}

          {notice ? (
            <p className="cc-nut-notice">
              <CheckCircle2 aria-hidden /> {notice}
            </p>
          ) : null}
        </div>

        <div className="cc-nut-foot">
          {thinSlots.length ? (
            <p className="cc-nut-foot__warn">
              <AlertTriangle aria-hidden /> اختر {MIN_PER_SLOT} وجبات على الأقل في:{" "}
              {thinSlots.map((s) => s.label).join("، ")}
            </p>
          ) : null}
          <div className="cc-nut-foot__row">
            {dirty ? (
              <button
                type="button"
                className="cc-nut-foot__save"
                disabled={busy !== null || thinSlots.length > 0}
                onClick={() =>
                  void run(
                    "save",
                    () => saveNutritionGoalMenu(goal.gender, goal.goalId, [...selected]),
                    "حُفظت القائمة. العملاء الجدد لهذا الهدف سيحصلون عليها.",
                  )
                }
              >
                <Check aria-hidden /> حفظ القائمة ({selected.size})
              </button>
            ) : (
              <button
                type="button"
                className={closed ? "cc-goal-close is-closed" : "cc-goal-close"}
                disabled={busy !== null}
                onClick={() =>
                  void run(
                    "close",
                    () => setNutritionGoalClosed(goal.gender, goal.goalId, !closed),
                    closed ? "أُعيد فتح الهدف." : "أُغلق الهدف بعد المراجعة.",
                  )
                }
              >
                {closed ? (
                  <>
                    <CheckCircle2 aria-hidden /> مغلق — إعادة الفتح
                  </>
                ) : (
                  <>
                    <Check aria-hidden /> راجعت هذا الهدف — إغلاق
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </motion.div>
    </>
  );
}

function MealTile({
  meal,
  on,
  onToggle,
}: {
  meal: MealLibraryRecord;
  on: boolean;
  onToggle: () => void;
}) {
  const [broken, setBroken] = useState(false);
  return (
    <li>
      <button
        type="button"
        className="cc-nut-meal"
        data-on={on}
        aria-pressed={on}
        onClick={onToggle}
      >
        <span className="cc-nut-meal__img">
          {!broken ? (
            <img
              src={mealThumb(meal.external_id)}
              alt=""
              loading="lazy"
              decoding="async"
              onError={() => setBroken(true)}
            />
          ) : (
            <Utensils aria-hidden />
          )}
          <span className="cc-nut-meal__check">
            <Check aria-hidden />
          </span>
        </span>
        <span className="cc-nut-meal__body">
          <b>
            <bdi>{meal.name_ar}</bdi>
          </b>
          <small>
            {Math.round(meal.calories)} سعرة · {Math.round(meal.protein_g)}غ بروتين
          </small>
        </span>
      </button>
    </li>
  );
}

function SampleWeek({
  goal,
  goalProfile,
  selected,
  slotHasSelection,
}: {
  goal: Goal;
  goalProfile: NutritionGoalProfile | null;
  selected: Set<string>;
  slotHasSelection: (slotKey: string) => boolean;
}) {
  const isOutside = (s: StrategyAssignmentSlotPayload) =>
    slotHasSelection(s.slot_key) && !selected.has(s.source_external_id);
  const [day, setDay] = useState(1);
  const result = useMemo(() => {
    if (!goalProfile) return null;
    const profile = sampleProfile(goal.gender);
    return buildStrategyAssignmentPayload({
      client_goal: goalProfile.client_goal,
      profile,
      day_context: dayContextForTrainingMealWindow("before_evening_meal"),
      allergies: { status: "CONFIRMED_NONE", confirmed_at: new Date(0).toISOString() },
      allowed_meal_ids: selected.size ? selected : null,
    });
  }, [goal.gender, goalProfile, selected]);

  if (!result) return <p className="cc-nut-note">لا يمكن إنشاء مثال لهذا الهدف.</p>;
  if (isFailClosed(result)) {
    return <p className="cc-goal-error">تعذر إنشاء أسبوع ({result.code}).</p>;
  }
  const cycle = (result.resolved_snapshot.seven_day_cycle ?? []) as Array<{
    day: number;
    slots: StrategyAssignmentSlotPayload[];
    planned_totals: { calories: number };
  }>;
  const current = cycle.find((d) => d.day === day) ?? cycle[0];
  const usedOutside =
    selected.size > 0 &&
    cycle.some((d) => d.slots.some((s) => s.counts_toward_day_totals && isOutside(s)));
  const p = sampleProfile(goal.gender);

  return (
    <div className="cc-nut-week">
      <div className="cc-nut-target">
        <span>
          مثال: {goal.gender === "female" ? "امرأة" : "رجل"} {p.weight_kg} كغ · {p.height_cm} سم ·
          تتمرن مساءً
        </span>
        <div>
          <b>{Math.round(result.target.calories)}</b> سعرة
          <b>{Math.round(result.target.protein_g)}</b>غ بروتين
          <b>{Math.round(result.target.carbs_g)}</b>غ كارب
          <b>{Math.round(result.target.fat_g)}</b>غ دهون
        </div>
      </div>
      {usedOutside ? (
        <p className="cc-nut-foot__warn">
          <AlertTriangle aria-hidden /> قائمتك لا تكفي لهذا المثال، فأكمل النظام ببعض الوجبات من
          خارجها. أضف وجبات أكثر.
        </p>
      ) : null}
      <div className="cc-tpl-sheet__days" role="tablist" aria-label="الأيام">
        {cycle.map((d) => (
          <button
            key={d.day}
            type="button"
            role="tab"
            aria-selected={d.day === day}
            className={d.day === day ? "is-active" : undefined}
            onClick={() => setDay(d.day)}
          >
            اليوم {d.day}
            <small>{Math.round(d.planned_totals.calories)} سعرة</small>
          </button>
        ))}
      </div>
      <ul className="cc-nut-day">
        {(current?.slots ?? [])
          .filter((s) => s.counts_toward_day_totals && s.meal_snapshot)
          .map((s, i) => (
            <motion.li
              key={`${day}-${s.slot_key}`}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18, delay: i * 0.03 }}
            >
              <img src={mealThumb(s.source_external_id)} alt="" loading="lazy" decoding="async" />
              <span>
                <small>
                  {SLOT_LABEL[s.slot_key] ?? s.slot_label} · {s.time_label}
                </small>
                <b>
                  <bdi>{s.meal_snapshot!.name_ar}</bdi>
                </b>
                <em>
                  {s.servings !== 1 ? `${s.servings}× حصة · ` : ""}
                  {Math.round(s.meal_snapshot!.calories * s.servings)} سعرة ·{" "}
                  {Math.round(s.meal_snapshot!.protein_g * s.servings)}غ بروتين
                </em>
              </span>
              {isOutside(s) ? <i className="cc-nut-day__outside">من خارج القائمة</i> : null}
            </motion.li>
          ))}
      </ul>
    </div>
  );
}
