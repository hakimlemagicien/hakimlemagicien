import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { MaakfitProMark } from "@/components/platform/upgrade/MaakfitProMark";
import { FeatureCheck, featureCheckToneForPlan } from "@/components/platform/upgrade/FeatureCheck";
import { ACTIVATE_PROGRAM_CTA, FREE_TIER } from "@/lib/pricing-presentation";

function useInView<T extends HTMLElement>(threshold = 0.12) {
  const ref = useRef<T | null>(null);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || inView) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setInView(true);
          io.disconnect();
        }
      },
      { threshold },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [inView, threshold]);
  return { ref, inView };
}

/**
 * PRO launch offer shown on the marketing page (owner decision 2026-12-10, live 2026-12-11).
 * Mirrors the in-app paywall: prices come from migration 20261210120000_pro_only_subscriptions
 * (product_prices · premium) and the feature list from paywall_settings.all_features.
 * Keep these in step with the database when the owner changes them in the admin.
 */
const PRO_LANDING_TERMS = [
  { months: 6, price: 160, label: "6 أشهر", note: "أفضل قيمة", accent: true },
  { months: 3, price: 95, label: "3 أشهر", note: "الاشتراك الرئيسي", accent: true },
  { months: 1, price: 49, label: "شهر واحد", note: "اشتراك مرن", accent: false },
] as const;

const PRO_LANDING_FEATURES = [
  "برنامج تدريبي مخصص حسب هدفك",
  "برنامج تغذية مخصص",
  "تتبع الأداء والتطور والنتائج",
  "استبدال التمارين والوجبات",
  "الوصول الكامل إلى مكتبة التمارين",
  "تعديل البرامج التدريبية والغذائية",
  "متابعة شخصية من الكوتش",
  "دردشة مباشرة مع الكوتش",
  "الدعم والمساعدة",
] as const;

function ProPlanCard({ inView }: { inView: boolean }) {
  const reveal = inView ? "translate-y-0 opacity-100" : "translate-y-5 opacity-0";

  return (
    <article
      className={`relative overflow-hidden rounded-[22px] border-2 border-[#5C9E54] bg-white p-5 text-center shadow-[0_12px_32px_-18px_rgba(15,23,42,0.2)] transition-all duration-700 sm:p-6 ${reveal}`}
    >
      <span className="absolute left-0 top-4 rounded-l-none rounded-r-md bg-[#5C9E54] px-3 py-1 font-[Tajawal] text-[11px] font-bold text-white shadow-sm">
        عضوية واحدة
      </span>

      <div className="flex justify-center pt-6 sm:pt-2">
        <MaakfitProMark size="md" />
      </div>
      <p className="mt-2 font-[Tajawal] text-[13px] font-medium text-[#64748B]">
        كل ما تحتاجه لتحقيق هدفك
      </p>

      <ul className="mt-5 space-y-3 text-right">
        {PRO_LANDING_FEATURES.map((feature) => (
          <FeatureCheck key={feature} label={feature} tone={featureCheckToneForPlan("premium")} />
        ))}
      </ul>

      <div className="mt-6 grid grid-cols-3 gap-2" aria-label="مدة الاشتراك">
        {PRO_LANDING_TERMS.map((t) => (
          <div
            key={t.months}
            className={`rounded-2xl border px-1.5 py-3 ${
              t.months === 3 ? "border-primary bg-primary/5" : "border-[#E8E4DE] bg-white"
            }`}
          >
            <p className="font-[Tajawal] text-[12px] font-bold text-[#64748B]">{t.label}</p>
            <p
              dir="ltr"
              className={`mt-1 font-[Tajawal] text-[24px] font-black leading-none ${
                t.months === 3 ? "text-primary" : "text-[#0F172A]"
              }`}
            >
              ${t.price}
            </p>
            <p
              className={`mt-1.5 font-[Tajawal] text-[11px] font-bold ${
                t.accent ? "text-[#3F7D38]" : "text-[#94A3B8]"
              }`}
            >
              {t.note}
            </p>
          </div>
        ))}
      </div>

      <Link
        to="/"
        className="mt-5 flex w-full items-center justify-center rounded-xl bg-primary px-4 py-3 font-[Tajawal] text-[14px] font-extrabold text-white transition hover:opacity-95"
      >
        {ACTIVATE_PROGRAM_CTA}
      </Link>
      <p className="mt-2 font-[Tajawal] text-[11px] font-medium text-[#94A3B8]">
        تختار المدة وتدفع داخل التطبيق بعد إنشاء حسابك المجاني
      </p>
    </article>
  );
}

export default function PricingTransparency() {
  const free = useInView<HTMLDivElement>();
  const head = useInView<HTMLDivElement>();
  const cards = useInView<HTMLDivElement>();

  return (
    <section
      id="pricing"
      dir="rtl"
      className="relative w-full overflow-hidden bg-[#FAF8F5] py-12 font-[Tajawal,Cairo,sans-serif] sm:py-16 lg:py-20"
    >
      <div className="relative mx-auto max-w-[430px] px-[18px] lg:max-w-5xl lg:px-8">
        <div
          ref={head.ref}
          className={`text-center transition-all duration-700 ${
            head.inView ? "translate-y-0 opacity-100" : "translate-y-5 opacity-0"
          }`}
        >
          <h2 className="font-[Tajawal] text-[26px] font-extrabold leading-tight tracking-tight text-[#0F172A] sm:text-[30px]">
            اختر الباقة المناسبة لك
          </h2>
          <p className="mt-2 font-[Tajawal] text-[13px] font-medium leading-relaxed text-[#64748B] sm:text-[14px]">
            عضوية PRO واحدة لمدة شهر أو 3 أو 6 أشهر — جميع المميزات داخل تطبيق MAAKFIT
          </p>
        </div>

        <div
          ref={free.ref}
          className={`mt-8 rounded-[22px] border border-[#E8E4DE] bg-white p-5 text-center shadow-[0_14px_36px_-20px_rgba(15,23,42,0.22)] transition-all duration-700 sm:mt-10 sm:p-6 ${
            free.inView ? "translate-y-0 opacity-100" : "translate-y-5 opacity-0"
          }`}
        >
          <h3 className="font-[Tajawal] text-[22px] font-extrabold text-[#0F172A]">
            {FREE_TIER.name}
          </h3>
          <p className="mt-1 font-[Tajawal] text-[13px] font-medium text-[#64748B]">
            {FREE_TIER.tagline}
          </p>
          <p className="mt-1 font-[Tajawal] text-[11px] font-bold text-[#94A3B8]">
            {FREE_TIER.role}
          </p>

          <ul className="mt-5 space-y-3 text-right">
            {FREE_TIER.features.map((item) => (
              <FeatureCheck key={item} label={item} tone="neutral" />
            ))}
          </ul>

          <Link
            to="/"
            className="mt-5 flex w-full items-center justify-center rounded-xl border border-[#D6D3CD] bg-white px-4 py-3 font-[Tajawal] text-[14px] font-extrabold text-[#0F172A] transition hover:bg-[#FAF8F5]"
          >
            {ACTIVATE_PROGRAM_CTA}
          </Link>
        </div>

        <div
          ref={cards.ref}
          className="mx-auto mt-8 max-w-[430px] lg:mt-10"
        >
          <ProPlanCard inView={cards.inView} />
        </div>

        <p className="mx-auto mt-6 max-w-2xl text-center font-[Tajawal] text-[11px] leading-relaxed text-[#64748B] sm:text-[12px]">
          PRO اشتراك رقمي، وتُتاح جميع مزاياه داخل تطبيق MAAKFIT. راجع{" "}
          <Link to="/terms" className="font-bold text-primary hover:underline">
            الشروط
          </Link>
          {" و"}
          <Link to="/refund" className="font-bold text-primary hover:underline">
            سياسة الاسترداد والإلغاء
          </Link>
          {" قبل الشراء."}
        </p>
      </div>
    </section>
  );
}
