import { useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import {
  BookOpen,
  Check,
  ChevronDown,
  Crown,
  Dumbbell,
  Gift,
  LifeBuoy,
  LineChart,
  LoaderCircle,
  MessageCircle,
  Repeat2,
  Salad,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Ticket,
  UserCheck,
  X,
} from "lucide-react";
import { PROFILE_TRAINING_KEY } from "@/hooks/useProfileExperience";
import { useWorkoutIdentity } from "@/hooks/useWorkoutIdentity";
import { fetchMyTrainingProfile } from "@/lib/platform/profile-api";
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
} from "@/lib/payments/subscription-api";
import { cn } from "@/lib/utils";
import { buildJourneyCard, type JourneyCard } from "./paywall-persona";

const TOP_ICONS: Record<string, ComponentType<{ className?: string }>> = {
  dumbbell: Dumbbell,
  salad: Salad,
  message: MessageCircle,
  sparkles: Sparkles,
};

/** An icon for each admin-written feature line, picked from its words. */
function featureIcon(label: string): ComponentType<{ className?: string }> {
  if (/دردشة|محادثة/.test(label)) return MessageCircle;
  if (/متابعة/.test(label)) return UserCheck;
  if (/استبدال/.test(label)) return Repeat2;
  if (/تعديل/.test(label)) return SlidersHorizontal;
  if (/تغذية|وجبات|غذائي/.test(label)) return Salad;
  if (/مكتبة/.test(label)) return BookOpen;
  if (/تتبع|تطور|نتائج|أداء/.test(label)) return LineChart;
  if (/دعم|مساعدة/.test(label)) return LifeBuoy;
  if (/تدريب|تمارين/.test(label)) return Dumbbell;
  return Sparkles;
}

function useCountdown(until: string | null) {
  const [now, setNow] = useState(() => Date.now());
  const end = until ? Date.parse(until) : NaN;
  const active = Number.isFinite(end) && end > now;
  useEffect(() => {
    if (!active) return undefined;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [active]);
  if (!active) return null;
  const left = Math.floor((end - now) / 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(Math.floor(left / 3600))}:${pad(Math.floor((left % 3600) / 60))}:${pad(left % 60)}`;
}

/**
 * MAAKFIT PRO paywall (owner design 2026-12-10). One membership, three durations, on one phone
 * screen: crown + brand · journey / success stories · 3 key features (+ all, folded) · durations ·
 * promo code (folded) · sticky CTA. Conversion helpers are all real: the client's own journey
 * (labelled as an illustration), the welcome-offer countdown from its true end time, the real
 * daily cost and the no-auto-renewal promise. Amounts come only from the server.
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
  const reduceMotion = useReducedMotion();
  const identity = useWorkoutIdentity();
  const training = useQuery({
    queryKey: PROFILE_TRAINING_KEY,
    queryFn: fetchMyTrainingProfile,
    staleTime: 60_000,
  });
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
  const countdown = useCountdown(data?.offerExpiresAt ?? null);

  const journey = useMemo<JourneyCard | null>(() => {
    const answers = training.data?.answers;
    if (!answers) return null;
    return buildJourneyCard({
      gender: identity.gender,
      goalId: identity.goalId,
      bodyType: answers.bodyType ?? null,
      weightKg: answers.weightKg ?? null,
      targetWeightKg: answers.targetWeightKg ?? null,
    });
  }, [identity.gender, identity.goalId, training.data]);

  useEffect(() => {
    if (viewedRef.current || !data) return;
    viewedRef.current = true;
    trackSubscriptionEvent("paywall_viewed", { surface });
  }, [data, surface]);

  useEffect(() => {
    if (term || !data?.terms.length) return;
    setTerm((data.terms.find((t) => t.recommended) ?? data.terms[0])!.termMonths);
  }, [data, term]);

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
  const perDay = selected ? selected.finalAmount / (selected.termMonths * 30) : null;
  const codeOk = data?.codeStatus === "applied";
  const codeMessage = code && data?.codeStatus ? PROMO_STATUS_MESSAGE[data.codeStatus] : null;

  const subscribe = () => {
    if (!selected) return;
    trackSubscriptionEvent("subscribe_clicked", { termMonths: selected.termMonths, surface });
    onClose?.();
    void navigate({
      to: "/app/subscribe",
      search: { term: selected.termMonths, code: codeOk && code ? code : undefined },
    });
  };

  return (
    <div
      dir="rtl"
      className={cn(
        "relative flex flex-col overflow-hidden bg-background",
        variant === "sheet" ? "max-h-[96dvh] rounded-t-[30px]" : "min-h-[100dvh]",
      )}
    >
      {/* Warm premium glow behind the crown */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-56"
        style={{
          background:
            "radial-gradient(120% 70% at 50% 0%, rgba(238,118,32,0.22) 0%, rgba(238,118,32,0.08) 45%, transparent 75%)",
        }}
      />

      <div className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[118px] pt-2">
        {variant === "sheet" ? (
          <div className="mx-auto mb-1 h-1 w-10 rounded-full bg-foreground/15" />
        ) : null}
        {onClose ? (
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="absolute left-3 top-3 z-10 grid h-9 w-9 place-items-center rounded-full bg-card/80 text-foreground shadow-sm ring-1 ring-border/60 backdrop-blur active:scale-95"
          >
            <X className="h-4 w-4" />
          </button>
        ) : null}

        {/* Crown + brand */}
        <header className="flex flex-col items-center pt-1 text-center">
          <motion.span
            className="grid h-9 w-9 place-items-center"
            animate={reduceMotion ? undefined : { y: [0, -3, 0] }}
            transition={{ duration: 2.6, repeat: Infinity, ease: "easeInOut" }}
          >
            <Crown
              className="h-8 w-8 fill-[#F6B04A] text-[#E7891C] drop-shadow-[0_4px_10px_rgba(238,118,32,0.45)]"
              strokeWidth={1.6}
            />
          </motion.span>
          <p className="mt-0.5 flex items-center gap-2" dir="ltr">
            <span className="text-[30px] font-black leading-none tracking-[0.06em] text-foreground">
              MAAKFIT
            </span>
            <span className="relative overflow-hidden rounded-xl bg-gradient-to-l from-[#F59A3C] to-[#E26A12] px-2.5 py-1 text-[17px] font-black leading-none text-white shadow-[0_8px_20px_-8px_rgba(226,106,18,0.8)]">
              {data?.displayName ?? "PRO"}
              {reduceMotion ? null : (
                <motion.span
                  aria-hidden
                  className="absolute inset-y-0 -left-1/2 w-1/2 bg-gradient-to-r from-transparent via-white/45 to-transparent"
                  animate={{ x: ["0%", "320%"] }}
                  transition={{ duration: 2.4, repeat: Infinity, repeatDelay: 1.6 }}
                />
              )}
            </span>
          </p>
          <p className="mt-1.5 text-[14px] font-bold text-foreground/80">
            {reason?.trim() && reason.length <= 42
              ? reason
              : (data?.taglineAr ?? "كل ما تحتاجه لتحقيق هدفك")}
          </p>
          {countdown ? (
            <motion.p
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              className="mt-1.5 inline-flex items-center gap-1.5 rounded-full bg-primary/12 px-3 py-1 text-[11px] font-black text-primary"
            >
              <Gift className="h-3.5 w-3.5" />
              عرض الترحيب ينتهي خلال
              <span className="tabular-nums" dir="ltr">
                {countdown}
              </span>
            </motion.p>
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
            <StoriesCarousel journey={journey} stories={data.stories} name={identity.name} />

            {/* Three key features + all of them, folded */}
            <section className="mt-3">
              <div className="grid grid-cols-3 gap-1">
                {data.topFeatures.slice(0, 3).map((feature, index) => {
                  const Icon = TOP_ICONS[feature.icon] ?? featureIcon(feature.label);
                  return (
                    <motion.div
                      key={feature.label}
                      initial={reduceMotion ? false : { opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: 0.08 * index }}
                      className="flex flex-col items-center gap-1.5 text-center"
                    >
                      <span className="grid h-11 w-11 place-items-center rounded-2xl bg-gradient-to-br from-primary/20 to-primary/5 text-primary ring-1 ring-primary/15">
                        <Icon className="h-5 w-5" />
                      </span>
                      <span className="text-[12px] font-black leading-tight text-foreground">
                        {feature.label}
                      </span>
                    </motion.div>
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
                    className="mx-auto mt-2 flex items-center gap-1 px-2 py-1 text-[12px] font-black text-primary"
                  >
                    {featuresOpen ? "إخفاء المميزات" : "عرض جميع مميزات العضوية"}
                    <motion.span animate={{ rotate: featuresOpen ? 180 : 0 }} className="grid">
                      <ChevronDown className="h-4 w-4" />
                    </motion.span>
                  </button>
                  <AnimatePresence initial={false}>
                    {featuresOpen ? (
                      <motion.ul
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                        className="grid grid-cols-2 gap-1.5 overflow-hidden"
                      >
                        {data.allFeatures.map((item) => {
                          const Icon = featureIcon(item);
                          return (
                            <li
                              key={item}
                              className="flex items-center gap-2 rounded-2xl bg-card px-2.5 py-2 text-[11px] font-bold leading-snug text-foreground ring-1 ring-border/60"
                            >
                              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                                <Icon className="h-3.5 w-3.5" />
                              </span>
                              {item}
                            </li>
                          );
                        })}
                      </motion.ul>
                    ) : null}
                  </AnimatePresence>
                </>
              ) : null}
            </section>

            {/* Durations */}
            <section className="mt-2 border-t border-border/60 pt-2.5">
              <h2 className="mb-2 text-[15px] font-black text-foreground">اختر مدة اشتراكك</h2>
              {data.terms.length === 0 ? (
                <p className="rounded-2xl bg-muted px-3 py-4 text-center text-[12px] font-bold text-muted-foreground">
                  الاشتراك غير متاح حالياً.
                </p>
              ) : (
                <div className="space-y-2" role="radiogroup" aria-label="مدة الاشتراك">
                  {data.terms.map((option) => {
                    const active = option.termMonths === term;
                    const discounted = option.finalAmount < option.baseAmount;
                    const note = option.bestValue
                      ? "أفضل قيمة"
                      : option.recommended
                        ? "موصى به"
                        : option.termMonths === 1
                          ? "اشتراك شهري"
                          : null;
                    return (
                      <motion.button
                        key={option.termMonths}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        whileTap={reduceMotion ? undefined : { scale: 0.985 }}
                        onClick={() => {
                          setTerm(option.termMonths);
                          trackSubscriptionEvent("term_selected", {
                            termMonths: option.termMonths,
                            surface,
                          });
                        }}
                        className={cn(
                          "relative flex w-full items-center gap-3 rounded-2xl border-2 px-3.5 py-2 text-right transition-colors duration-200",
                          active
                            ? "border-primary bg-primary/[0.07] shadow-[0_10px_24px_-16px_rgba(238,118,32,0.8)]"
                            : "border-border/70 bg-card",
                        )}
                      >
                        <span
                          className={cn(
                            "grid h-6 w-6 shrink-0 place-items-center rounded-full transition-colors",
                            active ? "bg-primary text-white" : "bg-muted ring-1 ring-border",
                          )}
                        >
                          {active ? <Check className="h-3.5 w-3.5" strokeWidth={3.2} /> : null}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[16px] font-black leading-tight text-foreground">
                            {termTitle(option.termMonths)}
                          </span>
                          {note ? (
                            <span
                              className={cn(
                                "text-[11px] font-black",
                                option.bestValue || option.recommended
                                  ? "text-primary"
                                  : "text-muted-foreground",
                              )}
                            >
                              {note}
                            </span>
                          ) : null}
                          {option.savePct ? (
                            <span className="ms-1.5 rounded-full bg-emerald-600/10 px-1.5 py-0.5 text-[10px] font-black text-emerald-700">
                              وفّر {option.savePct}%
                            </span>
                          ) : null}
                        </span>
                        <span className="shrink-0 text-left" dir="ltr">
                          {discounted ? (
                            <s className="block text-[10px] font-bold text-muted-foreground">
                              {formatMoney(option.baseAmount, option.currency)}
                            </s>
                          ) : null}
                          <span
                            className={cn(
                              "block text-[19px] font-black tabular-nums",
                              active ? "text-primary" : "text-foreground",
                            )}
                          >
                            {formatMoney(option.finalAmount, option.currency)}
                          </span>
                          {option.termMonths > 1 ? (
                            <span className="block text-[10px] font-bold text-muted-foreground">
                              {formatMoney(option.monthlyAmount, option.currency)} / شهر
                            </span>
                          ) : null}
                        </span>
                      </motion.button>
                    );
                  })}
                </div>
              )}
              {perDay && selected ? (
                <p className="mt-1.5 text-center text-[11px] font-bold text-muted-foreground">
                  أي حوالي{" "}
                  <span className="font-black text-foreground" dir="ltr">
                    {formatMoney(Math.round(perDay * 100) / 100, selected.currency)}
                  </span>{" "}
                  في اليوم لمدربك وبرنامجك وتغذيتك
                </p>
              ) : null}
            </section>

            {/* Promo code, folded */}
            <section className="mt-1">
              {!codeOpen ? (
                <button
                  type="button"
                  onClick={() => setCodeOpen(true)}
                  className="inline-flex items-center gap-1.5 px-1 py-1 text-[12px] font-bold text-foreground/70"
                >
                  <Ticket className="h-4 w-4 text-primary" />
                  {codeOk && code ? `كود الخصم ${code} مطبّق ✓` : "لديك كود خصم؟"}
                  <ChevronDown className="h-3.5 w-3.5" />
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
                    className="h-11 min-w-0 flex-1 rounded-xl border border-border/70 bg-card px-3 text-[14px] font-bold uppercase text-foreground outline-none focus:border-primary"
                    dir="ltr"
                  />
                  <button
                    type="submit"
                    disabled={!codeDraft.trim() || paywall.isFetching}
                    className="h-11 rounded-xl bg-foreground px-4 text-[13px] font-black text-background disabled:opacity-40"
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
          "inset-x-0 bottom-0 z-20 bg-gradient-to-t from-background via-background to-background/85 px-4 pb-[calc(env(safe-area-inset-bottom)+10px)] pt-3",
          variant === "sheet" ? "absolute" : "fixed mx-auto max-w-[var(--platform-frame-w,430px)]",
        )}
      >
        {data && !data.acceptingPayments ? (
          <>
            <a
              href={SITE_WHATSAPP_URL}
              target="_blank"
              rel="noreferrer"
              className="flex h-14 w-full items-center justify-center rounded-2xl bg-primary text-[16px] font-black text-primary-foreground active:scale-[0.98]"
            >
              تواصل معنا للاشتراك
            </a>
            <p className="mt-1.5 text-center text-[10px] font-bold text-muted-foreground">
              الدفع داخل التطبيق يفتح قريباً
            </p>
          </>
        ) : (
          <>
            <motion.button
              type="button"
              disabled={!selected}
              onClick={subscribe}
              whileTap={reduceMotion ? undefined : { scale: 0.98 }}
              className="relative flex h-14 w-full items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-l from-[#F28A2E] to-[#E2681A] text-[17px] font-black text-white shadow-[0_16px_32px_-14px_rgba(226,104,26,0.85)] disabled:opacity-50"
            >
              {reduceMotion ? null : (
                <motion.span
                  aria-hidden
                  className="absolute inset-y-0 -left-1/3 w-1/3 bg-gradient-to-r from-transparent via-white/30 to-transparent"
                  animate={{ x: ["0%", "420%"] }}
                  transition={{
                    duration: 2.2,
                    repeat: Infinity,
                    repeatDelay: 2.2,
                    ease: "easeInOut",
                  }}
                />
              )}
              <span className="relative">
                {selected ? `اشترك الآن — ${termTitle(selected.termMonths)}` : "اشترك الآن"}
              </span>
            </motion.button>
            <p className="mt-1.5 flex items-center justify-center gap-1 text-center text-[11px] font-bold text-muted-foreground">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
              {data?.ctaNoteAr ?? "عضوية واحدة · جميع المميزات"} · بدون تجديد تلقائي
            </p>
          </>
        )}
      </div>
    </div>
  );
}

type Slide = { kind: "journey"; journey: JourneyCard } | { kind: "story"; story: PaywallStory };

/** Journey (the client's own, labelled as an illustration) then real stories. RTL: before right. */
function StoriesCarousel({
  journey,
  stories,
  name,
}: {
  journey: JourneyCard | null;
  stories: PaywallStory[];
  name: string | null;
}) {
  const reduceMotion = useReducedMotion();
  const slides = useMemo<Slide[]>(
    () => [
      ...(journey ? [{ kind: "journey" as const, journey }] : []),
      ...stories.map((story) => ({ kind: "story" as const, story })),
    ],
    [journey, stories],
  );
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (slides.length < 2 || reduceMotion) return undefined;
    const id = window.setInterval(() => setIndex((value) => (value + 1) % slides.length), 5500);
    return () => window.clearInterval(id);
  }, [reduceMotion, slides.length]);

  if (!slides.length) return null;
  const slide = slides[index % slides.length]!;
  const before = slide.kind === "journey" ? slide.journey.beforeSrc : slide.story.beforeUrl;
  const after = slide.kind === "journey" ? slide.journey.afterSrc : slide.story.afterUrl;
  // Body illustrations are full-length: zoom on the torso so the change is visible at this size.
  const zoom =
    slide.kind === "journey"
      ? "origin-[50%_30%] scale-[1.9] object-cover object-top"
      : "object-cover";

  return (
    <section className="mt-3" aria-label="قصص النجاح">
      <motion.div
        className="rounded-[22px] bg-gradient-to-b from-muted/80 to-muted/40 p-2.5 ring-1 ring-border/50"
        drag={slides.length > 1 ? "x" : false}
        dragConstraints={{ left: 0, right: 0 }}
        dragElastic={0.2}
        onDragEnd={(_, info) => {
          if (Math.abs(info.offset.x) < 40) return;
          setIndex(
            (value) => (value + (info.offset.x < 0 ? 1 : -1) + slides.length) % slides.length,
          );
        }}
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={slide.kind === "journey" ? "journey" : slide.story.id}
            initial={{ opacity: 0, x: 16 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -16 }}
            transition={{ duration: 0.28 }}
            className="grid grid-cols-[1fr_1.15fr_1fr] items-center gap-2"
          >
            <figure className="text-center">
              <div className="h-[96px] overflow-hidden rounded-2xl bg-[#1b1b1d] ring-1 ring-border/50">
                <img src={before} alt="قبل" loading="lazy" className={cn("h-full w-full", zoom)} />
              </div>
              <figcaption className="mt-1 text-[11px] font-black text-foreground/80">
                {slide.kind === "journey" ? "أنت الآن" : "قبل"}
              </figcaption>
            </figure>
            <div className="text-center">
              {slide.kind === "journey" ? (
                <>
                  <p className="text-[14px] font-black leading-tight text-foreground">
                    {name ? `رحلتك يا ${name}` : "رحلتك تبدأ هنا"}
                  </p>
                  {slide.journey.goalLabel ? (
                    <p className="mt-1 text-[12px] font-black text-primary">
                      {slide.journey.goalLabel}
                    </p>
                  ) : null}
                  {slide.journey.fromKg &&
                  slide.journey.toKg &&
                  slide.journey.fromKg !== slide.journey.toKg ? (
                    <p
                      className="mt-0.5 text-[12px] font-black text-foreground tabular-nums"
                      dir="ltr"
                    >
                      {slide.journey.fromKg} → {slide.journey.toKg} kg
                    </p>
                  ) : null}
                  <p className="mt-1 text-[10px] font-bold text-muted-foreground">مثال توضيحي</p>
                </>
              ) : (
                <>
                  <p className="text-[12px] font-bold text-muted-foreground">قصص النجاح</p>
                  <p className="mt-0.5 text-[16px] font-black leading-tight text-primary">
                    {slide.story.resultAr}
                  </p>
                  {slide.story.durationAr ? (
                    <p className="mt-0.5 text-[11px] font-bold text-foreground/70">
                      {slide.story.durationAr}
                    </p>
                  ) : null}
                  {slide.story.firstName ? (
                    <p className="mt-0.5 text-[10px] font-bold text-muted-foreground">
                      {slide.story.firstName}
                    </p>
                  ) : null}
                </>
              )}
            </div>
            <figure className="text-center">
              <div className="h-[96px] overflow-hidden rounded-2xl bg-[#1b1b1d] ring-2 ring-primary/50">
                <img src={after} alt="بعد" loading="lazy" className={cn("h-full w-full", zoom)} />
              </div>
              <figcaption className="mt-1 text-[11px] font-black text-primary">
                {slide.kind === "journey" ? "هدفك" : "بعد"}
              </figcaption>
            </figure>
          </motion.div>
        </AnimatePresence>
        {slides.length > 1 ? (
          <div className="mt-1.5 flex justify-center gap-1">
            {slides.map((item, i) => (
              <button
                key={item.kind === "journey" ? "journey" : item.story.id}
                type="button"
                aria-label={`القصة ${i + 1}`}
                onClick={() => setIndex(i)}
                className={cn(
                  "h-1.5 rounded-full transition-all",
                  i === index ? "w-5 bg-primary" : "w-1.5 bg-foreground/20",
                )}
              />
            ))}
          </div>
        ) : null}
      </motion.div>
    </section>
  );
}
