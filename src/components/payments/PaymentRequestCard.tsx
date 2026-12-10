import { useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Loader2, Paperclip } from "lucide-react";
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

/** Muted status text colors — no filled chips. */
const TONE_TEXT: Record<StatusTone, string> = {
  warning: "text-[#B45309]",
  info: "text-[#1D4ED8]",
  success: "text-[#3F7D38]",
  danger: "text-[#B91C1C]",
  neutral: "text-[#8C8173]",
};

export function PaymentStatusChip({ request }: { request: Pick<PaymentRequest, "displayStatus"> }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 font-[Tajawal] text-[12px] font-bold",
        TONE_TEXT[PAYMENT_STATUS_TONE[request.displayStatus] ?? "neutral"],
      )}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden />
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
    <div className="flex items-center justify-between gap-3 py-2.5">
      <div className="min-w-0 text-right">
        <p className="font-[Tajawal] text-[11px] text-[#8C8173]">{label}</p>
        <p className="break-all font-[Tajawal] text-[13px] font-bold text-[#1F1B18]" dir="auto">
          {display ?? value}
        </p>
      </div>
      <button
        type="button"
        aria-label={`نسخ ${label}`}
        onClick={() => {
          void navigator.clipboard?.writeText(value).then(() => {
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1500);
          });
        }}
        className={cn(
          "grid h-9 w-9 shrink-0 place-items-center rounded-full transition",
          copied ? "bg-[#ECF7EA] text-[#3F7D38]" : "bg-[#F4F1ED] text-[#6B6259]",
        )}
      >
        {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
      </button>
    </div>
  );
}

/** One thin bar split in four + the next step's name. */
function JourneyBar({ request }: { request: PaymentRequest }) {
  const done = journeyProgress(request.displayStatus);
  if (done < 0) return null;
  const next = PAYMENT_JOURNEY_STEPS[Math.min(done + 1, PAYMENT_JOURNEY_STEPS.length - 1)];
  return (
    <div className="mt-3" aria-label="مراحل الطلب">
      <div className="flex gap-1">
        {PAYMENT_JOURNEY_STEPS.map((step, i) => (
          <span
            key={step.key}
            className={cn("h-1 flex-1 rounded-full", i <= done ? "bg-primary" : "bg-[#ECE6DF]")}
          />
        ))}
      </div>
      {done < PAYMENT_JOURNEY_STEPS.length - 1 ? (
        <p className="mt-1.5 font-[Tajawal] text-[11px] text-[#8C8173]">
          الخطوة التالية: {next.label}
        </p>
      ) : null}
    </div>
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
  const full = variant === "full";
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

  const run = async (kind: "upload" | "whatsapp" | "cancel", fn: () => Promise<PaymentRequest>) => {
    setBusy(kind);
    setError(null);
    try {
      await refresh(await fn());
      return true;
    } catch (err) {
      setError(paymentErrorMessage(err));
      return false;
    } finally {
      setBusy(null);
    }
  };

  const handleUpload = async () => {
    if (!file) return;
    const ok = await run("upload", async () =>
      submitPaymentRequest(request.id, await uploadPaymentProof(request.id, file)),
    );
    if (ok) setFile(null);
  };

  const statusNote =
    request.displayStatus === "under_review"
      ? isWhatsapp
        ? "بعد إتمام الدفع والتحقق من وصول المبلغ نفعّل عضويتك ونرسل لك إشعاراً."
        : "استلمنا إثبات التحويل. بعد التحقق من وصول المبلغ نفعّل عضويتك ونرسل لك إشعاراً."
      : request.displayStatus === "activated"
        ? `تم تفعيل عضويتك${request.activatedAt ? ` في ${formatDateTime(request.activatedAt)}` : ""}.`
        : request.adminNote;

  return (
    <article
      className={cn(
        "rounded-2xl bg-white text-right",
        full ? "border border-[#ECE6DF] p-4" : "border border-[#F1ECE6] px-4 py-3",
      )}
      dir="rtl"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-[Tajawal] text-[14px] font-extrabold text-[#1F1B18]">
            {tierDisplayName(request.tier)} · {termLabel(request.termMonths)}
          </p>
          <p className="mt-0.5 font-[Tajawal] text-[11px] text-[#8C8173]">
            {paymentMethodLabel(request.methodKey)} · {formatDateTime(request.createdAt)}
          </p>
        </div>
        <p className="shrink-0 font-[Tajawal] text-[16px] font-extrabold text-[#1F1B18]" dir="ltr">
          {formatPaymentAmount(request.amount, request.currency)}
        </p>
      </div>

      <div className="mt-2 flex items-center justify-between gap-2">
        <PaymentStatusChip request={request} />
        <span className="font-mono text-[12px] tracking-wide text-[#6B6259]" dir="ltr">
          {request.referenceCode}
        </span>
      </div>

      {full ? <JourneyBar request={request} /> : null}

      {full && awaiting && isBank ? (
        <div className="mt-4">
          {bank ? (
            <div className="divide-y divide-[#F1ECE6] border-y border-[#F1ECE6]">
              <CopyField label="اسم المستفيد" value={bank.beneficiaryName} />
              <CopyField label="البنك" value={bank.bankName} />
              <CopyField label="رقم الحساب" value={bank.accountNumber} />
              <CopyField label="IBAN" value={bank.iban} display={formatIban(bank.iban)} />
              <CopyField label="SWIFT" value={bank.swift} />
              <CopyField
                label={`المبلغ (${request.currency})`}
                value={String(request.amount)}
                display={formatPaymentAmount(request.amount, request.currency)}
              />
              <CopyField
                label="الرقم المرجعي — اكتبه في سبب التحويل"
                value={request.referenceCode}
              />
            </div>
          ) : (
            <p className="font-[Tajawal] text-[12px] text-[#B45309]">
              الحساب البنكي لهذا الطلب لم يعد متاحاً. ألغِ الطلب وأنشئ طلباً جديداً.
            </p>
          )}
          {bank?.instructionsAr || instructions ? (
            <p className="mt-3 font-[Tajawal] text-[12px] leading-relaxed text-[#6B6259]">
              {bank?.instructionsAr || instructions}
            </p>
          ) : null}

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
            className="mt-4 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-[#E7E1D9] font-[Tajawal] text-[13px] font-bold text-[#4A423B]"
          >
            <Paperclip className="h-4 w-4" />
            <span className="truncate">{file ? file.name : "إرفاق إثبات التحويل"}</span>
          </button>
          <button
            type="button"
            disabled={!file || busy !== null}
            onClick={() => void handleUpload()}
            className="mt-2 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary font-[Tajawal] text-[14px] font-bold text-white disabled:opacity-40"
          >
            {busy === "upload" ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {busy === "upload" ? "جاري الإرسال…" : "تم التحويل — إرسال للتأكيد"}
          </button>
        </div>
      ) : null}

      {full && awaiting && isWhatsapp ? (
        <div className="mt-4">
          {instructions ? (
            <p className="font-[Tajawal] text-[12px] leading-relaxed text-[#6B6259]">
              {instructions}
            </p>
          ) : null}
          {whatsappUrl ? (
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => void run("whatsapp", () => submitPaymentRequest(request.id, null))}
              className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#25D366] font-[Tajawal] text-[14px] font-bold text-white"
            >
              {busy === "whatsapp" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <WhatsAppIcon className="h-5 w-5" />
              )}
              متابعة عبر واتساب
            </a>
          ) : (
            <p className="mt-2 font-[Tajawal] text-[12px] text-[#B45309]">
              رقم واتساب غير مضبوط بعد. تواصل مع الدعم.
            </p>
          )}
        </div>
      ) : null}

      {statusNote && (full || request.displayStatus === "rejected") ? (
        <p className="mt-3 font-[Tajawal] text-[12px] leading-relaxed text-[#6B6259]">
          {statusNote}
        </p>
      ) : null}

      {error ? (
        <p role="alert" className="mt-2 font-[Tajawal] text-[12px] font-bold text-[#B91C1C]">
          {error}
        </p>
      ) : null}

      {full && open ? (
        confirmCancel ? (
          <div className="mt-3 flex items-center justify-between gap-2">
            <span className="font-[Tajawal] text-[12px] text-[#6B6259]">إلغاء هذا الطلب؟</span>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setConfirmCancel(false)}
                className="min-h-9 font-[Tajawal] text-[12px] font-bold text-[#6B6259]"
              >
                تراجع
              </button>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() =>
                  void run("cancel", () => cancelMyPaymentRequest(request.id)).then(() =>
                    setConfirmCancel(false),
                  )
                }
                className="min-h-9 font-[Tajawal] text-[12px] font-bold text-[#B91C1C] disabled:opacity-50"
              >
                {busy === "cancel" ? "جاري الإلغاء…" : "نعم، ألغِ"}
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmCancel(true)}
            className="mt-3 min-h-9 w-full text-center font-[Tajawal] text-[12px] text-[#8C8173]"
          >
            إلغاء الطلب أو تغيير وسيلة الدفع
          </button>
        )
      ) : null}
    </article>
  );
}
