import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  Check,
  ChevronLeft,
  Crown,
  Landmark,
  LoaderCircle,
  Lock,
  ShieldCheck,
} from "lucide-react";
import appLogo from "@/assets/app-logo.webp";
import { WhatsAppIcon } from "@/components/icons/WhatsAppIcon";
import { PaymentBrandLogo } from "@/components/payments/PaymentBrandLogos";
import { PaymentRequestCard } from "@/components/payments/PaymentRequestCard";
import { PROFILE_DETAILS_KEY } from "@/hooks/useProfileExperience";
import { useWorkoutIdentity } from "@/hooks/useWorkoutIdentity";
import { fetchMyProfileDetails } from "@/lib/platform/profile-api";
import { buildCheckoutDisclosure } from "@/lib/legal/billing";
import { recordCheckoutConsent } from "@/lib/legal/legal-api";
import {
  isOpenPaymentRequest,
  paymentErrorMessage,
  type PaymentRequest,
} from "@/lib/payments/manual-payments";
import {
  createPaymentRequest,
  fetchMyPaymentRequests,
  fetchPaymentCheckoutConfig,
  MY_PAYMENT_REQUESTS_KEY,
  PAYMENT_CHECKOUT_CONFIG_KEY,
} from "@/lib/payments/manual-payments-api";
import {
  SUBSCRIPTION_PAYWALL_KEY,
  fetchSubscriptionPaywall,
  formatMoney,
  termTitle,
  trackSubscriptionEvent,
  type SubscriptionTermMonths,
} from "@/lib/payments/subscription-api";
import { SITE_WHATSAPP_URL } from "@/lib/site-legal";
import { cn } from "@/lib/utils";

export const PRO_SUCCESS_SEEN_PREFIX = "maakfit:pro-success-seen:";

type View = "checkout" | "pay" | "success";

const STEPS = ["اختيار المدة", "الدفع", "تأكيد الاشتراك"] as const;

function Steps({ current }: { current: 0 | 1 | 2 }) {
  return (
    <ol
      className="mt-2 flex items-center justify-center gap-1.5 text-[12px] font-bold"
      aria-label="مراحل الاشتراك"
    >
      {STEPS.map((label, index) => (
        <li key={label} className="flex items-center gap-1.5">
          <span
            className={cn(
              index < current && "text-foreground/60",
              index === current && "font-black text-primary",
              index > current && "text-muted-foreground",
            )}
          >
            {index < current ? "✓ " : ""}
            {label}
          </span>
          {index < STEPS.length - 1 ? (
            <ChevronLeft className="h-3.5 w-3.5 text-muted-foreground" />
          ) : null}
        </li>
      ))}
    </ol>
  );
}

function TopBar({ title, step, onBack }: { title: string; step: 0 | 1 | 2; onBack: () => void }) {
  return (
    <header className="sticky top-0 z-10 -mx-4 bg-background/95 px-4 pb-2.5 pt-[max(0.6rem,env(safe-area-inset-top))] backdrop-blur-md">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onBack}
          aria-label="رجوع"
          className="grid h-9 w-9 place-items-center rounded-full text-foreground active:scale-95"
        >
          <ArrowRight className="h-5 w-5" />
        </button>
        <h1 className="flex-1 text-right text-[20px] font-black text-foreground">{title}</h1>
        <span className="grid h-9 w-9 place-items-center text-foreground/60" aria-label="دفع آمن">
          <Lock className="h-[18px] w-[18px]" />
        </span>
      </div>
      <Steps current={step} />
    </header>
  );
}

function formatDate(value: string | null | undefined) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : new Intl.DateTimeFormat("ar", { day: "numeric", month: "long", year: "numeric" }).format(
        date,
      );
}

/**
 * Subscription checkout (owner spec 2026-12-10): summary + payment method → payment
 * (bank transfer details / WhatsApp) → request status → success once the admin confirms.
 * Prices and the promo code are checked again on the server when the request is created.
 */
export function SubscriptionCheckout({
  term,
  code,
  view: initialView,
}: {
  term: SubscriptionTermMonths;
  code?: string;
  view?: "success" | "status";
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const identity = useWorkoutIdentity();
  const [methodKey, setMethodKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<View>(initialView === "success" ? "success" : "checkout");
  const trackedRef = useRef(false);

  const paywall = useQuery({
    queryKey: [...SUBSCRIPTION_PAYWALL_KEY, code ?? "", identity.gender ?? ""],
    queryFn: () => fetchSubscriptionPaywall({ code, gender: identity.gender }),
    staleTime: 60_000,
  });
  const config = useQuery({
    queryKey: PAYMENT_CHECKOUT_CONFIG_KEY,
    queryFn: fetchPaymentCheckoutConfig,
    staleTime: 60_000,
  });
  const requests = useQuery({
    queryKey: MY_PAYMENT_REQUESTS_KEY,
    queryFn: fetchMyPaymentRequests,
    staleTime: 10_000,
  });
  const profile = useQuery({
    queryKey: PROFILE_DETAILS_KEY,
    queryFn: fetchMyProfileDetails,
    staleTime: 60_000,
  });

  const quote = paywall.data?.terms.find((item) => item.termMonths === term) ?? null;
  const methods = (config.data?.methods ?? []).filter(
    (m) => m.status === "available" && m.kind === "manual",
  );
  const banks = config.data?.bankAccounts ?? [];
  const futureMethods = (config.data?.methods ?? []).filter((m) => m.status === "coming_soon");
  const openRequest = (requests.data ?? []).find(isOpenPaymentRequest) ?? null;
  const latestActivated = useMemo(
    () => (requests.data ?? []).find((r) => r.displayStatus === "activated") ?? null,
    [requests.data],
  );

  // Coming back with an open request: continue it, never create a second one.
  useEffect(() => {
    if (view === "checkout" && openRequest && initialView !== "success") setView("pay");
  }, [initialView, openRequest, view]);

  useEffect(() => {
    if (!methodKey && methods.length) setMethodKey(methods[0]!.key);
  }, [methodKey, methods]);

  useEffect(() => {
    if (trackedRef.current || view !== "checkout" || !quote) return;
    trackedRef.current = true;
    trackSubscriptionEvent("checkout_viewed", { termMonths: term });
  }, [quote, term, view]);

  useEffect(() => {
    if (view !== "success" || !latestActivated) return;
    window.localStorage.setItem(`${PRO_SUCCESS_SEEN_PREFIX}${latestActivated.id}`, "1");
    trackSubscriptionEvent("success_viewed", { termMonths: latestActivated.termMonths });
  }, [latestActivated, view]);

  const back = () => {
    if (view === "checkout") {
      void navigate({ to: "/app/upgrade" });
      return;
    }
    void navigate({ to: "/app" });
  };

  const start = async () => {
    if (!quote || !methodKey || !paywall.data) return;
    setBusy(true);
    setError(null);
    trackSubscriptionEvent("payment_started", { termMonths: term, methodKey });
    try {
      if (term !== 1) {
        await recordCheckoutConsent(buildCheckoutDisclosure("premium", term)).catch(
          () => undefined,
        );
      }
      await createPaymentRequest({
        tier: paywall.data.tier as "premium",
        termMonths: term,
        methodKey,
        bankAccountId: methodKey === "bank_transfer" ? (banks[0]?.id ?? null) : null,
        promoCode: code ?? null,
      });
      await queryClient.invalidateQueries({ queryKey: MY_PAYMENT_REQUESTS_KEY });
      setView("pay");
    } catch (err) {
      setError(paymentErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const loading = paywall.isLoading || config.isLoading || requests.isLoading;

  if (loading) {
    return (
      <div className="flex min-h-[60dvh] items-center justify-center">
        <LoaderCircle className="h-7 w-7 animate-spin text-primary" />
      </div>
    );
  }

  // ───────── Success ─────────
  if (view === "success" && latestActivated) {
    return <SuccessView request={latestActivated} />;
  }

  // ───────── Payment / status of the open request ─────────
  if (view === "pay" && openRequest) {
    const underReview = openRequest.displayStatus === "under_review";
    return (
      <div className="px-4 pb-10">
        <TopBar
          title={underReview ? "حالة طلبك" : "إتمام الدفع"}
          step={underReview ? 2 : 1}
          onBack={back}
        />
        {underReview ? (
          <div className="mt-3 rounded-2xl bg-primary/[0.08] p-4 text-center">
            <motion.span
              className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-primary/15 text-primary"
              animate={{ scale: [1, 1.08, 1] }}
              transition={{ duration: 1.8, repeat: Infinity }}
            >
              <LoaderCircle className="h-6 w-6 animate-spin" />
            </motion.span>
            <p className="mt-2 text-[15px] font-black text-foreground">
              تم استلام طلبك، وجارٍ التحقق من عملية الدفع
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
              نفعّل عضويتك فور تأكيد وصول المبلغ، وتصلك رسالة داخل التطبيق.
            </p>
          </div>
        ) : null}
        <div className="mt-3">
          <PaymentRequestCard
            request={openRequest}
            bankAccounts={banks}
            whatsappMethod={(config.data?.methods ?? []).find((m) => m.key === "whatsapp") ?? null}
            instructions={
              (config.data?.methods ?? []).find((m) => m.key === openRequest.methodKey)
                ?.instructionsAr
            }
            clientName={profile.data?.fullName}
            onChanged={(next: PaymentRequest) => {
              if (
                next.displayStatus === "under_review" &&
                openRequest.displayStatus !== "under_review"
              ) {
                trackSubscriptionEvent(
                  next.methodKey === "whatsapp" ? "whatsapp_opened" : "proof_submitted",
                  {
                    termMonths: next.termMonths,
                    methodKey: next.methodKey,
                  },
                );
              }
            }}
          />
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <a
            href={SITE_WHATSAPP_URL}
            target="_blank"
            rel="noreferrer"
            className="flex h-11 items-center justify-center rounded-2xl border border-border/70 bg-card text-[12px] font-bold text-foreground"
          >
            تواصل مع الدعم
          </a>
          <Link
            to="/app"
            className="flex h-11 items-center justify-center rounded-2xl bg-foreground text-[12px] font-black text-background"
          >
            العودة إلى التطبيق
          </Link>
        </div>
      </div>
    );
  }

  if (!quote) {
    return (
      <div className="px-4 pb-10">
        <TopBar title="إتمام الاشتراك" step={1} onBack={back} />
        <p className="mt-10 text-center text-[13px] font-bold text-muted-foreground">
          هذه المدة غير متاحة حالياً.
        </p>
        <Link
          to="/app/upgrade"
          className="mx-auto mt-4 block w-fit rounded-xl bg-primary px-4 py-2 text-[12px] font-black text-primary-foreground"
        >
          اختر مدة أخرى
        </Link>
      </div>
    );
  }

  // ───────── Checkout ─────────
  const ctaLabel =
    methodKey === "whatsapp"
      ? "متابعة عبر واتساب"
      : methodKey === "bank_transfer"
        ? "متابعة التحويل البنكي"
        : "متابعة";

  return (
    <div className="relative px-4 pb-[150px]">
      <TopBar title="إتمام الاشتراك" step={1} onBack={back} />

      <section className="mt-3 rounded-[24px] bg-muted/60 p-4 ring-1 ring-border/50">
        <div className="flex items-center gap-3">
          <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-[#18181A] shadow-[0_10px_22px_-12px_rgba(0,0,0,0.6)]">
            <Crown className="h-7 w-7 text-primary" strokeWidth={1.8} />
          </span>
          <div className="min-w-0">
            <p
              className="flex items-center gap-1.5 text-[18px] font-black leading-none text-foreground"
              dir="ltr"
            >
              <span className="text-right" dir="rtl">
                MAAKFIT
              </span>
              <span className="rounded-lg bg-gradient-to-l from-[#F59A3C] to-[#E26A12] px-2 py-0.5 text-[13px] text-white">
                {paywall.data?.displayName ?? "PRO"}
              </span>
            </p>
            <p className="mt-1.5 text-[13px] font-bold text-foreground/80">
              اشتراك لمدة {termTitle(term)}
            </p>
            <p className="text-[11px] font-medium text-muted-foreground">
              الوصول الكامل لجميع المميزات
            </p>
          </div>
        </div>
        <dl className="mt-3.5 space-y-2 border-t border-border/70 pt-3 text-[13px]">
          <div className="flex justify-between">
            <dt className="text-foreground/75">سعر الاشتراك</dt>
            <dd className="font-black text-foreground tabular-nums" dir="ltr">
              {formatMoney(quote.baseAmount, quote.currency)}
            </dd>
          </div>
          {quote.promoAmount < quote.baseAmount ? (
            <div className="flex justify-between">
              <dt className="text-foreground/75">عرض الترحيب</dt>
              <dd className="font-black text-emerald-700 tabular-nums" dir="ltr">
                −{formatMoney(quote.baseAmount - quote.promoAmount, quote.currency)}
              </dd>
            </div>
          ) : null}
          <div className="flex justify-between">
            <dt className="text-foreground/75">
              الخصم{quote.promoCode ? ` (${quote.promoCode})` : ""}
            </dt>
            <dd className="font-black text-emerald-700 tabular-nums" dir="ltr">
              {quote.discountAmount > 0
                ? `−${formatMoney(quote.discountAmount, quote.currency)}`
                : formatMoney(0, quote.currency)}
            </dd>
          </div>
        </dl>
        <div className="mt-3 flex items-center justify-between border-t border-border/70 pt-3">
          <span className="text-[15px] font-black text-foreground">الإجمالي المستحق</span>
          <motion.span
            key={quote.finalAmount}
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="text-[28px] font-black text-primary tabular-nums"
            dir="ltr"
          >
            {formatMoney(quote.finalAmount, quote.currency)}
          </motion.span>
        </div>
        <p className="mt-1.5 text-[10px] leading-relaxed text-muted-foreground">
          دفعة واحدة لمدة {termTitle(term)} · بدون تجديد تلقائي · تبدأ العضوية عند تأكيد الدفع.
        </p>
      </section>

      <section className="mt-4">
        <h2 className="mb-2 text-[16px] font-black text-foreground">اختر طريقة الدفع</h2>
        {methods.length === 0 ? (
          <p className="rounded-2xl bg-muted px-3 py-4 text-center text-[12px] font-bold text-muted-foreground">
            لا توجد وسيلة دفع متاحة حالياً.
          </p>
        ) : (
          <div className="space-y-2" role="radiogroup" aria-label="وسيلة الدفع">
            {methods.map((method) => {
              const active = method.key === methodKey;
              const isWa = method.key === "whatsapp";
              return (
                <button
                  key={method.key}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => {
                    setMethodKey(method.key);
                    trackSubscriptionEvent("method_selected", {
                      termMonths: term,
                      methodKey: method.key,
                    });
                  }}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-2xl border-2 px-3.5 py-3.5 text-right transition-colors",
                    active ? "border-primary bg-primary/[0.07]" : "border-border/70 bg-card",
                  )}
                >
                  <span
                    className={cn(
                      "grid h-10 w-10 shrink-0 place-items-center rounded-xl",
                      isWa ? "bg-[#25D366]/12 text-[#1DA851]" : "bg-primary/10 text-primary",
                    )}
                  >
                    {isWa ? <WhatsAppIcon className="h-5 w-5" /> : <Landmark className="h-5 w-5" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-black text-foreground">
                      {isWa ? "الدفع عبر واتساب" : "التحويل البنكي"}
                    </span>
                    <span className="block text-[11px] font-medium text-muted-foreground">
                      {isWa ? "التواصل لإتمام عملية الدفع" : "الدفع مباشرة عبر حسابك البنكي"}
                    </span>
                  </span>
                  <span
                    className={cn(
                      "grid h-6 w-6 shrink-0 place-items-center rounded-full transition-colors",
                      active ? "bg-primary text-white" : "bg-card ring-2 ring-border",
                    )}
                  >
                    {active ? <Check className="h-3.5 w-3.5" strokeWidth={3.2} /> : null}
                  </span>
                </button>
              );
            })}
          </div>
        )}
        {methodKey === "bank_transfer" && banks.length === 0 ? (
          <p className="mt-2 text-[11px] font-bold text-amber-700">
            لا يوجد حساب بنكي متاح حالياً. اختر الدفع عبر واتساب.
          </p>
        ) : null}
      </section>

      {futureMethods.length ? (
        <div className="mt-3 rounded-2xl border border-border/70 bg-card px-3 py-2.5">
          <p className="text-[11px] font-bold text-muted-foreground">
            وسائل الدفع الإلكترونية · قريباً
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 opacity-70 grayscale">
            {futureMethods.map((method) => (
              <PaymentBrandLogo key={method.key} methodKey={method.key} className="h-7 w-11" />
            ))}
          </div>
        </div>
      ) : null}

      <p className="mt-3 flex items-start gap-1.5 text-[11px] leading-relaxed text-muted-foreground">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-foreground/60" />
        <span>
          بالمتابعة، فإنك توافق على{" "}
          <Link to="/terms" className="font-bold text-foreground underline">
            شروط الاشتراك
          </Link>{" "}
          و
          <Link to="/privacy" className="font-bold text-foreground underline">
            سياسة الخصوصية
          </Link>{" "}
          و
          <Link to="/refund" className="font-bold text-foreground underline">
            سياسة الإلغاء والاسترداد
          </Link>
          .
        </span>
      </p>

      <AnimatePresence>
        {error ? (
          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            role="alert"
            className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-center text-[12px] font-bold text-red-700"
          >
            {error}
          </motion.p>
        ) : null}
      </AnimatePresence>

      <div className="fixed inset-x-0 bottom-0 z-20 mx-auto max-w-[var(--platform-frame-w,430px)] border-t border-border/50 bg-background/95 px-4 pb-[calc(env(safe-area-inset-bottom)+10px)] pt-2.5 backdrop-blur-md">
        <button
          type="button"
          disabled={busy || !methodKey || (methodKey === "bank_transfer" && banks.length === 0)}
          onClick={() => void start()}
          className={cn(
            "flex h-14 w-full items-center justify-center gap-2 rounded-2xl text-[17px] font-black text-white shadow-[0_16px_32px_-14px_rgba(226,104,26,0.85)] transition-transform active:scale-[0.98] disabled:opacity-50",
            methodKey === "whatsapp"
              ? "bg-[#25D366]"
              : "bg-gradient-to-l from-[#F28A2E] to-[#E2681A]",
          )}
        >
          {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : null}
          {busy ? "جاري إنشاء الطلب…" : ctaLabel}
        </button>
        <p className="mt-1 text-center text-[10px] font-bold text-muted-foreground">
          {termTitle(term)} ·{" "}
          <span dir="ltr">{formatMoney(quote.finalAmount, quote.currency)}</span>
        </p>
      </div>
    </div>
  );
}

function SuccessView({ request }: { request: PaymentRequest }) {
  return (
    <div className="flex min-h-[90dvh] flex-col items-center px-5 pb-10 pt-10 text-center">
      <motion.span
        className="grid h-20 w-20 place-items-center rounded-full bg-primary text-white shadow-[0_18px_40px_-14px_rgba(238,118,32,0.8)]"
        initial={{ scale: 0.4, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: "spring", stiffness: 300, damping: 16 }}
      >
        <motion.span initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} className="grid">
          <Check className="h-10 w-10" strokeWidth={3} />
        </motion.span>
      </motion.span>
      <p className="mt-5 flex items-center gap-1.5 text-[14px] font-black tracking-wide" dir="ltr">
        <img src={appLogo} alt="" width={30} height={20} className="h-5 w-auto" />
        MAAKFIT{" "}
        <span className="rounded bg-primary px-1.5 py-0.5 text-[10px] text-primary-foreground">
          PRO
        </span>
      </p>
      <h1 className="mt-3 text-[22px] font-black text-foreground">أهلاً بك في MAAKFIT PRO</h1>
      <p className="mt-1.5 max-w-[19rem] text-[13px] leading-relaxed text-muted-foreground">
        تم تفعيل عضويتك بنجاح، حان الوقت لتبدأ رحلتك نحو هدفك.
      </p>

      <dl className="mt-6 w-full max-w-[22rem] space-y-2 rounded-2xl bg-card p-4 text-[12px] ring-1 ring-border/60">
        <div className="flex justify-between">
          <dt className="text-muted-foreground">حالة العضوية</dt>
          <dd className="font-black text-emerald-700">نشطة</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-muted-foreground">مدة الاشتراك</dt>
          <dd className="font-bold text-foreground">{termTitle(request.termMonths)}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-muted-foreground">تاريخ البداية</dt>
          <dd className="font-bold text-foreground">
            {formatDate(request.membershipStartsAt ?? request.activatedAt)}
          </dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-muted-foreground">تاريخ الانتهاء</dt>
          <dd className="font-bold text-foreground">{formatDate(request.membershipEndsAt)}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-muted-foreground">الصلاحيات</dt>
          <dd className="font-bold text-foreground">جميع المميزات</dd>
        </div>
      </dl>

      <Link
        to="/app"
        className="mt-6 flex h-12 w-full max-w-[22rem] items-center justify-center rounded-2xl bg-primary text-[15px] font-black text-primary-foreground shadow-[0_12px_26px_-12px_rgba(238,118,32,0.7)] active:scale-[0.98]"
      >
        ابدأ رحلتك الآن
      </Link>
    </div>
  );
}
