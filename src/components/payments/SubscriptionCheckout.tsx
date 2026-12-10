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
  MessageCircle,
  ShieldCheck,
} from "lucide-react";
import appLogo from "@/assets/app-logo.webp";
import { WhatsAppIcon } from "@/components/icons/WhatsAppIcon";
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
  // Owner mockup: «اختيار المدة < الدفع < تأكيد الاشتراك», read left to right.
  return (
    <ol
      className="mt-2 flex items-center justify-center gap-3 text-[13px]"
      dir="ltr"
      aria-label="مراحل الاشتراك"
    >
      {STEPS.map((label, index) => (
        <li key={label} className="flex items-center gap-3">
          <span
            className={cn(
              index < current && "text-[#5F5B57]",
              index === current && "font-bold text-[#E9792F]",
              index > current && "text-[#E9792F]",
            )}
          >
            {label}
          </span>
          {index < STEPS.length - 1 ? <ChevronLeft className="h-4 w-4 text-[#5F5B57]" /> : null}
        </li>
      ))}
    </ol>
  );
}

function TopBar({ title, step, onBack }: { title: string; step: 0 | 1 | 2; onBack: () => void }) {
  return (
    <header className="sticky top-0 z-10 -mx-4 bg-white px-5 pb-2 pt-[max(0.6rem,env(safe-area-inset-top))]">
      <div className="flex items-center gap-3" dir="ltr">
        <button
          type="button"
          onClick={onBack}
          aria-label="رجوع"
          className="grid h-8 w-8 place-items-center text-[#141414] active:scale-95"
        >
          <ArrowRight className="h-6 w-6" strokeWidth={2.2} />
        </button>
        <h1 className="text-[21px] font-bold text-[#141414]">{title}</h1>
        <Lock className="ms-auto h-5 w-5 text-[#5F5B57]" aria-label="دفع آمن" />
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
    <div className="fixed inset-0 z-30 mx-auto max-w-[var(--platform-frame-w,430px)] overflow-y-auto bg-white px-4 pb-[88px]">
      <TopBar title="إتمام الاشتراك" step={1} onBack={back} />

      <section className="mt-1 rounded-[22px] bg-[#F6F4F0] px-4 py-4" dir="ltr">
        <div className="flex items-center gap-4">
          <span className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-[#1A1A1A]">
            <Crown className="h-8 w-8 text-[#E9792F]" strokeWidth={1.8} />
          </span>
          <div className="min-w-0 text-left">
            <p className="flex items-center gap-2.5">
              <span className="text-[21px] font-bold leading-none text-[#141414]">MAAKFIT</span>
              <span className="rounded-[8px] bg-[#E9792F] px-2 py-0.5 text-[16px] font-semibold leading-none text-white">
                {paywall.data?.displayName ?? "PRO"}
              </span>
            </p>
            <p className="mt-1.5 text-[14px] text-[#1F1F1F]" dir="rtl">
              اشتراك لمدة {termTitle(term)}
            </p>
            <p className="mt-0.5 text-[13px] text-[#6E6A66]" dir="rtl">
              الوصول الكامل لجميع المميزات
            </p>
          </div>
        </div>
        <div className="my-3.5 h-px bg-[#DCD9D4]" />
        <dl className="space-y-3 text-[15px]">
          <div className="flex items-center justify-between">
            <dt className="text-[#1F1F1F]">سعر الاشتراك</dt>
            <dd className="font-semibold text-[#141414] tabular-nums">
              {formatMoney(quote.promoAmount, quote.currency)}
            </dd>
          </div>
          <div className="flex items-center justify-between">
            <dt className="text-[#1F1F1F]">الخصم</dt>
            <dd className="font-semibold text-[#2E7D32] tabular-nums">
              {quote.discountAmount > 0
                ? `−${formatMoney(quote.discountAmount, quote.currency)}`
                : formatMoney(0, quote.currency)}
            </dd>
          </div>
        </dl>
        <div className="my-3.5 h-px bg-[#DCD9D4]" />
        <div className="flex items-center justify-between">
          <span className="text-[17px] font-bold text-[#141414]">الإجمالي المستحق</span>
          <span className="text-[28px] font-bold leading-none text-[#E9792F] tabular-nums">
            {formatMoney(quote.finalAmount, quote.currency)}
          </span>
        </div>
      </section>

      <section className="mt-5">
        <h2 className="mb-3 text-left text-[18px] font-bold text-[#141414]">اختر طريقة الدفع</h2>
        {methods.length === 0 ? (
          <p className="rounded-2xl bg-[#F6F4F0] px-3 py-4 text-center text-[13px] text-[#6E6A66]">
            لا توجد وسيلة دفع متاحة حالياً.
          </p>
        ) : (
          <div className="space-y-3" role="radiogroup" aria-label="طريقة الدفع">
            {methods.map((method) => {
              const active = method.key === methodKey;
              const isWa = method.key === "whatsapp";
              return (
                <button
                  key={method.key}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  dir="ltr"
                  onClick={() => {
                    setMethodKey(method.key);
                    trackSubscriptionEvent("method_selected", {
                      termMonths: term,
                      methodKey: method.key,
                    });
                  }}
                  className={cn(
                    "flex w-full items-center gap-3.5 rounded-[18px] px-4 py-3.5 transition-colors",
                    active
                      ? "border-2 border-[#E9792F] bg-[#FCF3EA]"
                      : "border-[1.5px] border-[#E6E3DE] bg-white",
                  )}
                >
                  {isWa ? (
                    <MessageCircle className="h-6 w-6 shrink-0 text-[#2E9E4F]" strokeWidth={2} />
                  ) : (
                    <Landmark className="h-6 w-6 shrink-0 text-[#E9792F]" strokeWidth={2} />
                  )}
                  <span className="flex flex-col items-start" dir="rtl">
                    <span className="text-[16px] font-bold text-[#141414]">
                      {isWa ? "الدفع عبر واتساب" : "التحويل البنكي"}
                    </span>
                    <span className="text-[13px] text-[#6E6A66]">
                      {isWa ? "التواصل لإتمام عملية الدفع" : "الدفع مباشرة عبر حسابك البنكي"}
                    </span>
                  </span>
                  <span
                    className={cn(
                      "ms-auto grid h-7 w-7 shrink-0 place-items-center rounded-full",
                      active ? "bg-[#E9792F] text-white" : "bg-[#5F5B57]",
                    )}
                  >
                    {active ? <Check className="h-4 w-4" strokeWidth={3} /> : null}
                  </span>
                </button>
              );
            })}
          </div>
        )}
        {methodKey === "bank_transfer" && banks.length === 0 ? (
          <p className="mt-2 text-[12px] text-amber-700">
            لا يوجد حساب بنكي متاح حالياً. اختر الدفع عبر واتساب.
          </p>
        ) : null}
      </section>

      {futureMethods.length ? (
        <div className="mt-3 rounded-[18px] border-[1.5px] border-[#E6E3DE] bg-white px-4 py-3.5">
          <p className="text-left text-[13px] text-[#5F5B57]">وسائل الدفع الإلكترونية المستقبلية</p>
          <div className="mt-2.5 flex items-center justify-center gap-5 text-[#6E6A66]" dir="ltr">
            <span className="text-[18px] font-medium">G Pay</span>
            <span className="flex items-center gap-0.5 text-[18px] font-medium">
              <span aria-hidden>{"\uF8FF"}</span>Pay
            </span>
            <span className="relative h-7 w-12" aria-label="Mastercard">
              <span className="absolute left-0 top-0 h-7 w-7 rounded-full bg-[#8E8A86]" />
              <span className="absolute right-0 top-0 h-7 w-7 rounded-full bg-[#D3D0CC]" />
            </span>
            <span className="text-[20px] font-extrabold italic tracking-tight">VISA</span>
          </div>
        </div>
      ) : null}

      <p className="mt-4 flex items-center gap-2 text-[12px] text-[#3D3A37]" dir="ltr">
        <ShieldCheck className="h-5 w-5 shrink-0 text-[#5F5B57]" />
        <span dir="rtl">
          بالمتابعة، فإنك توافق على{" "}
          <Link to="/terms" className="text-[#3D3A37]">
            شروط الاشتراك
          </Link>{" "}
          و
          <Link to="/refund" className="text-[#3D3A37]">
            سياسة الاسترداد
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

      <div className="fixed inset-x-0 bottom-0 z-20 mx-auto max-w-[var(--platform-frame-w,430px)] bg-white px-4 pb-[calc(env(safe-area-inset-bottom)+10px)] pt-2">
        <button
          type="button"
          disabled={busy || !methodKey || (methodKey === "bank_transfer" && banks.length === 0)}
          onClick={() => void start()}
          className={cn(
            "flex h-14 w-full items-center justify-center gap-2 rounded-[16px] text-[18px] font-semibold text-white transition-transform active:scale-[0.98] disabled:opacity-50",
            methodKey === "whatsapp" ? "bg-[#25D366]" : "bg-[#E9792F]",
          )}
        >
          {busy ? <LoaderCircle className="h-5 w-5 animate-spin" /> : null}
          {busy ? "جاري إنشاء الطلب…" : ctaLabel}
        </button>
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
