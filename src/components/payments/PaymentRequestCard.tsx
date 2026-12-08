import { useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Check,
  CheckCircle2,
  Clock3,
  Copy,
  FileUp,
  Landmark,
  Loader2,
  XCircle,
} from "lucide-react";
import { WhatsAppIcon } from "@/components/icons/WhatsAppIcon";
import {
  buildWhatsAppPaymentMessage,
  buildWhatsAppUrl,
  formatIban,
  formatPaymentAmount,
  journeyProgress,
  PAYMENT_JOURNEY_STEPS,
  PAYMENT_STATUS_TONE,
  paymentErrorMessage,
  paymentMethodLabel,
  paymentStatusLabel,
  termLabel,
  tierDisplayName,
  type CheckoutBankAccount,
  type CheckoutPaymentMethod,
  type PaymentRequest,
  type StatusTone,
} from "@/lib/payments/manual-payments";
import {
  cancelMyPaymentRequest,
  MY_PAYMENT_REQUESTS_KEY,
  submitPaymentRequest,
  uploadPaymentProof,
} from "@/lib/payments/manual-payments-api";
import { MEMBERSHIP_QUERY_KEY } from "@/lib/platform/membership";
import { cn } from "@/lib/utils";

const TONE_CLASS: Record<StatusTone, string> = {
  warning: "bg-[#FFF4E5] text-[#B45309]",
  info: "bg-[#EEF4FF] text-[#1D4ED8]",
  success: "bg-[#ECF7EA] text-[#3F7D38]",
  danger: "bg-[#FDECEC] text-[#B91C1C]",
  neutral: "bg-[#F1F5F9] text-[#64748B]",
};

export function PaymentStatusChip({ request }: { request: Pick<PaymentRequest, "displayStatus"> }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-1 font-[Tajawal] text-[11px] font-extrabold",
        TONE_CLASS[PAYMENT_STATUS_TONE[request.displayStatus] ?? "neutral"],
      )}
    >
      {paymentStatusLabel(request.displayStatus)}
    </span>
  );
}

function formatDateTime(value: string | null): string {
  if (!value) return "";
  try {
    return new Intl.DateTimeFormat("ar", { dateStyle: "medium", timeStyle: "short" }).format(
      new Date(value),
    );
  } catch {
    return value;
  }
}

export function CopyField({
  label,
  value,
  display,
}: {
  label: string;
  value: string | null;
  display?: string;
}) {
  const [copied, setCopied] = useState(false);
  if (!value) return null;
  return (
    <div className="flex items-center justify-between gap-2 border-b border-[#F1EEE9] py-2 last:border-0">
      <div className="min-w-0 text-right">
        <p className="font-[Tajawal] text-[11px] font-bold text-[#94A3B8]">{label}</p>
        <p
          className="break-all font-[Tajawal] text-[13px] font-extrabold text-[#0F172A]"
          dir="auto"
        >
          {display ?? value}
        </p>
      </div>
      <button
        type="button"
        aria-label={`نسخ ${label}`}
        onClick={() => {
          void navigator.clipboard?.writeText(value).then(() => {
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1600);
          });
        }}
        className={cn(
          "inline-flex min-h-9 shrink-0 items-center gap-1 rounded-lg border px-2.5 font-[Tajawal] text-[11px] font-extrabold transition",
          copied
            ? "border-[#5C9E54] bg-[#ECF7EA] text-[#3F7D38]"
            : "border-[#E8E4DE] bg-white text-[#475569]",
        )}
      >
        {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
        {copied ? "تم النسخ" : "نسخ"}
      </button>
    </div>
  );
}

function JourneyTimeline({ request }: { request: PaymentRequest }) {
  const done = journeyProgress(request.displayStatus);
  if (done < 0) return null;
  return (
    <ol className="mt-3 grid grid-cols-4 gap-1" aria-label="مراحل الطلب">
      {PAYMENT_JOURNEY_STEPS.map((step, index) => {
        const complete = index <= done;
        const current = index === done + 1;
        return (
          <li key={step.key} className="flex flex-col items-center gap-1 text-center">
            <span
              className={cn(
                "grid h-6 w-6 place-items-center rounded-full border text-[10px] font-black",
                complete
                  ? "border-[#5C9E54] bg-[#5C9E54] text-white"
                  : current
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-[#E2E8F0] bg-white text-[#CBD5E1]",
              )}
            >
              {complete ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : index + 1}
            </span>
            <span
              className={cn(
                "font-[Tajawal] text-[10px] font-bold leading-tight",
                complete ? "text-[#3F7D38]" : current ? "text-primary" : "text-[#94A3B8]",
              )}
            >
              {step.label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

type PaymentRequestCardProps = {
  request: PaymentRequest;
  bankAccounts?: CheckoutBankAccount[];
  whatsappMethod?: CheckoutPaymentMethod | null;
  instructions?: string | null;
  clientName?: string | null;
  /** Compact = history row; full = live request with actions. */
  variant?: "full" | "compact";
  onChanged?: (request: PaymentRequest) => void;
};

export function PaymentRequestCard({
  request,
  bankAccounts = [],
  whatsappMethod,
  instructions,
  clientName,
  variant = "full",
  onChanged,
}: PaymentRequestCardProps) {
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<null | "upload" | "whatsapp" | "cancel">(null);
  const [error, setError] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);

  const bank = useMemo(
    () => bankAccounts.find((b) => b.id === request.bankAccountId) ?? null,
    [bankAccounts, request.bankAccountId],
  );
  const awaiting = request.displayStatus === "awaiting_payment";
  const open = awaiting || request.displayStatus === "under_review";
  const isBank = request.methodKey === "bank_transfer";
  const isWhatsapp = request.methodKey === "whatsapp";

  const whatsappUrl = useMemo(() => {
    if (!isWhatsapp) return null;
    const message = buildWhatsAppPaymentMessage({
      template: whatsappMethod?.whatsappTemplate,
      name: clientName,
      tier: request.tier,
      termMonths: request.termMonths,
      amount: request.amount,
      currency: request.currency,
      reference: request.referenceCode,
    });
    return buildWhatsAppUrl(whatsappMethod?.whatsappPhone, message);
  }, [isWhatsapp, whatsappMethod, clientName, request]);

  const refresh = async (next: PaymentRequest) => {
    onChanged?.(next);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: MY_PAYMENT_REQUESTS_KEY }),
      queryClient.invalidateQueries({ queryKey: MEMBERSHIP_QUERY_KEY }),
    ]);
  };

  const handleUpload = async () => {
    if (!file) {
      setError("اختر صورة أو ملف PDF لإثبات التحويل.");
      return;
    }
    setBusy("upload");
    setError(null);
    try {
      const path = await uploadPaymentProof(request.id, file);
      await refresh(await submitPaymentRequest(request.id, path));
      setFile(null);
    } catch (err) {
      setError(paymentErrorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const handleWhatsappSent = async () => {
    setBusy("whatsapp");
    setError(null);
    try {
      await refresh(await submitPaymentRequest(request.id, null));
    } catch (err) {
      setError(paymentErrorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const handleCancel = async () => {
    setBusy("cancel");
    setError(null);
    try {
      await refresh(await cancelMyPaymentRequest(request.id));
      setConfirmCancel(false);
    } catch (err) {
      setError(paymentErrorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <article
      className={cn(
        "rounded-2xl border bg-white text-right",
        variant === "full" ? "border-[#E8E4DE] p-4" : "border-[#EEEAE4] p-3",
      )}
      dir="rtl"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-[Tajawal] text-[14px] font-black text-[#0F172A]">
            {tierDisplayName(request.tier)} · {termLabel(request.termMonths)}
          </p>
          <p className="mt-0.5 font-[Tajawal] text-[11px] text-[#64748B]">
            {paymentMethodLabel(request.methodKey)} · {formatDateTime(request.createdAt)}
          </p>
        </div>
        <PaymentStatusChip request={request} />
      </div>

      <div className="mt-3 flex items-end justify-between gap-2 rounded-xl bg-[#FAF8F5] px-3 py-2.5">
        <div>
          <p className="font-[Tajawal] text-[10px] font-bold text-[#94A3B8]">الرقم المرجعي</p>
          <p className="font-mono text-[14px] font-black tracking-wide text-[#0F172A]" dir="ltr">
            {request.referenceCode}
          </p>
        </div>
        <div className="text-left">
          <p className="font-[Tajawal] text-[10px] font-bold text-[#94A3B8]">المبلغ</p>
          <p className="font-[Tajawal] text-[18px] font-black text-[#0F172A]" dir="ltr">
            {formatPaymentAmount(request.amount, request.currency)}
            {request.welcomeOffer &&
            request.regularAmount &&
            request.regularAmount > request.amount ? (
              <s className="ms-1.5 text-[12px] font-bold text-[#94A3B8]">
                {formatPaymentAmount(request.regularAmount, request.currency)}
              </s>
            ) : null}
          </p>
        </div>
      </div>

      {variant === "full" ? <JourneyTimeline request={request} /> : null}

      {variant === "full" && awaiting && isBank ? (
        <div className="mt-4 space-y-3">
          {bank ? (
            <div className="rounded-xl border border-[#E8E4DE] px-3 py-1">
              <p className="flex items-center gap-1.5 py-2 font-[Tajawal] text-[12px] font-black text-[#0F172A]">
                <Landmark className="h-4 w-4 text-primary" />
                بيانات التحويل · {bank.country} · {bank.currency}
              </p>
              <CopyField label="اسم المستفيد" value={bank.beneficiaryName} />
              <CopyField label="اسم البنك" value={bank.bankName} />
              <CopyField label="رقم الحساب" value={bank.accountNumber} />
              <CopyField label="IBAN" value={bank.iban} display={formatIban(bank.iban)} />
              <CopyField label="SWIFT" value={bank.swift} />
              <CopyField
                label="المبلغ والعملة"
                value={String(request.amount)}
                display={formatPaymentAmount(request.amount, request.currency)}
              />
              <CopyField
                label="الرقم المرجعي (اكتبه في سبب التحويل)"
                value={request.referenceCode}
              />
            </div>
          ) : (
            <p className="rounded-xl bg-[#FFF4E5] px-3 py-2 font-[Tajawal] text-[12px] font-bold text-[#B45309]">
              الحساب البنكي لهذا الطلب لم يعد متاحاً. ألغِ الطلب وأنشئ طلباً جديداً.
            </p>
          )}
          {bank?.instructionsAr || instructions ? (
            <p className="font-[Tajawal] text-[12px] leading-relaxed text-[#475569]">
              {bank?.instructionsAr || instructions}
            </p>
          ) : null}

          <div className="rounded-xl border border-dashed border-[#D6D3CD] bg-[#FAF8F5] p-3">
            <p className="font-[Tajawal] text-[12px] font-black text-[#0F172A]">إثبات التحويل</p>
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/heic,application/pdf"
              className="hidden"
              onChange={(e) => {
                setFile(e.target.files?.[0] ?? null);
                setError(null);
              }}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="mt-2 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-[#E8E4DE] bg-white font-[Tajawal] text-[13px] font-bold text-[#475569]"
            >
              <FileUp className="h-4 w-4" />
              {file ? file.name : "اختر صورة الإيصال أو ملف PDF"}
            </button>
            <button
              type="button"
              disabled={!file || busy !== null}
              onClick={() => void handleUpload()}
              className="mt-2 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary font-[Tajawal] text-[14px] font-extrabold text-white disabled:opacity-50"
            >
              {busy === "upload" ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {busy === "upload" ? "جاري الإرسال…" : "إرسال الطلب للمراجعة"}
            </button>
          </div>
        </div>
      ) : null}

      {variant === "full" && awaiting && isWhatsapp ? (
        <div className="mt-4 space-y-2">
          {instructions ? (
            <p className="font-[Tajawal] text-[12px] leading-relaxed text-[#475569]">
              {instructions}
            </p>
          ) : null}
          {whatsappUrl ? (
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => void handleWhatsappSent()}
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#25D366] font-[Tajawal] text-[14px] font-extrabold text-white"
            >
              {busy === "whatsapp" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <WhatsAppIcon className="h-5 w-5" />
              )}
              أكمل الدفع عبر واتساب
            </a>
          ) : (
            <p className="rounded-xl bg-[#FFF4E5] px-3 py-2 font-[Tajawal] text-[12px] font-bold text-[#B45309]">
              رقم واتساب غير مضبوط بعد. تواصل مع الدعم.
            </p>
          )}
          <p className="text-center font-[Tajawal] text-[11px] text-[#94A3B8]">
            ستُرسل رسالة جاهزة بالرقم المرجعي وتفاصيل اشتراكك.
          </p>
        </div>
      ) : null}

      {request.displayStatus === "under_review" ? (
        <p className="mt-3 flex items-start gap-2 rounded-xl bg-[#EEF4FF] px-3 py-2.5 font-[Tajawal] text-[12px] leading-relaxed text-[#1E3A8A]">
          <Clock3 className="mt-0.5 h-4 w-4 shrink-0" />
          {isWhatsapp
            ? "أرسلت طلبك عبر واتساب. بعد إتمام الدفع والتحقق من وصول المبلغ سنفعّل عضويتك ونرسل لك إشعاراً."
            : "استلمنا إثبات التحويل. نتحقق من وصول المبلغ ثم نفعّل عضويتك ونرسل لك إشعاراً."}
        </p>
      ) : null}
      {request.displayStatus === "activated" ? (
        <p className="mt-3 flex items-start gap-2 rounded-xl bg-[#ECF7EA] px-3 py-2.5 font-[Tajawal] text-[12px] font-bold leading-relaxed text-[#2F5F2A]">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          تم تأكيد الدفع وتفعيل عضويتك{" "}
          {request.activatedAt ? `في ${formatDateTime(request.activatedAt)}` : ""}.
        </p>
      ) : null}
      {(request.displayStatus === "rejected" ||
        request.displayStatus === "cancelled" ||
        request.displayStatus === "refunded") &&
      request.adminNote ? (
        <p className="mt-3 flex items-start gap-2 rounded-xl bg-[#F8FAFC] px-3 py-2.5 font-[Tajawal] text-[12px] leading-relaxed text-[#475569]">
          <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#94A3B8]" />
          {request.adminNote}
        </p>
      ) : null}

      {error ? (
        <p role="alert" className="mt-2 font-[Tajawal] text-[12px] font-bold text-[#B91C1C]">
          {error}
        </p>
      ) : null}

      {variant === "full" && open ? (
        confirmCancel ? (
          <div className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-[#FDECEC] px-3 py-2">
            <span className="font-[Tajawal] text-[12px] font-bold text-[#991B1B]">
              إلغاء هذا الطلب؟
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setConfirmCancel(false)}
                className="min-h-9 rounded-lg border border-[#E8E4DE] bg-white px-3 font-[Tajawal] text-[12px] font-bold text-[#475569]"
              >
                تراجع
              </button>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void handleCancel()}
                className="min-h-9 rounded-lg bg-[#B91C1C] px-3 font-[Tajawal] text-[12px] font-bold text-white disabled:opacity-60"
              >
                {busy === "cancel" ? "جاري الإلغاء…" : "نعم، ألغِ الطلب"}
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmCancel(true)}
            className="mt-3 w-full text-center font-[Tajawal] text-[12px] font-bold text-[#94A3B8] underline-offset-2 hover:underline"
          >
            إلغاء الطلب أو تغيير وسيلة الدفع
          </button>
        )
      ) : null}
    </article>
  );
}
