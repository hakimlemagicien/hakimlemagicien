import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Landmark, Loader2, ShieldCheck } from "lucide-react";
import { AgreementCheckbox } from "@/components/checkout/AgreementCheckbox";
import { WhatsAppIcon } from "@/components/icons/WhatsAppIcon";
import { PaymentBrandLogo } from "@/components/payments/PaymentBrandLogos";
import { PaymentRequestCard } from "@/components/payments/PaymentRequestCard";
import { PROFILE_DETAILS_KEY } from "@/hooks/useProfileExperience";
import { buildCheckoutDisclosure } from "@/lib/legal/billing";
import { recordCheckoutConsent } from "@/lib/legal/legal-api";
import {
  formatPaymentAmount,
  isOpenPaymentRequest,
  paymentErrorMessage,
  termLabel,
  tierDisplayName,
  type CheckoutPaymentMethod,
  type ManualTermMonths,
  type ManualTierId,
  type PaymentRequest,
} from "@/lib/payments/manual-payments";
import {
  createPaymentRequest,
  fetchMyPaymentRequests,
  fetchPaymentCheckoutConfig,
  fetchPaymentQuote,
  MY_PAYMENT_REQUESTS_KEY,
  PAYMENT_CHECKOUT_CONFIG_KEY,
} from "@/lib/payments/manual-payments-api";
import { fetchMyProfileDetails } from "@/lib/platform/profile-api";
import { cn } from "@/lib/utils";

type ManualPaymentCheckoutProps = {
  plan: ManualTierId;
  termMonths: ManualTermMonths;
  /** Rendered when the owner has not opened payments yet (current WhatsApp activation path). */
  notAcceptingFallback: React.ReactNode;
};

function MethodIcon({ method }: { method: CheckoutPaymentMethod }) {
  if (method.key === "bank_transfer") return <Landmark className="h-5 w-5 text-primary" />;
  if (method.key === "whatsapp") return <WhatsAppIcon className="h-5 w-5 text-[#25D366]" />;
  return <PaymentBrandLogo methodKey={method.key} />;
}

export function ManualPaymentCheckout({
  plan,
  termMonths,
  notAcceptingFallback,
}: ManualPaymentCheckoutProps) {
  const queryClient = useQueryClient();
  const config = useQuery({
    queryKey: PAYMENT_CHECKOUT_CONFIG_KEY,
    queryFn: fetchPaymentCheckoutConfig,
    staleTime: 60_000,
  });
  const requests = useQuery({
    queryKey: MY_PAYMENT_REQUESTS_KEY,
    queryFn: fetchMyPaymentRequests,
    staleTime: 15_000,
  });
  const quote = useQuery({
    queryKey: ["payments", "quote", plan, termMonths],
    queryFn: () => fetchPaymentQuote(plan, termMonths),
    staleTime: 60_000,
    enabled: Boolean(config.data?.acceptingPayments),
  });
  const profile = useQuery({
    queryKey: PROFILE_DETAILS_KEY,
    queryFn: fetchMyProfileDetails,
    staleTime: 60_000,
  });

  const [methodKey, setMethodKey] = useState<string | null>(null);
  const [bankId, setBankId] = useState<string | null>(null);
  const [legalAccepted, setLegalAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const methods = config.data?.methods ?? [];
  const available = methods.filter((m) => m.status === "available" && m.kind === "manual");
  const comingSoon = methods.filter((m) => m.status === "coming_soon");
  const banks = config.data?.bankAccounts ?? [];
  const whatsappMethod = methods.find((m) => m.key === "whatsapp") ?? null;
  const openRequest: PaymentRequest | undefined = (requests.data ?? []).find(isOpenPaymentRequest);

  // Default to the first available method / account.
  useEffect(() => {
    if (!methodKey && available.length > 0) setMethodKey(available[0].key);
  }, [available, methodKey]);
  useEffect(() => {
    if (!bankId && banks.length > 0) setBankId(banks[0].id);
  }, [banks, bankId]);

  const selectedMethod = available.find((m) => m.key === methodKey) ?? null;
  const bankUnavailable = selectedMethod?.key === "bank_transfer" && banks.length === 0;

  const handleCreate = async () => {
    if (!selectedMethod) return;
    if (!legalAccepted) {
      setError("يجب الموافقة على الشروط قبل المتابعة.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      // Legal consent is recorded for the standard 3/6-month terms (the RPC does not know the trial month).
      if (plan !== "vip" && termMonths !== 1) {
        await recordCheckoutConsent(buildCheckoutDisclosure(plan, termMonths)).catch((e) =>
          console.warn("[checkout] consent not recorded", e),
        );
      }
      await createPaymentRequest({
        tier: plan,
        termMonths,
        methodKey: selectedMethod.key,
        bankAccountId: selectedMethod.key === "bank_transfer" ? bankId : null,
      });
      await queryClient.invalidateQueries({ queryKey: MY_PAYMENT_REQUESTS_KEY });
    } catch (err) {
      setError(paymentErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (config.isLoading || requests.isLoading) {
    return (
      <div className="mt-3 space-y-2" aria-busy="true">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-14 animate-pulse rounded-xl bg-[#F1EEE9]" />
        ))}
      </div>
    );
  }

  if (config.isError) {
    return (
      <p className="mt-3 rounded-xl bg-[#FDECEC] px-3 py-2 font-[Tajawal] text-[12px] font-bold text-[#B91C1C]">
        تعذر تحميل وسائل الدفع.{" "}
        <button type="button" className="underline" onClick={() => void config.refetch()}>
          إعادة المحاولة
        </button>
      </p>
    );
  }

  const comingSoonBlock =
    comingSoon.length > 0 ? (
      <div className="mt-4 rounded-xl border border-[#EEEAE4] bg-[#FAF8F5] p-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {comingSoon.map((m) => (
            <span key={m.key} className="relative opacity-90">
              <PaymentBrandLogo methodKey={m.key} />
            </span>
          ))}
          <span className="ms-auto rounded-full bg-[#0F172A]/[0.06] px-2 py-0.5 font-[Tajawal] text-[10px] font-extrabold text-[#475569]">
            قريباً
          </span>
        </div>
        <p className="mt-2 font-[Tajawal] text-[11px] leading-relaxed text-[#64748B]">
          {config.data?.comingSoonNote}
        </p>
      </div>
    ) : null;

  if (!config.data?.acceptingPayments) {
    return (
      <>
        {notAcceptingFallback}
        {comingSoonBlock}
      </>
    );
  }

  if (openRequest) {
    return (
      <div className="mt-3 space-y-3">
        {openRequest.tier !== plan || openRequest.termMonths !== termMonths ? (
          <p className="rounded-xl bg-[#FFF4E5] px-3 py-2 font-[Tajawal] text-[12px] font-bold leading-relaxed text-[#92400E]">
            لديك طلب دفع مفتوح لباقة {tierDisplayName(openRequest.tier)} (
            {termLabel(openRequest.termMonths)}). أكمله أو ألغِه لإنشاء طلب جديد.
          </p>
        ) : null}
        <PaymentRequestCard
          request={openRequest}
          bankAccounts={banks}
          whatsappMethod={whatsappMethod}
          instructions={methods.find((m) => m.key === openRequest.methodKey)?.instructionsAr}
          clientName={profile.data?.fullName}
        />
        {comingSoonBlock}
      </div>
    );
  }

  return (
    <div className="mt-3">
      <div className="flex items-center justify-between rounded-xl bg-[#FAF8F5] px-3 py-2.5">
        <div>
          <p className="font-[Tajawal] text-[11px] font-bold text-[#94A3B8]">السعر النهائي</p>
          <p className="font-[Tajawal] text-[12px] font-bold text-[#475569]">
            {tierDisplayName(plan)} · {termLabel(termMonths)}
          </p>
        </div>
        <p className="font-[Tajawal] text-[22px] font-black text-[#0F172A]" dir="ltr">
          {quote.isLoading ? (
            <span className="inline-block h-6 w-16 animate-pulse rounded bg-[#E8E4DE]" />
          ) : quote.data ? (
            <>
              {formatPaymentAmount(quote.data.amount, quote.data.currency)}
              {quote.data.welcomeOffer ? (
                <s className="ms-1.5 text-[12px] font-bold text-[#94A3B8]">
                  {formatPaymentAmount(quote.data.regularAmount, quote.data.currency)}
                </s>
              ) : null}
            </>
          ) : (
            "—"
          )}
        </p>
      </div>

      <p className="mt-4 font-[Tajawal] text-[13px] font-black text-[#0F172A]">اختر وسيلة الدفع</p>
      <div className="mt-2 space-y-2" role="radiogroup" aria-label="وسيلة الدفع">
        {available.map((m) => {
          const selected = m.key === methodKey;
          return (
            <button
              key={m.key}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => {
                setMethodKey(m.key);
                setError(null);
              }}
              className={cn(
                "flex w-full items-center gap-3 rounded-xl border px-3 py-3 text-right transition",
                selected
                  ? "border-primary bg-primary/[0.06]"
                  : "border-[#E8E4DE] bg-white hover:border-primary/40",
              )}
            >
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-[#FAF8F5]">
                <MethodIcon method={m} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-[Tajawal] text-[13px] font-extrabold text-[#0F172A]">
                  {m.labelAr}
                </span>
                {m.descriptionAr ? (
                  <span className="block font-[Tajawal] text-[11px] text-[#64748B]">
                    {m.descriptionAr}
                  </span>
                ) : null}
              </span>
              <span
                className={cn(
                  "grid h-5 w-5 shrink-0 place-items-center rounded-full border",
                  selected ? "border-primary bg-primary text-white" : "border-[#D6D3CD]",
                )}
              >
                {selected ? <Check className="h-3 w-3" strokeWidth={3} /> : null}
              </span>
            </button>
          );
        })}
        {available.length === 0 ? (
          <p className="font-[Tajawal] text-[12px] text-[#64748B]">
            لا توجد وسيلة دفع متاحة حالياً.
          </p>
        ) : null}
      </div>

      {selectedMethod?.key === "bank_transfer" && banks.length > 1 ? (
        <label className="mt-3 block">
          <span className="font-[Tajawal] text-[12px] font-bold text-[#475569]">
            الحساب البنكي (حسب بلدك وعملتك)
          </span>
          <select
            value={bankId ?? ""}
            onChange={(e) => setBankId(e.target.value)}
            className="mt-1 min-h-11 w-full rounded-xl border border-[#E8E4DE] bg-white px-3 font-[Tajawal] text-[13px] font-bold"
          >
            {banks.map((b) => (
              <option key={b.id} value={b.id}>
                {b.country} · {b.currency} · {b.bankName}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {bankUnavailable ? (
        <p className="mt-2 font-[Tajawal] text-[12px] font-bold text-[#B45309]">
          لا يوجد حساب بنكي متاح حالياً. اختر الدفع عبر واتساب.
        </p>
      ) : null}

      {comingSoonBlock}

      <div className="mt-4">
        <AgreementCheckbox checked={legalAccepted} onChange={setLegalAccepted} />
      </div>

      <button
        type="button"
        disabled={busy || !selectedMethod || !legalAccepted || bankUnavailable || !quote.data}
        onClick={() => void handleCreate()}
        className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary font-[Tajawal] text-[14px] font-extrabold text-white disabled:opacity-50"
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
        {busy ? "جاري إنشاء الطلب…" : "إنشاء طلب الدفع"}
      </button>
      <p className="mt-2 flex items-center justify-center gap-1 font-[Tajawal] text-[11px] text-[#94A3B8]">
        <ShieldCheck className="h-3.5 w-3.5" />
        تُفعَّل عضويتك تلقائياً بعد تأكيد استلام المبلغ.
      </p>

      {error ? (
        <p role="alert" className="mt-2 font-[Tajawal] text-[12px] font-bold text-[#B91C1C]">
          {error}
        </p>
      ) : null}
    </div>
  );
}
