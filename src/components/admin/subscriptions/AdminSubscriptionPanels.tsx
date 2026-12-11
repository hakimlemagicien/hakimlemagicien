import { useEffect, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, ImagePlus, LoaderCircle, Plus, Trash2 } from "lucide-react";
import { AdminStatusBadge } from "@/components/admin/AdminPage";
import { saveBasePrice } from "@/lib/admin/admin-command-center-api";
import {
  ADMIN_SUBSCRIPTION_CATALOG_KEY,
  deleteAdminStory,
  fetchAdminSubscriptionCatalog,
  fetchSubscriptionFunnel,
  saveAdminPaywallSettings,
  saveAdminStory,
  saveAdminTierSale,
  storyImageUrl,
  termTitle,
  uploadStoryImage,
  type AdminPaywallSettings,
  type AdminStory,
  type AdminTierSale,
} from "@/lib/payments/subscription-api";
import { paymentMethodLabel } from "@/lib/payments/manual-payments";

const TERMS = [1, 3, 6] as const;
const ICONS = [
  { value: "dumbbell", label: "تدريب" },
  { value: "salad", label: "تغذية" },
  { value: "message", label: "دردشة" },
  { value: "sparkles", label: "نجمة" },
];

function Pill({
  on,
  disabled,
  onClick,
  children,
}: {
  on: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={disabled}
      onClick={onClick}
      className={
        "inline-flex h-8 shrink-0 items-center rounded-full border px-3 text-[12px] font-black transition-colors disabled:opacity-50 " +
        (on ? "border-[#EE7620] bg-[#EE7620] text-white" : "border-black/15 bg-white text-black/70")
      }
    >
      {children}
    </button>
  );
}

function errorText(cause: unknown) {
  if (cause && typeof cause === "object" && "message" in cause)
    return String((cause as { message: unknown }).message);
  return "تعذر الحفظ";
}

/**
 * Subscription controls for the owner (2026-12-10), phone-first: memberships on sale,
 * paywall texts and features, before/after stories, and the conversion funnel.
 */
export function AdminSubscriptionPanels({ onPricesChanged }: { onPricesChanged: () => void }) {
  const queryClient = useQueryClient();
  const catalog = useQuery({
    queryKey: ADMIN_SUBSCRIPTION_CATALOG_KEY,
    queryFn: fetchAdminSubscriptionCatalog,
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      await queryClient.invalidateQueries({ queryKey: ADMIN_SUBSCRIPTION_CATALOG_KEY });
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  if (catalog.isLoading) {
    return (
      <section className="cc-command-section">
        <LoaderCircle className="mx-auto h-5 w-5 animate-spin" />
      </section>
    );
  }
  if (catalog.isError || !catalog.data) {
    return (
      <section className="cc-command-section">
        <p className="cc-muted">
          تعذر تحميل إعدادات الاشتراك (طبّق migration الاشتراك على هذه البيئة).
        </p>
      </section>
    );
  }

  return (
    <>
      {error ? (
        <p className="cc-muted" style={{ color: "#B91C1C" }} role="alert">
          {error}
        </p>
      ) : null}
      <TiersSection
        tiers={catalog.data.tiers}
        busy={busy}
        run={run}
        onPricesChanged={onPricesChanged}
      />
      <PaywallSection settings={catalog.data.paywall} busy={busy} run={run} />
      <StoriesSection stories={catalog.data.stories} busy={busy} run={run} />
      <FunnelSection />
    </>
  );
}

// ---------------------------------------------------------------------------------------

function TiersSection({
  tiers,
  busy,
  run,
  onPricesChanged,
}: {
  tiers: AdminTierSale[];
  busy: boolean;
  run: (action: () => Promise<unknown>) => Promise<void>;
  onPricesChanged: () => void;
}) {
  const [price, setPrice] = useState({ plan: "premium", term: "1", amount: "", currency: "USD" });

  return (
    <section className="cc-command-section">
      <div className="cc-command-section__head">
        <div>
          <h2>العضويات المعروضة للبيع</h2>
          <p>الإطلاق: PRO فقط بجميع المميزات. BASIC وVIP محفوظتان ويمكن إعادتهما من هنا.</p>
        </div>
        <a className="cc-btn cc-btn--compact" href="/app/upgrade" target="_blank" rel="noreferrer">
          <Eye size={14} aria-hidden /> معاينة الواجهة
        </a>
      </div>
      <div className="space-y-2.5">
        {tiers.map((tier) => {
          const onSale = tier.forSale && tier.visible;
          return (
            <article key={tier.tier} className="rounded-2xl border border-black/10 bg-white p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[15px] font-black">{tier.displayName}</p>
                  <p className="text-[11px] text-black/55">
                    {tier.activeMembers} مشترك نشط · الدردشة مع الكوتش:{" "}
                    {tier.features.coach_chat ? "نعم" : "لا"}
                  </p>
                </div>
                <Pill
                  on={onSale}
                  disabled={busy}
                  onClick={() => {
                    const next = !onSale;
                    if (
                      next &&
                      tier.tier !== "premium" &&
                      !window.confirm(`إعادة عرض ${tier.displayName} للبيع؟ ستظهر للعملاء الجدد.`)
                    )
                      return;
                    if (
                      !next &&
                      tier.tier === "premium" &&
                      !window.confirm("إيقاف بيع PRO؟ لن يتمكن العملاء الجدد من الاشتراك.")
                    )
                      return;
                    void run(() =>
                      saveAdminTierSale({ tier: tier.tier, for_sale: next, visible: next }),
                    );
                  }}
                >
                  {onSale ? "معروضة للبيع" : "مخفية"}
                </Pill>
              </div>
              <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-bold text-black/55">المدد:</span>
                {TERMS.map((term) => (
                  <Pill
                    key={term}
                    on={tier.saleTerms.includes(term)}
                    disabled={busy}
                    onClick={() => {
                      const next = tier.saleTerms.includes(term)
                        ? tier.saleTerms.filter((item) => item !== term)
                        : [...tier.saleTerms, term];
                      if (!next.length) return;
                      void run(() => saveAdminTierSale({ tier: tier.tier, sale_terms: next }));
                    }}
                  >
                    {termTitle(term)}
                  </Pill>
                ))}
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <label className="text-[11px] font-bold text-black/55">
                  الموصى به
                  <select
                    className="mt-1 h-9 w-full rounded-xl border border-black/15 bg-white px-2 text-[12px] font-bold text-black"
                    value={tier.recommendedTerm ?? ""}
                    disabled={busy}
                    onChange={(event) =>
                      void run(() =>
                        saveAdminTierSale({
                          tier: tier.tier,
                          recommended_term: event.target.value || null,
                        }),
                      )
                    }
                  >
                    <option value="">—</option>
                    {tier.saleTerms.map((term) => (
                      <option key={term} value={term}>
                        {termTitle(term)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-[11px] font-bold text-black/55">
                  أفضل قيمة
                  <select
                    className="mt-1 h-9 w-full rounded-xl border border-black/15 bg-white px-2 text-[12px] font-bold text-black"
                    value={tier.bestValueTerm ?? ""}
                    disabled={busy}
                    onChange={(event) =>
                      void run(() =>
                        saveAdminTierSale({
                          tier: tier.tier,
                          best_value_term: event.target.value || null,
                        }),
                      )
                    }
                  >
                    <option value="">تلقائي حسب الأسعار</option>
                    {tier.saleTerms.map((term) => (
                      <option key={term} value={term}>
                        {termTitle(term)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </article>
          );
        })}
      </div>

      <form
        className="mt-3 grid grid-cols-2 gap-2 rounded-2xl border border-dashed border-black/20 p-3"
        onSubmit={(event) => {
          event.preventDefault();
          const amount = Number(price.amount);
          if (!Number.isFinite(amount) || amount <= 0) return;
          if (
            !window.confirm(
              `نشر سعر ${price.plan === "premium" ? "PRO" : price.plan.toUpperCase()} لمدة ${termTitle(Number(price.term))}: ${amount} ${price.currency}؟`,
            )
          )
            return;
          void run(async () => {
            await saveBasePrice({
              plan: price.plan,
              term_months: Number(price.term),
              amount,
              status: "published",
              currency: price.currency,
            });
            setPrice({ ...price, amount: "" });
            onPricesChanged();
          });
        }}
      >
        <strong className="col-span-2 text-[13px]">إضافة أو تحديث سعر مدة</strong>
        <select
          className="h-10 rounded-xl border border-black/15 bg-white px-2 text-[13px] font-bold"
          value={price.plan}
          onChange={(e) => setPrice({ ...price, plan: e.target.value })}
        >
          <option value="premium">PRO</option>
          <option value="essential">BASIC</option>
          <option value="vip">VIP</option>
        </select>
        <select
          className="h-10 rounded-xl border border-black/15 bg-white px-2 text-[13px] font-bold"
          value={price.term}
          onChange={(e) => setPrice({ ...price, term: e.target.value })}
        >
          {TERMS.map((term) => (
            <option key={term} value={term}>
              {termTitle(term)}
            </option>
          ))}
        </select>
        <input
          inputMode="decimal"
          placeholder="السعر"
          value={price.amount}
          onChange={(e) => setPrice({ ...price, amount: e.target.value })}
          className="h-10 rounded-xl border border-black/15 bg-white px-3 text-[13px] font-bold"
        />
        <input
          value={price.currency}
          maxLength={3}
          onChange={(e) => setPrice({ ...price, currency: e.target.value.toUpperCase() })}
          className="h-10 rounded-xl border border-black/15 bg-white px-3 text-[13px] font-bold uppercase"
          aria-label="العملة"
        />
        <button
          type="submit"
          className="cc-btn cc-btn--primary cc-btn--compact"
          disabled={busy || !price.amount}
        >
          نشر السعر
        </button>
      </form>
    </section>
  );
}

// ---------------------------------------------------------------------------------------

function PaywallSection({
  settings,
  busy,
  run,
}: {
  settings: AdminPaywallSettings;
  busy: boolean;
  run: (action: () => Promise<unknown>) => Promise<void>;
}) {
  const [form, setForm] = useState(() => ({
    tagline_ar: settings.tagline_ar,
    cta_note_ar: settings.cta_note_ar,
    top_features: settings.top_features.slice(0, 3),
    all_features: settings.all_features.join("\n"),
  }));
  useEffect(() => {
    setForm({
      tagline_ar: settings.tagline_ar,
      cta_note_ar: settings.cta_note_ar,
      top_features: settings.top_features.slice(0, 3),
      all_features: settings.all_features.join("\n"),
    });
  }, [settings]);

  return (
    <section className="cc-command-section">
      <div className="cc-command-section__head">
        <div>
          <h2>محتوى واجهة الاشتراك</h2>
          <p>العبارة، أهم 3 مميزات (من اليمين لليسار)، وباقي المميزات (سطر لكل ميزة).</p>
        </div>
      </div>
      <div className="cc-form-grid" style={{ display: "grid", gap: 8 }}>
        <label>
          العبارة التسويقية
          <input
            value={form.tagline_ar}
            maxLength={60}
            onChange={(e) => setForm({ ...form, tagline_ar: e.target.value })}
          />
        </label>
        <label>
          تحت زر الاشتراك
          <input
            value={form.cta_note_ar}
            maxLength={60}
            onChange={(e) => setForm({ ...form, cta_note_ar: e.target.value })}
          />
        </label>
        {form.top_features.map((feature, index) => (
          <div key={index} style={{ display: "flex", gap: 6 }}>
            <select
              value={feature.icon}
              onChange={(e) => {
                const next = [...form.top_features];
                next[index] = { ...feature, icon: e.target.value };
                setForm({ ...form, top_features: next });
              }}
            >
              {ICONS.map((icon) => (
                <option key={icon.value} value={icon.value}>
                  {icon.label}
                </option>
              ))}
            </select>
            <input
              value={feature.label}
              maxLength={24}
              onChange={(e) => {
                const next = [...form.top_features];
                next[index] = { ...feature, label: e.target.value };
                setForm({ ...form, top_features: next });
              }}
              style={{ flex: 1 }}
            />
          </div>
        ))}
        <label>
          جميع المميزات
          <textarea
            className="mt-1 w-full rounded-xl border border-black/15 bg-white p-3 text-right text-[13px] leading-relaxed"
            rows={7}
            value={form.all_features}
            onChange={(e) => setForm({ ...form, all_features: e.target.value })}
          />
        </label>
        <button
          type="button"
          className="cc-btn cc-btn--primary"
          disabled={busy}
          onClick={() =>
            void run(() =>
              saveAdminPaywallSettings({
                tagline_ar: form.tagline_ar,
                cta_note_ar: form.cta_note_ar,
                top_features: form.top_features,
                all_features: form.all_features
                  .split("\n")
                  .map((line) => line.trim())
                  .filter(Boolean),
              }),
            )
          }
        >
          حفظ المحتوى
        </button>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------------------

const EMPTY_STORY: Partial<AdminStory> = {
  audience_gender: "male",
  first_name: "",
  before_path: "",
  after_path: "",
  result_ar: "",
  duration_ar: "",
  consent_confirmed: false,
  is_active: false,
  sort_order: 100,
};

function StoriesSection({
  stories,
  busy,
  run,
}: {
  stories: AdminStory[];
  busy: boolean;
  run: (action: () => Promise<unknown>) => Promise<void>;
}) {
  const [editing, setEditing] = useState<Partial<AdminStory> | null>(null);
  const [uploading, setUploading] = useState<"before" | "after" | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const upload = async (side: "before" | "after", file: File | undefined) => {
    if (!file || !editing) return;
    setUploading(side);
    setUploadError(null);
    try {
      const path = await uploadStoryImage(file);
      setEditing((current) => (current ? { ...current, [`${side}_path`]: path } : current));
    } catch (cause) {
      setUploadError(errorText(cause));
    } finally {
      setUploading(null);
    }
  };

  const ready =
    editing &&
    editing.before_path &&
    editing.after_path &&
    (editing.result_ar ?? "").trim().length >= 2;

  return (
    <section className="cc-command-section">
      <div className="cc-command-section__head">
        <div>
          <h2>قصص النجاح (قبل / بعد)</h2>
          <p>نتائج حقيقية فقط وبموافقة أصحابها. تظهر للرجال أو للنساء حسب الاختيار.</p>
        </div>
        <button
          type="button"
          className="cc-btn cc-btn--compact"
          onClick={() => setEditing({ ...EMPTY_STORY })}
        >
          <Plus size={14} aria-hidden /> قصة جديدة
        </button>
      </div>

      <div className="cc-compact-list">
        {stories.length === 0 ? (
          <p className="cc-muted">لا توجد قصص بعد — القسم لا يظهر للعميل حتى تضيف قصة مفعّلة.</p>
        ) : null}
        {stories.map((story) => (
          <article key={story.id} className="cc-compact-row">
            <img
              src={storyImageUrl(story.before_path)}
              alt=""
              width={44}
              height={44}
              style={{ objectFit: "cover", borderRadius: 8 }}
            />
            <img
              src={storyImageUrl(story.after_path)}
              alt=""
              width={44}
              height={44}
              style={{ objectFit: "cover", borderRadius: 8 }}
            />
            <div className="cc-compact-row__main">
              <strong>{story.result_ar}</strong>
              <small>
                {story.audience_gender === "female" ? "للنساء" : "للرجال"} · ترتيب{" "}
                {story.sort_order}
                {story.duration_ar ? ` · ${story.duration_ar}` : ""}
              </small>
            </div>
            <div className="cc-rule-card__actions">
              <AdminStatusBadge tone={story.is_active ? "success" : "inactive"}>
                {story.is_active ? "ظاهرة" : "مخفية"}
              </AdminStatusBadge>
              <button
                type="button"
                className="cc-btn cc-btn--compact"
                onClick={() => setEditing(story)}
              >
                تعديل
              </button>
              <button
                type="button"
                className="cc-btn cc-btn--compact"
                aria-label="حذف"
                disabled={busy}
                onClick={() => {
                  if (window.confirm("حذف هذه القصة؟")) void run(() => deleteAdminStory(story.id));
                }}
              >
                <Trash2 size={14} />
              </button>
            </div>
          </article>
        ))}
      </div>

      {editing ? (
        <div className="cc-form-grid" style={{ display: "grid", gap: 8, marginTop: 12 }}>
          <strong>{editing.id ? "تعديل القصة" : "قصة جديدة"}</strong>
          <div style={{ display: "flex", gap: 8 }}>
            {(["before", "after"] as const).map((side) => {
              const path = editing[`${side}_path`];
              return (
                <label
                  key={side}
                  className="cc-btn"
                  style={{ flex: 1, flexDirection: "column", minHeight: 96 }}
                >
                  {path ? (
                    <img
                      src={storyImageUrl(path)}
                      alt=""
                      style={{ width: "100%", height: 80, objectFit: "cover", borderRadius: 8 }}
                    />
                  ) : uploading === side ? (
                    <LoaderCircle className="h-5 w-5 animate-spin" />
                  ) : (
                    <ImagePlus size={20} />
                  )}
                  {side === "before" ? "صورة قبل" : "صورة بعد"}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    hidden
                    onChange={(e) => void upload(side, e.target.files?.[0])}
                  />
                </label>
              );
            })}
          </div>
          {uploadError ? (
            <p className="cc-muted" style={{ color: "#B91C1C" }}>
              {uploadError}
            </p>
          ) : null}
          <label>
            النتيجة (مختصرة)
            <input
              value={editing.result_ar ?? ""}
              maxLength={60}
              placeholder="مثال: −12 كغ"
              onChange={(e) => setEditing({ ...editing, result_ar: e.target.value })}
            />
          </label>
          <label>
            مدة التحول
            <input
              value={editing.duration_ar ?? ""}
              maxLength={40}
              placeholder="مثال: خلال 4 أشهر"
              onChange={(e) => setEditing({ ...editing, duration_ar: e.target.value })}
            />
          </label>
          <label>
            الاسم الأول (اختياري)
            <input
              value={editing.first_name ?? ""}
              maxLength={30}
              onChange={(e) => setEditing({ ...editing, first_name: e.target.value })}
            />
          </label>
          <label>
            تظهر لـ{" "}
            <select
              value={editing.audience_gender ?? "male"}
              onChange={(e) =>
                setEditing({ ...editing, audience_gender: e.target.value as "male" | "female" })
              }
            >
              <option value="male">الرجال</option>
              <option value="female">النساء</option>
            </select>
          </label>
          <label>
            الترتيب
            <input
              inputMode="numeric"
              value={String(editing.sort_order ?? 100)}
              onChange={(e) =>
                setEditing({ ...editing, sort_order: Number(e.target.value) || 100 })
              }
            />
          </label>
          <label className="cc-check">
            <input
              type="checkbox"
              checked={Boolean(editing.consent_confirmed)}
              onChange={(e) =>
                setEditing({
                  ...editing,
                  consent_confirmed: e.target.checked,
                  is_active: e.target.checked ? editing.is_active : false,
                })
              }
            />{" "}
            لدي موافقة صاحب الصور على النشر
          </label>
          <label className="cc-check">
            <input
              type="checkbox"
              disabled={!editing.consent_confirmed}
              checked={Boolean(editing.is_active)}
              onChange={(e) => setEditing({ ...editing, is_active: e.target.checked })}
            />{" "}
            إظهار في واجهة الاشتراك
          </label>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className="cc-btn" onClick={() => setEditing(null)}>
              إلغاء
            </button>
            <button
              type="button"
              className="cc-btn cc-btn--primary"
              disabled={busy || !ready}
              onClick={() =>
                void run(async () => {
                  await saveAdminStory(editing);
                  setEditing(null);
                })
              }
            >
              حفظ القصة
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}

// ---------------------------------------------------------------------------------------

function FunnelSection() {
  const [days, setDays] = useState(30);
  const funnel = useQuery({
    queryKey: ["admin", "subscription-funnel", days],
    queryFn: () => fetchSubscriptionFunnel(days),
    staleTime: 60_000,
  });
  const steps = funnel.data?.steps ?? [];
  const first = steps[0]?.users ?? 0;
  const last = steps.at(-1)?.users ?? 0;
  let biggestDrop: { from: string; to: string; lost: number } | null = null;
  for (let i = 1; i < steps.length; i += 1) {
    const lost = steps[i - 1]!.users - steps[i]!.users;
    if (lost > 0 && (!biggestDrop || lost > biggestDrop.lost)) {
      biggestDrop = { from: steps[i - 1]!.label, to: steps[i]!.label, lost };
    }
  }

  return (
    <section className="cc-command-section">
      <div className="cc-command-section__head">
        <div>
          <h2>مسار التحويل</h2>
          <p>عدد العملاء في كل مرحلة (بدون بيانات شخصية أو مالية).</p>
        </div>
        <select value={days} onChange={(e) => setDays(Number(e.target.value))}>
          <option value={7}>7 أيام</option>
          <option value={30}>30 يوماً</option>
          <option value={90}>90 يوماً</option>
        </select>
      </div>
      {funnel.isLoading ? (
        <LoaderCircle className="mx-auto h-5 w-5 animate-spin" />
      ) : funnel.isError ? (
        <p className="cc-muted">تعذر تحميل المسار.</p>
      ) : (
        <>
          <div className="cc-compact-list">
            {steps.map((step) => (
              <article key={step.key} className="cc-compact-row">
                <div className="cc-compact-row__main">
                  <strong>{step.label}</strong>
                  <div style={{ height: 6, borderRadius: 4, background: "#EEE", marginTop: 4 }}>
                    <div
                      style={{
                        height: 6,
                        borderRadius: 4,
                        background: "#EE7620",
                        width: `${first ? Math.max(2, Math.round((step.users / first) * 100)) : 0}%`,
                      }}
                    />
                  </div>
                </div>
                <strong>{step.users}</strong>
              </article>
            ))}
          </div>
          <div className="cc-command-metrics" style={{ marginTop: 10 }}>
            <article>
              <span>معدل التحويل</span>
              <strong>{first ? `${Math.round((last / first) * 1000) / 10}%` : "—"}</strong>
            </article>
            <article>
              <span>أكثر مدة</span>
              <strong>{funnel.data?.topTerm ? termTitle(funnel.data.topTerm) : "—"}</strong>
            </article>
            <article>
              <span>أكثر وسيلة دفع</span>
              <strong>
                {funnel.data?.topMethod ? paymentMethodLabel(funnel.data.topMethod) : "—"}
              </strong>
            </article>
          </div>
          {biggestDrop ? (
            <p className="cc-muted" style={{ marginTop: 8 }}>
              أكبر مغادرة: بين «{biggestDrop.from}» و«{biggestDrop.to}» ({biggestDrop.lost} عميل).
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}
