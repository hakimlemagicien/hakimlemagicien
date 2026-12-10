import { useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import {
  BookOpen,
  Check,
  ChevronDown,
  Dumbbell,
  LifeBuoy,
  LineChart,
  LoaderCircle,
  MessageCircle,
  Repeat2,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Ticket,
  UserCheck,
  Utensils,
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
  salad: Utensils,
  message: MessageCircle,
  sparkles: Sparkles,
};

/** An icon for each admin-written feature line, picked from its words. */
function featureIcon(label: string): ComponentType<{ className?: string }> {
  if (/دردشة|محادثة/.test(label)) return MessageCircle;
  if (/متابعة/.test(label)) return UserCheck;
  if (/استبدال/.test(label)) return Repeat2;
  if (/تعديل/.test(label)) return SlidersHorizontal;
  if (/تغذية|وجبات|غذائي/.test(label)) return Utensils;
  if (/مكتبة/.test(label)) return BookOpen;
  if (/تتبع|تطور|نتائج|أداء/.test(label)) return LineChart;
  if (/دعم|مساعدة/.test(label)) return LifeBuoy;
  if (/تدريب|تمارين/.test(label)) return Dumbbell;
  return Sparkles;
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
        "relative flex flex-col overflow-hidden bg-white",
        variant === "sheet"
          ? "max-h-[96dvh] rounded-t-[28px]"
          : "fixed inset-0 z-30 mx-auto max-w-[var(--platform-frame-w,430px)]",
      )}
    >
      <div className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[108px] pt-2.5">
        {variant === "sheet" ? (
          <button
            type="button"
            aria-label="إغلاق"
            onClick={onClose}
            className="mx-auto mb-3 block h-1.5 w-12 rounded-full bg-[#E3E1DD]"
          />
        ) : (
          <button
            type="button"
            aria-label="رجوع"
            onClick={() => window.history.back()}
            className="absolute left-3 top-3 grid h-9 w-9 place-items-center rounded-full bg-[#F1EFEB] text-[#141414]"
          >
            <X className="h-4 w-4" />
          </button>
        )}

        {/* Brand: «MAAKFIT PRO», read left to right; PRO carries the orange glow. */}
        <header className="text-center">
          <p className="flex items-center justify-center gap-2" dir="ltr">
            <span className="text-[30px] font-black leading-none tracking-wide text-[#141414]">
              MAAKFIT
            </span>
            <span
              className="relative text-[30px] font-black leading-none tracking-wide text-transparent"
              style={{
                backgroundImage: "linear-gradient(100deg, #F7A23F 0%, #E9792F 45%, #D45A12 100%)",
                WebkitBackgroundClip: "text",
                backgroundClip: "text",
                filter: "drop-shadow(0 4px 12px rgba(233,121,47,0.45))",
              }}
            >
              {data?.displayName ?? "PRO"}
            </span>
          </p>
          <p className="mt-2.5 text-[14px] font-medium text-[#1F1F1F]">
            {reason?.trim() && reason.length <= 42
              ? reason
              : (data?.taglineAr ?? "كل ما تحتاجه لتحقيق هدفك")}
          </p>
        </header>

        {paywall.isLoading && !data ? (
          <div className="flex h-72 items-center justify-center">
            <LoaderCircle className="h-6 w-6 animate-spin text-[#E9792F]" />
          </div>
        ) : paywall.isError ? (
          <div className="py-10 text-center">
            <p className="text-[13px] font-bold text-[#1F1F1F]">تعذّر تحميل الاشتراك</p>
            <button
              type="button"
              onClick={() => void paywall.refetch()}
              className="mt-3 rounded-xl bg-[#E9792F] px-4 py-2 text-[12px] font-bold text-white"
            >
              إعادة المحاولة
            </button>
          </div>
        ) : data ? (
          <>
            <StoriesCarousel journey={journey} stories={data.stories} />

            {/* Three key features */}
            <section className="mt-4">
              <div className="grid grid-cols-3" dir="ltr">
                {data.topFeatures.slice(0, 3).map((feature) => {
                  const Icon = TOP_ICONS[feature.icon] ?? featureIcon(feature.label);
                  return (
                    <div
                      key={feature.label}
                      className="flex flex-col items-center gap-2 text-center"
                    >
                      <Icon className="h-6 w-6 text-[#E9792F]" />
                      <span className="text-[13px] font-medium text-[#1F1F1F]">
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
                    className="mx-auto mt-4 flex items-center gap-2 text-[13px] font-medium text-[#E9792F]"
                  >
                    عرض جميع مميزات العضوية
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
                        className="mt-3 grid grid-cols-2 gap-x-2 gap-y-3 overflow-hidden"
                      >
                        {data.allFeatures.map((item) => {
                          const Icon = featureIcon(item);
                          return (
                            <li
                              key={item}
                              className="flex items-center gap-2 text-[12px] font-medium text-[#1F1F1F]"
                            >
                              <Icon className="h-5 w-5 shrink-0 text-[#E9792F]" />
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

            <div className="mt-4 h-px bg-[#E8E6E2]" />

            {/* Durations */}
            <section className="mt-4">
              <h2 className="mb-3 text-left text-[16px] font-bold text-[#141414]">
                اختر مدة اشتراكك
              </h2>
              {data.terms.length === 0 ? (
                <p className="rounded-2xl bg-[#F5F3EF] px-3 py-4 text-center text-[12px] font-bold text-[#7A7570]">
                  الاشتراك غير متاح حالياً.
                </p>
              ) : (
                <div className="space-y-2.5" role="radiogroup" aria-label="مدة الاشتراك">
                  {data.terms.map((option) => {
                    const active = option.termMonths === term;
                    const note = option.bestValue
                      ? "أفضل قيمة"
                      : option.recommended
                        ? "موصى به"
                        : option.termMonths === 1
                          ? "اشتراك شهري"
                          : null;
                    const accent = option.bestValue || option.recommended;
                    return (
                      <button
                        key={option.termMonths}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        dir="ltr"
                        onClick={() => {
                          setTerm(option.termMonths);
                          trackSubscriptionEvent("term_selected", {
                            termMonths: option.termMonths,
                            surface,
                          });
                        }}
                        className={cn(
                          "flex h-[64px] w-full items-center gap-3 rounded-2xl px-3.5 transition-colors duration-150",
                          active
                            ? "border-2 border-[#E9792F] bg-[#FCF3EA]"
                            : "border-[1.5px] border-[#E6E3DE] bg-white",
                        )}
                      >
                        <span
                          className={cn(
                            "grid h-6 w-6 shrink-0 place-items-center rounded-full",
                            active ? "bg-[#E9792F] text-white" : "bg-[#D9D7D3]",
                          )}
                        >
                          {active ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : null}
                        </span>
                        <span className="flex flex-col items-start" dir="rtl">
                          <span className="text-[16px] font-bold leading-tight text-[#141414]">
                            {termTitle(option.termMonths)}
                          </span>
                          {note ? (
                            <span
                              className={cn(
                                "text-[12px] leading-tight",
                                accent ? "text-[#E9792F]" : "text-[#6E6A66]",
                              )}
                            >
                              {note}
                            </span>
                          ) : null}
                        </span>
                        <span className="ms-auto flex flex-col items-end">
                          {option.finalAmount < option.baseAmount ? (
                            <s className="text-[11px] text-[#9A958F]">
                              {formatMoney(option.baseAmount, option.currency)}
                            </s>
                          ) : null}
                          <span
                            className={cn(
                              "text-[19px] font-bold tabular-nums",
                              active ? "text-[#E9792F]" : "text-[#141414]",
                            )}
                          >
                            {formatMoney(option.finalAmount, option.currency)}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Promo code, folded */}
            <section className="mt-3" dir="ltr">
              {!codeOpen ? (
                <button
                  type="button"
                  dir="ltr"
                  onClick={() => setCodeOpen(true)}
                  className="flex items-center gap-2 py-1 text-[13px] text-[#1F1F1F]"
                >
                  <Ticket className="h-4 w-4 text-[#E9792F]" />
                  <span dir="rtl">
                    {codeOk && code ? `كود الخصم ${code} مطبّق ✓` : "لديك كود خصم؟"}
                  </span>
                  <ChevronDown className="h-4 w-4 text-[#6E6A66]" />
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
                    className="h-11 min-w-0 flex-1 rounded-xl border border-[#E6E3DE] bg-white px-3 text-[14px] font-bold uppercase text-[#141414] outline-none focus:border-[#E9792F]"
                    dir="ltr"
                  />
                  <button
                    type="submit"
                    disabled={!codeDraft.trim() || paywall.isFetching}
                    className="h-11 rounded-xl bg-[#141414] px-4 text-[13px] font-bold text-white disabled:opacity-40"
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
          "inset-x-0 bottom-0 z-20 bg-white px-4 pb-[calc(env(safe-area-inset-bottom)+10px)] pt-2",
          variant === "sheet" ? "absolute" : "fixed mx-auto max-w-[var(--platform-frame-w,430px)]",
        )}
      >
        {data && !data.acceptingPayments ? (
          <>
            <a
              href={SITE_WHATSAPP_URL}
              target="_blank"
              rel="noreferrer"
              className="flex h-14 w-full items-center justify-center rounded-2xl bg-[#E9792F] text-[18px] font-semibold text-white active:scale-[0.98]"
            >
              تواصل معنا للاشتراك
            </a>
            <p className="mt-2 text-center text-[12px] text-[#6E6A66]">
              الدفع داخل التطبيق يفتح قريباً
            </p>
          </>
        ) : (
          <>
            <button
              type="button"
              disabled={!selected}
              onClick={subscribe}
              className="flex h-14 w-full items-center justify-center rounded-2xl bg-[#E9792F] text-[18px] font-semibold text-white transition-transform active:scale-[0.98] disabled:opacity-50"
            >
              {selected ? `اشترك الآن — ${termTitle(selected.termMonths)}` : "اشترك الآن"}
            </button>
            <p
              className="mt-2 flex items-center justify-center gap-1.5 text-[12px] text-[#6E6A66]"
              dir="ltr"
            >
              <ShieldCheck className="h-4 w-4 text-[#6E6A66]" />
              <span dir="rtl">{data?.ctaNoteAr ?? "عضوية واحدة · جميع المميزات"}</span>
            </p>
          </>
        )}
      </div>
    </div>
  );
}

type Slide = { kind: "journey"; journey: JourneyCard } | { kind: "story"; story: PaywallStory };

/** Success stories card (owner mockup): before on the left, after on the right, text in the middle. */
function StoriesCarousel({
  journey,
  stories,
}: {
  journey: JourneyCard | null;
  stories: PaywallStory[];
}) {
  const reduceMotion = useReducedMotion();
  const slides = useMemo<Slide[]>(
    () => [
      ...stories.map((story) => ({ kind: "story" as const, story })),
      ...(journey ? [{ kind: "journey" as const, journey }] : []),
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
  const dots = Math.max(3, slides.length);

  return (
    <section className="mt-4" aria-label="قصص النجاح">
      <motion.div
        className="rounded-[22px] bg-[#F5F3EF] px-2 pb-2.5 pt-2"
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
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="grid grid-cols-[1fr_1.1fr_1fr] items-center gap-2"
            dir="ltr"
          >
            <figure className="text-center">
              <div className="aspect-square overflow-hidden rounded-[14px] bg-[#E7E4DF]">
                <img src={before} alt="قبل" loading="lazy" className="h-full w-full object-cover" />
              </div>
              <figcaption className="mt-1.5 text-[13px] text-[#1F1F1F]">قبل</figcaption>
            </figure>
            <div className="text-center" dir="rtl">
              <p className="text-[16px] font-semibold text-[#141414]">قصص النجاح</p>
              {slide.kind === "journey" ? (
                <>
                  <p className="mt-2 text-[13px] text-[#E9792F]">رحلتك تبدأ هنا</p>
                  <p className="mt-2 text-[12px] text-[#6E6A66]">مثال توضيحي</p>
                </>
              ) : (
                <>
                  <p className="mt-2 text-[13px] font-semibold text-[#E9792F]">
                    {slide.story.resultAr}
                  </p>
                  <p className="mt-2 text-[12px] text-[#6E6A66]">
                    {slide.story.durationAr ?? slide.story.firstName ?? ""}
                  </p>
                </>
              )}
            </div>
            <figure className="text-center">
              <div className="aspect-square overflow-hidden rounded-[14px] bg-white">
                <img src={after} alt="بعد" loading="lazy" className="h-full w-full object-cover" />
              </div>
              <figcaption className="mt-1.5 text-[13px] text-[#1F1F1F]">بعد</figcaption>
            </figure>
          </motion.div>
        </AnimatePresence>
        <div className="mt-2 flex justify-center gap-1.5" dir="ltr">
          {Array.from({ length: dots }).map((_, i) => (
            <button
              key={i}
              type="button"
              aria-label={`القصة ${i + 1}`}
              onClick={() => i < slides.length && setIndex(i)}
              className={cn(
                "h-1.5 rounded-full transition-all",
                i === index % dots ? "w-4 bg-[#E9792F]" : "w-1.5 bg-[#D3D0CB]",
              )}
            />
          ))}
        </div>
      </motion.div>
    </section>
  );
}
