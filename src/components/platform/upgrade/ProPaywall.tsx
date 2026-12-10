import { useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import {
  ChevronDown,
  Dumbbell,
  LoaderCircle,
  MessageCircle,
  Salad,
  Sparkles,
  Check,
  X,
} from "lucide-react";
import appLogo from "@/assets/app-logo.webp";
import { useWorkoutIdentity } from "@/hooks/useWorkoutIdentity";
import { SITE_WHATSAPP_URL } from "@/lib/site-legal";
import {
  PROMO_STATUS_MESSAGE,
  SUBSCRIPTION_PAYWALL_KEY,
  fetchSubscriptionPaywall,
  formatMoney,
  termTitle,
  trackSubscriptionEvent,
  type PaywallStory,
  type SubscriptionTermMonths,
  type SubscriptionTermQuote,
} from "@/lib/payments/subscription-api";
import { cn } from "@/lib/utils";

const FEATURE_ICONS: Record<string, ComponentType<{ className?: string }>> = {
  dumbbell: Dumbbell,
  salad: Salad,
  message: MessageCircle,
};

function termNote(term: SubscriptionTermQuote): string {
  if (term.bestValue) return "أفضل قيمة";
  if (term.recommended) return "موصى به";
  if (term.termMonths === 1) return "اشتراك شهري";
  return `${formatMoney(term.monthlyAmount, term.currency)} / شهر`;
}

/**
 * MAAKFIT PRO paywall (owner spec 2026-12-10): one membership, three durations, everything
 * on one 390×844 screen: brand · before/after stories · 3 key features (+ all, folded) ·
 * duration cards · promo code (folded) · sticky CTA. Amounts come only from the server.
 */
export function ProPaywall({
  surface = "DIRECT_UPGRADE",
  reason,
  onClose,
  variant = "sheet",
}: {
  surface?: string;
  reason?: string | null;
  onClose?: () => void;
  variant?: "sheet" | "page";
}) {
  const navigate = useNavigate();
  const identity = useWorkoutIdentity();
  const [code, setCode] = useState<string | null>(null);
  const [codeOpen, setCodeOpen] = useState(false);
  const [codeDraft, setCodeDraft] = useState("");
  const [featuresOpen, setFeaturesOpen] = useState(false);
  const [term, setTerm] = useState<SubscriptionTermMonths | null>(null);
  const viewedRef = useRef(false);

  const paywall = useQuery({
    queryKey: [...SUBSCRIPTION_PAYWALL_KEY, code ?? "", identity.gender ?? ""],
    queryFn: () => fetchSubscriptionPaywall({ code, gender: identity.gender }),
    staleTime: 60_000,
    placeholderData: (previous) => previous,
  });
  const data = paywall.data;

  useEffect(() => {
    if (viewedRef.current || !data) return;
    viewedRef.current = true;
    trackSubscriptionEvent("paywall_viewed", { surface });
  }, [data, surface]);

  // Default: the recommended duration (3 months), else the first one offered.
  useEffect(() => {
    if (term || !data?.terms.length) return;
    const fallback = data.terms.find((t) => t.recommended) ?? data.terms[0];
    setTerm(fallback.termMonths);
  }, [data, term]);

  // Promo code feedback once the server answered for this code.
  useEffect(() => {
    if (!code || paywall.isFetching || !data) return;
    trackSubscriptionEvent(data.codeStatus === "applied" ? "promo_applied" : "promo_rejected", {
      termMonths: term,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per server answer
  }, [code, paywall.isFetching]);

  const selected = useMemo(
    () => data?.terms.find((t) => t.termMonths === term) ?? null,
    [data, term],
  );

  const subscribe = () => {
    if (!selected) return;
    trackSubscriptionEvent("subscribe_clicked", { termMonths: selected.termMonths, surface });
    onClose?.();
    void navigate({
      to: "/app/subscribe",
      search: {
        term: selected.termMonths,
        code: data?.codeStatus === "applied" && code ? code : undefined,
      },
    });
  };

  const codeMessage = code && data?.codeStatus ? PROMO_STATUS_MESSAGE[data.codeStatus] : null;
  const codeOk = data?.codeStatus === "applied";

  return (
    <div
      dir="rtl"
      className={cn(
        "relative flex flex-col bg-background",
        variant === "sheet" ? "max-h-[92dvh] rounded-t-[28px]" : "min-h-[calc(100dvh-80px)]",
      )}
    >
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[132px] pt-2">
        {variant === "sheet" ? (
          <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-muted" />
        ) : null}

        {/* Brand + promise */}
        <header className="flex items-center gap-2.5">
          <img src={appLogo} alt="" width={36} height={24} className="h-6 w-auto" />
          <div className="min-w-0 flex-1">
            <p
              className="flex items-center gap-1.5 text-[15px] font-black tracking-wide text-foreground"
              dir="ltr"
            >
              <span>MAAKFIT</span>
              <span className="rounded-md bg-primary px-1.5 py-0.5 text-[10px] font-black text-primary-foreground">
                {data?.displayName ?? "PRO"}
              </span>
            </p>
            <p className="truncate text-[12px] font-bold text-muted-foreground">
              {reason?.trim() || data?.taglineAr || "كل ما تحتاجه لتحقيق هدفك"}
            </p>
          </div>
          {onClose ? (
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق"
              className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-muted text-foreground active:scale-95"
            >
              <X className="h-4 w-4" />
            </button>
          ) : null}
        </header>

        {paywall.isLoading && !data ? (
          <div className="flex h-72 items-center justify-center">
            <LoaderCircle className="h-6 w-6 animate-spin text-primary" />
          </div>
        ) : paywall.isError ? (
          <div className="py-10 text-center">
            <p className="text-[13px] font-bold text-foreground">تعذّر تحميل الاشتراك</p>
            <button
              type="button"
              onClick={() => void paywall.refetch()}
              className="mt-3 rounded-xl bg-primary px-4 py-2 text-[12px] font-black text-primary-foreground"
            >
              إعادة المحاولة
            </button>
          </div>
        ) : data ? (
          <>
            {data.stories.length ? <StoriesCarousel stories={data.stories} /> : null}

            {/* Three key features + the rest, folded */}
            <section className="mt-3">
              <div className="grid grid-cols-3 gap-2">
                {data.topFeatures.slice(0, 3).map((feature) => {
                  const Icon = FEATURE_ICONS[feature.icon] ?? Sparkles;
                  return (
                    <div
                      key={feature.label}
                      className="flex flex-col items-center gap-1 rounded-2xl bg-primary/[0.07] px-1 py-2.5 text-center"
                    >
                      <Icon className="h-5 w-5 text-primary" />
                      <span className="text-[11px] font-black leading-tight text-foreground">
                        {feature.label}
                      </span>
                    </div>
                  );
                })}
              </div>
              {data.allFeatures.length ? (
                <>
                  <button
                    type="button"
                    aria-expanded={featuresOpen}
                    onClick={() => {
                      if (!featuresOpen) trackSubscriptionEvent("features_expanded", { surface });
                      setFeaturesOpen((value) => !value);
                    }}
                    className="mx-auto mt-1.5 flex items-center gap-1 px-2 py-1 text-[11px] font-bold text-primary"
                  >
                    عرض جميع مميزات العضوية
                    <motion.span animate={{ rotate: featuresOpen ? 180 : 0 }} className="grid">
                      <ChevronDown className="h-3.5 w-3.5" />
                    </motion.span>
                  </button>
                  <AnimatePresence initial={false}>
                    {featuresOpen ? (
                      <motion.ul
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.25 }}
                        className="grid grid-cols-1 gap-1 overflow-hidden rounded-2xl bg-card px-3 py-2 ring-1 ring-border/60"
                      >
                        {data.allFeatures.map((item) => (
                          <li
                            key={item}
                            className="flex items-center gap-2 text-[12px] font-bold text-foreground"
                          >
                            <Check className="h-3.5 w-3.5 shrink-0 text-primary" strokeWidth={3} />
                            {item}
                          </li>
                        ))}
                      </motion.ul>
                    ) : null}
                  </AnimatePresence>
                </>
              ) : null}
            </section>

            {/* Durations */}
            <section className="mt-2">
              <h2 className="mb-1.5 text-[13px] font-black text-foreground">اختر مدة اشتراكك</h2>
              {data.terms.length === 0 ? (
                <p className="rounded-2xl bg-muted px-3 py-4 text-center text-[12px] font-bold text-muted-foreground">
                  الاشتراك غير متاح حالياً.
                </p>
              ) : (
                <div className="space-y-2" role="radiogroup" aria-label="مدة الاشتراك">
                  {data.terms.map((option) => {
                    const active = option.termMonths === term;
                    const discounted = option.finalAmount < option.baseAmount;
                    return (
                      <button
                        key={option.termMonths}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => {
                          setTerm(option.termMonths);
                          trackSubscriptionEvent("term_selected", {
                            termMonths: option.termMonths,
                            surface,
                          });
                        }}
                        className={cn(
                          "relative flex w-full items-center gap-3 rounded-2xl border-2 px-3 py-2.5 text-right transition-colors duration-150",
                          active ? "border-primary bg-primary/[0.08]" : "border-border/70 bg-card",
                        )}
                      >
                        <span
                          className={cn(
                            "grid h-5 w-5 shrink-0 place-items-center rounded-full border-2",
                            active ? "border-primary" : "border-border",
                          )}
                        >
                          {active ? <span className="h-2.5 w-2.5 rounded-full bg-primary" /> : null}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-1.5">
                            <span className="text-[14px] font-black text-foreground">
                              {termTitle(option.termMonths)}
                            </span>
                            {option.bestValue || option.recommended ? (
                              <span
                                className={cn(
                                  "rounded-full px-2 py-0.5 text-[9px] font-black",
                                  option.bestValue
                                    ? "bg-emerald-600 text-white"
                                    : "bg-primary text-primary-foreground",
                                )}
                              >
                                {option.bestValue ? "أفضل قيمة" : "موصى به"}
                              </span>
                            ) : null}
                          </span>
                          <span className="block text-[10px] font-bold text-muted-foreground">
                            {option.termMonths === 1
                              ? "اشتراك شهري"
                              : `${formatMoney(option.monthlyAmount, option.currency)} / شهر${option.savePct ? ` · وفّر ${option.savePct}%` : ""}`}
                          </span>
                        </span>
                        <span className="shrink-0 text-left" dir="ltr">
                          {discounted ? (
                            <s className="block text-[10px] font-bold text-muted-foreground">
                              {formatMoney(option.baseAmount, option.currency)}
                            </s>
                          ) : null}
                          <span className="text-[17px] font-black text-foreground tabular-nums">
                            {formatMoney(option.finalAmount, option.currency)}
                          </span>
                        </span>
                        <span className="sr-only">{termNote(option)}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Promo code, folded */}
            <section className="mt-1.5">
              {!codeOpen ? (
                <button
                  type="button"
                  onClick={() => setCodeOpen(true)}
                  className="px-1 py-1 text-[11px] font-bold text-muted-foreground underline-offset-2 hover:underline"
                >
                  {codeOk && code ? `كود الخصم: ${code.toUpperCase()} ✓` : "لديك كود خصم؟"}
                </button>
              ) : (
                <form
                  className="flex items-center gap-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const next = codeDraft.trim();
                    setCode(next ? next.toUpperCase() : null);
                  }}
                >
                  <input
                    value={codeDraft}
                    onChange={(event) => setCodeDraft(event.target.value)}
                    placeholder="أدخل الكود"
                    autoCapitalize="characters"
                    autoComplete="off"
                    className="h-10 min-w-0 flex-1 rounded-xl border border-border/70 bg-card px-3 text-[13px] font-bold uppercase text-foreground outline-none focus:border-primary"
                    dir="ltr"
                  />
                  <button
                    type="submit"
                    disabled={!codeDraft.trim() || paywall.isFetching}
                    className="h-10 rounded-xl bg-foreground px-4 text-[12px] font-black text-background disabled:opacity-40"
                  >
                    {paywall.isFetching && code ? (
                      <LoaderCircle className="h-4 w-4 animate-spin" />
                    ) : (
                      "تطبيق"
                    )}
                  </button>
                </form>
              )}
              {codeMessage ? (
                <p
                  className={cn(
                    "mt-1 px-1 text-[11px] font-bold",
                    codeOk ? "text-emerald-700" : "text-red-600",
                  )}
                >
                  {codeMessage}
                  {codeOk && selected?.discountAmount
                    ? ` — خصم ${formatMoney(selected.discountAmount, selected.currency)}`
                    : ""}
                </p>
              ) : null}
            </section>
          </>
        ) : null}
      </div>

      {/* Sticky CTA */}
      <div
        className={cn(
          "inset-x-0 bottom-0 z-20 border-t border-border/50 bg-background/95 px-4 pb-[calc(env(safe-area-inset-bottom)+10px)] pt-2.5 backdrop-blur-md",
          variant === "sheet" ? "absolute" : "fixed mx-auto max-w-[var(--platform-frame-w,430px)]",
        )}
      >
        {data && !data.acceptingPayments ? (
          <>
            <a
              href={SITE_WHATSAPP_URL}
              target="_blank"
              rel="noreferrer"
              className="flex h-12 w-full items-center justify-center rounded-2xl bg-primary text-[15px] font-black text-primary-foreground active:scale-[0.98]"
            >
              تواصل معنا للاشتراك
            </a>
            <p className="mt-1 text-center text-[10px] font-bold text-muted-foreground">
              الدفع داخل التطبيق يفتح قريباً
            </p>
          </>
        ) : (
          <>
            <button
              type="button"
              disabled={!selected}
              onClick={subscribe}
              className="flex h-12 w-full items-center justify-center rounded-2xl bg-primary text-[15px] font-black text-primary-foreground shadow-[0_12px_26px_-12px_rgba(238,118,32,0.7)] transition-transform active:scale-[0.98] disabled:opacity-50"
            >
              {selected ? `اشترك الآن — ${termTitle(selected.termMonths)}` : "اشترك الآن"}
            </button>
            <p className="mt-1 text-center text-[10px] font-bold text-muted-foreground">
              {data?.ctaNoteAr ?? "عضوية واحدة · جميع المميزات"}
            </p>
          </>
        )}
      </div>
    </div>
  );
}

/** Before (right) · result (middle) · after (left); swipe or tap the dots. ~128px high. */
function StoriesCarousel({ stories }: { stories: PaywallStory[] }) {
  const [index, setIndex] = useState(0);
  const reduceMotion = useReducedMotion();
  const story = stories[index % stories.length]!;

  useEffect(() => {
    if (stories.length < 2 || reduceMotion) return undefined;
    const id = window.setInterval(() => setIndex((value) => (value + 1) % stories.length), 5000);
    return () => window.clearInterval(id);
  }, [reduceMotion, stories.length]);

  return (
    <section className="mt-3" aria-label="قصص نجاح">
      <motion.div
        className="overflow-hidden rounded-2xl bg-card ring-1 ring-border/60"
        drag={stories.length > 1 ? "x" : false}
        dragConstraints={{ left: 0, right: 0 }}
        dragElastic={0.2}
        onDragEnd={(_, info) => {
          if (Math.abs(info.offset.x) < 40) return;
          // RTL: swipe left = next.
          setIndex(
            (value) => (value + (info.offset.x < 0 ? 1 : -1) + stories.length) % stories.length,
          );
        }}
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={story.id}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="grid h-[112px] grid-cols-[1fr_1.1fr_1fr]"
          >
            <figure className="relative overflow-hidden">
              <img
                src={story.beforeUrl}
                alt="قبل"
                loading="lazy"
                className="h-full w-full object-cover"
              />
              <figcaption className="absolute bottom-1 right-1 rounded bg-black/55 px-1.5 text-[9px] font-bold text-white">
                قبل
              </figcaption>
            </figure>
            <div className="flex flex-col items-center justify-center px-1.5 text-center">
              {story.firstName ? (
                <p className="text-[10px] font-bold text-muted-foreground">{story.firstName}</p>
              ) : null}
              <p className="text-[13px] font-black leading-tight text-primary">{story.resultAr}</p>
              {story.durationAr ? (
                <p className="mt-0.5 text-[10px] font-bold text-muted-foreground">
                  {story.durationAr}
                </p>
              ) : null}
            </div>
            <figure className="relative overflow-hidden">
              <img
                src={story.afterUrl}
                alt="بعد"
                loading="lazy"
                className="h-full w-full object-cover"
              />
              <figcaption className="absolute bottom-1 left-1 rounded bg-primary px-1.5 text-[9px] font-bold text-white">
                بعد
              </figcaption>
            </figure>
          </motion.div>
        </AnimatePresence>
      </motion.div>
      {stories.length > 1 ? (
        <div className="mt-1.5 flex justify-center gap-1">
          {stories.map((item, i) => (
            <button
              key={item.id}
              type="button"
              aria-label={`قصة ${i + 1}`}
              onClick={() => setIndex(i)}
              className={cn(
                "h-1.5 rounded-full transition-all",
                i === index ? "w-4 bg-primary" : "w-1.5 bg-border",
              )}
            />
          ))}
        </div>
      ) : null}
    </section>
  );
}
