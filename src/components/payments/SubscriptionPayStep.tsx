import { useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { Check, Copy, Hourglass, LoaderCircle, MessageCircle, Paperclip } from "lucide-react";
import {
  buildWhatsAppPaymentMessage,
  buildWhatsAppUrl,
  formatIban,
  paymentErrorMessage,
  validateProofFile,
  type CheckoutBankAccount,
  type CheckoutPaymentMethod,
  type PaymentRequest,
} from "@/lib/payments/manual-payments";
import {
  cancelMyPaymentRequest,
  MY_PAYMENT_REQUESTS_KEY,
  submitPaymentRequest,
  uploadPaymentProof,
} from "@/lib/payments/manual-payments-api";
import { formatMoney, termTitle, trackSubscriptionEvent } from "@/lib/payments/subscription-api";
import { SITE_WHATSAPP_URL } from "@/lib/site-legal";
import { cn } from "@/lib/utils";
import { MaakfitProMark } from "@/components/platform/upgrade/MaakfitProMark";

const LAYER =
  "fixed inset-0 z-30 mx-auto flex max-w-[var(--platform-frame-w,430px)] flex-col overflow-y-auto bg-white px-4";
const CTA_BAR =
  "fixed inset-x-0 bottom-0 z-20 mx-auto max-w-[var(--platform-frame-w,430px)] bg-white px-4 pb-[calc(env(safe-area-inset-bottom)+10px)] pt-2";

function CopyRow({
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
    <div className="flex items-center gap-2 py-2" dir="ltr">
      <button
        type="button"
        aria-label={`نسخ ${label}`}
        onClick={() => {
          void navigator.clipboard?.writeText(value);
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1400);
        }}
        className={cn(
          "grid h-8 w-8 shrink-0 place-items-center rounded-lg transition-colors",
          copied ? "bg-[#2E7D32] text-white" : "bg-[#F1EFEB] text-[#5F5B57]",
        )}
      >
        {copied ? <Check className="h-4 w-4" strokeWidth={3} /> : <Copy className="h-4 w-4" />}
      </button>
      <span className="min-w-0 flex-1 truncate text-left text-[14px] font-bold text-[#141414]">
        {display ?? value}
      </span>
      <span className="shrink-0 text-[12px] text-[#6E6A66]">{label}</span>
    </div>
  );
}

/** Amount + reference, shared by bank transfer, WhatsApp and status. */
function AmountCard({ request }: { request: PaymentRequest }) {
  return (
    <section className="mt-1 rounded-[20px] bg-[#F6F4F0] px-4 py-3" dir="ltr">
      <div className="flex items-center justify-between">
        <span className="text-[26px] font-bold leading-none text-[#E9792F] tabular-nums">
          {formatMoney(request.amount, request.currency)}
        </span>
        <span className="text-right" dir="rtl">
          <MaakfitProMark size="md" />
          <span className="mt-1 block text-[12px] text-[#6E6A66]">
            اشتراك لمدة {termTitle(request.termMonths)} · المبلغ المطلوب
          </span>
        </span>
      </div>
      <div className="mt-2 border-t border-[#DCD9D4] pt-1">
        <CopyRow label="الرقم المرجعي" value={request.referenceCode} />
      </div>
    </section>
  );
}

function Header({ title, step }: { title: string; step: 1 | 2 }) {
  const steps = ["اختيار المدة", "الدفع", "تأكيد الاشتراك"];
  return (
    <header className="pb-2 pt-[max(0.6rem,env(safe-area-inset-top))]">
      <h1 className="text-center text-[20px] font-bold text-[#141414]">{title}</h1>
      <ol className="mt-1.5 flex items-center justify-center gap-2 text-[12px]" dir="ltr">
        {steps.map((label, index) => (
          <li key={label} className="flex items-center gap-2">
            <span
              className={cn(
                index < step && "text-[#5F5B57]",
                index === step && "font-bold text-[#E9792F]",
                index > step && "text-[#E9792F]/70",
              )}
            >
              {index < step ? "✓ " : ""}
              {label}
            </span>
            {index < steps.length - 1 ? <span className="text-[#B5B1AC]">‹</span> : null}
          </li>
        ))}
      </ol>
    </header>
  );
}

/**
 * Payment step after the request is created (owner rule 2026-12-10: no scrolling on a
 * 390×844 phone). Bank transfer: details with copy + receipt; WhatsApp: ready message;
 * once sent: «تم استلام طلبك» status. Activation only after the admin confirms.
 */
export function SubscriptionPayStep({
  request,
  banks,
  whatsappMethod,
  clientName,
}: {
  request: PaymentRequest;
  banks: CheckoutBankAccount[];
  whatsappMethod: CheckoutPaymentMethod | null;
  clientName?: string | null;
}) {
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState<null | "send" | "cancel">(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const bank = banks.find((b) => b.id === request.bankAccountId) ?? banks[0] ?? null;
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
  }, [clientName, isWhatsapp, request, whatsappMethod]);

  const refresh = () => queryClient.invalidateQueries({ queryKey: MY_PAYMENT_REQUESTS_KEY });

  const send = async () => {
    setError(null);
    setBusy("send");
    try {
      if (isWhatsapp) {
        await submitPaymentRequest(request.id, null);
        trackSubscriptionEvent("whatsapp_opened", {
          termMonths: request.termMonths,
          methodKey: "whatsapp",
        });
      } else {
        if (!file) return;
        const invalid = validateProofFile(file);
        if (invalid) throw new Error(invalid);
        await submitPaymentRequest(request.id, await uploadPaymentProof(request.id, file));
        trackSubscriptionEvent("proof_submitted", {
          termMonths: request.termMonths,
          methodKey: "bank_transfer",
        });
      }
      await refresh();
    } catch (cause) {
      setError(paymentErrorMessage(cause));
    } finally {
      setBusy(null);
    }
  };

  const cancel = async () => {
    setBusy("cancel");
    try {
      await cancelMyPaymentRequest(request.id);
      await refresh();
    } catch (cause) {
      setError(paymentErrorMessage(cause));
    } finally {
      setBusy(null);
    }
  };

  // ───────── Sent: waiting for the admin ─────────
  if (request.displayStatus === "under_review") {
    return (
      <div className={cn(LAYER, "pb-[150px]")}>
        <Header title="حالة طلبك" step={2} />
        <div className="mt-3 flex flex-col items-center text-center">
          <motion.span
            className="grid h-20 w-20 place-items-center rounded-full bg-[#FCF3EA] text-[#E9792F]"
            animate={{ rotate: [0, 180, 180, 360] }}
            transition={{
              duration: 2.4,
              repeat: Infinity,
              ease: "easeInOut",
              times: [0, 0.4, 0.6, 1],
            }}
          >
            <Hourglass className="h-9 w-9" />
          </motion.span>
          <p className="mt-3 text-[19px] font-bold leading-snug text-[#141414]">
            تم استلام طلبك، وجارٍ التحقق من عملية الدفع
          </p>
          <p className="mt-1.5 text-[13px] text-[#6E6A66]">
            نفعّل عضويتك فور تأكيد وصول المبلغ، ويصلك إشعار داخل التطبيق.
          </p>
        </div>
        <section className="mt-4 rounded-[20px] bg-[#F6F4F0] px-4 py-2" dir="ltr">
          {[
            ["الرقم المرجعي", request.referenceCode],
            ["مدة الاشتراك", termTitle(request.termMonths)],
            ["المبلغ", formatMoney(request.amount, request.currency)],
            ["حالة الطلب", "في انتظار مراجعة الدفع"],
          ].map(([label, value]) => (
            <div
              key={label}
              className="flex items-center justify-between border-b border-[#E3E0DB] py-2.5 last:border-b-0"
            >
              <span
                className={cn(
                  "text-[14px] font-bold",
                  label === "حالة الطلب" ? "text-[#E9792F]" : "text-[#141414]",
                )}
              >
                {value}
              </span>
              <span className="text-[13px] text-[#6E6A66]">{label}</span>
            </div>
          ))}
        </section>
        <div className={CTA_BAR}>
          <Link
            to="/app"
            className="flex h-14 w-full items-center justify-center rounded-[16px] bg-[#E9792F] text-[18px] font-semibold text-white"
          >
            العودة إلى التطبيق
          </Link>
          <a
            href={SITE_WHATSAPP_URL}
            target="_blank"
            rel="noreferrer"
            className="mt-2 flex h-11 w-full items-center justify-center text-[14px] font-medium text-[#5F5B57]"
          >
            تواصل مع الدعم
          </a>
        </div>
      </div>
    );
  }

  // ───────── Bank transfer / WhatsApp ─────────
  return (
    <div className={cn(LAYER, "pb-[140px]")}>
      <Header title={isWhatsapp ? "الدفع عبر واتساب" : "التحويل البنكي"} step={1} />
      <AmountCard request={request} />

      {isWhatsapp ? (
        <section className="mt-3 rounded-[20px] border-[1.5px] border-[#E6E3DE] px-4 py-3">
          <p className="flex items-center gap-2 text-[15px] font-bold text-[#141414]">
            <MessageCircle className="h-5 w-5 text-[#2E9E4F]" />
            رسالتك جاهزة
          </p>
          <p className="mt-1.5 text-[13px] leading-relaxed text-[#5F5B57]">
            اضغط الزر بالأسفل لفتح واتساب برسالة تحتوي مدة اشتراكك والمبلغ والرقم المرجعي، ثم أرسلها
            لإتمام الدفع. تُفعَّل عضويتك بعد تأكيد استلام المبلغ.
          </p>
        </section>
      ) : bank ? (
        <>
          <section className="mt-3 rounded-[20px] border-[1.5px] border-[#E6E3DE] px-4 py-1">
            <CopyRow label="البنك" value={bank.bankName} />
            <CopyRow label="المستفيد" value={bank.beneficiaryName} />
            <CopyRow label="رقم الحساب" value={bank.accountNumber} />
            <CopyRow label="IBAN" value={bank.iban} display={formatIban(bank.iban)} />
            <CopyRow label="SWIFT" value={bank.swift} />
            <CopyRow label="العملة" value={bank.currency} />
          </section>
          <p className="mt-2 text-[12px] leading-relaxed text-[#5F5B57]">
            حوّل المبلغ واكتب <span className="font-bold text-[#141414]">الرقم المرجعي</span> في سبب
            التحويل، ثم أرفق صورة الإيصال.
          </p>
          <input
            ref={fileRef}
            type="file"
            accept="image/*,application/pdf"
            className="hidden"
            onChange={(event) => {
              const next = event.target.files?.[0] ?? null;
              setFile(next);
              setError(next ? validateProofFile(next) : null);
            }}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className={cn(
              "mt-2 flex h-12 w-full items-center justify-center gap-2 rounded-[16px] border-2 border-dashed text-[14px] font-bold",
              file
                ? "border-[#2E7D32] bg-[#F1F8F1] text-[#2E7D32]"
                : "border-[#D9D5CF] text-[#3D3A37]",
            )}
          >
            {file ? (
              <Check className="h-4 w-4" strokeWidth={3} />
            ) : (
              <Paperclip className="h-4 w-4" />
            )}
            <span className="max-w-[16rem] truncate">
              {file ? file.name : "إرفاق إيصال التحويل"}
            </span>
          </button>
        </>
      ) : (
        <p className="mt-3 text-[13px] text-amber-700">
          لا يوجد حساب بنكي متاح حالياً. تواصل مع الدعم.
        </p>
      )}

      {error ? (
        <p className="mt-2 text-center text-[12px] font-bold text-red-600">{error}</p>
      ) : null}

      <div className={CTA_BAR}>
        {isWhatsapp ? (
          <a
            href={whatsappUrl ?? SITE_WHATSAPP_URL}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => void send()}
            className="flex h-14 w-full items-center justify-center gap-2 rounded-[16px] bg-[#25D366] text-[18px] font-semibold text-white"
          >
            <MessageCircle className="h-5 w-5" />
            فتح واتساب وإرسال الطلب
          </a>
        ) : (
          <button
            type="button"
            disabled={!file || busy !== null}
            onClick={() => void send()}
            className="flex h-14 w-full items-center justify-center gap-2 rounded-[16px] bg-[#E9792F] text-[17px] font-semibold text-white disabled:opacity-45"
          >
            {busy === "send" ? <LoaderCircle className="h-5 w-5 animate-spin" /> : null}
            {busy === "send" ? "جاري الإرسال…" : "تم التحويل — إرسال للتأكيد"}
          </button>
        )}
        {confirmCancel ? (
          <div className="mt-1 flex items-center justify-center gap-3 text-[13px]">
            <span className="text-[#5F5B57]">إلغاء هذا الطلب؟</span>
            <button
              type="button"
              className="font-bold text-red-600"
              disabled={busy !== null}
              onClick={() => void cancel()}
            >
              نعم، إلغاء
            </button>
            <button
              type="button"
              className="text-[#5F5B57]"
              onClick={() => setConfirmCancel(false)}
            >
              لا
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmCancel(true)}
            className="mt-1 flex h-9 w-full items-center justify-center text-[13px] text-[#6E6A66]"
          >
            إلغاء الطلب أو تغيير وسيلة الدفع
          </button>
        )}
      </div>
    </div>
  );
}
