import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Eye, Landmark, Loader2, RefreshCw, RotateCcw, Search, X } from "lucide-react";
import { WhatsAppIcon } from "@/components/icons/WhatsAppIcon";
import { AdminEmptyState, AdminErrorState } from "@/components/admin/AdminPage";
import { useCanAdmin } from "@/components/admin/StaffPermissionsContext";
import { getProofSignedUrl } from "@/lib/admin-payments-api";
import {
  formatPaymentAmount,
  PAYMENT_STATUS_TONE,
  paymentErrorMessage,
  paymentMethodLabel,
  paymentStatusLabel,
  termLabel,
  tierDisplayName,
  type StatusTone,
} from "@/lib/payments/manual-payments";
import {
  ADMIN_PAYMENT_REQUESTS_KEY,
  adminCancelPaymentRequest,
  adminExpireDueMemberships,
  adminRefundPayment,
  fetchAdminPaymentRequests,
  reviewPaymentRequest,
  type AdminPaymentFilters,
  type AdminPaymentRequest,
} from "@/lib/payments/manual-payments-api";
import { cn } from "@/lib/utils";

const TONE: Record<StatusTone, string> = {
  warning: "bg-amber-50 text-amber-700 border-amber-200",
  info: "bg-blue-50 text-blue-700 border-blue-200",
  success: "bg-emerald-50 text-emerald-700 border-emerald-200",
  danger: "bg-red-50 text-red-700 border-red-200",
  neutral: "bg-slate-50 text-slate-600 border-slate-200",
};

const STATUS_FILTERS = [
  ["", "الكل"],
  ["submitted", "بانتظار المراجعة"],
  ["pending", "جديدة"],
  ["approved", "مؤكدة"],
  ["rejected", "مرفوضة"],
  ["cancelled", "ملغاة"],
  ["refunded", "مستردة"],
] as const;

type Action = {
  kind: "approve" | "reject" | "cancel" | "refund";
  request: AdminPaymentRequest;
} | null;

function fmtDate(value: string | null): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat("ar", { dateStyle: "medium", timeStyle: "short" }).format(
    new Date(value),
  );
}

function Kpi({ label, value, tone }: { label: string; value: string | number; tone?: string }) {
  return (
    <div className="rounded-2xl border border-neutral-200 bg-white px-3 py-2.5 text-right">
      <p className="text-[11px] font-bold text-neutral-500">{label}</p>
      <p className={cn("mt-0.5 text-[18px] font-black text-neutral-900", tone)} dir="ltr">
        {value}
      </p>
    </div>
  );
}

export function AdminPaymentRequestsPanel() {
  const queryClient = useQueryClient();
  const canReview = useCanAdmin("legacy_payments.manage");
  const [filters, setFilters] = useState<AdminPaymentFilters>({ status: "submitted" });
  const [searchDraft, setSearchDraft] = useState("");
  const [action, setAction] = useState<Action>(null);
  const [note, setNote] = useState("");
  const [revoke, setRevoke] = useState(true);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showRevenue, setShowRevenue] = useState(false);
  const [proof, setProof] = useState<{ url: string; isPdf: boolean; reference: string } | null>(
    null,
  );
  const [proofLoading, setProofLoading] = useState<string | null>(null);

  const openProof = async (r: AdminPaymentRequest) => {
    if (!r.proofPath) return;
    setProofLoading(r.id);
    try {
      const url = await getProofSignedUrl(r.proofPath);
      setProof({
        url,
        isPdf: r.proofPath.toLowerCase().endsWith(".pdf"),
        reference: r.referenceCode,
      });
    } catch (err) {
      setNotice(paymentErrorMessage(err));
    } finally {
      setProofLoading(null);
    }
  };

  const query = useQuery({
    queryKey: [...ADMIN_PAYMENT_REQUESTS_KEY, filters],
    queryFn: () => fetchAdminPaymentRequests(filters),
    refetchInterval: 30_000,
  });
  const stats = query.data?.stats;
  const items = query.data?.items ?? [];

  const setFilter = (patch: Partial<AdminPaymentFilters>) =>
    setFilters((f) => ({ ...f, ...patch }));

  const closeAction = () => {
    setAction(null);
    setNote("");
    setRevoke(true);
    setActionError(null);
  };

  const runAction = async () => {
    if (!action) return;
    setBusy(true);
    setActionError(null);
    try {
      const r = action.request;
      if (action.kind === "approve") {
        await reviewPaymentRequest(r.id, "approve", note || undefined);
        setNotice(`تم تأكيد الدفع ${r.referenceCode} وتفعيل عضوية ${tierDisplayName(r.tier)}.`);
      } else if (action.kind === "reject") {
        await reviewPaymentRequest(r.id, "reject", note);
        setNotice(`تم رفض الطلب ${r.referenceCode}.`);
      } else if (action.kind === "cancel") {
        await adminCancelPaymentRequest(r.id, note);
        setNotice(`تم إلغاء الطلب ${r.referenceCode}.`);
      } else {
        await adminRefundPayment(r.id, note, revoke);
        setNotice(`تم تسجيل استرداد ${r.referenceCode}.`);
      }
      closeAction();
      await queryClient.invalidateQueries({ queryKey: ADMIN_PAYMENT_REQUESTS_KEY });
    } catch (err) {
      setActionError(paymentErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const actionCopy = useMemo(() => {
    if (!action) return null;
    const r = action.request;
    const subject = `${r.referenceCode} · ${r.clientName ?? r.clientEmail ?? "عميل"} · ${formatPaymentAmount(r.amount, r.currency)}`;
    switch (action.kind) {
      case "approve":
        return {
          title: "تأكيد الدفع وتفعيل العضوية",
          body: `أكّد فقط بعد التحقق من وصول المبلغ فعلياً إلى الحساب. سيتم تفعيل ${tierDisplayName(r.tier)} لمدة ${termLabel(r.termMonths)} وإشعار العميل.`,
          subject,
          confirm: "تأكيد وتفعيل",
          noteRequired: false,
          tone: "primary" as const,
        };
      case "reject":
        return {
          title: "رفض الطلب",
          body: "سيصل السبب للعميل في إشعار.",
          subject,
          confirm: "رفض الطلب",
          noteRequired: true,
          tone: "danger" as const,
        };
      case "cancel":
        return {
          title: "إلغاء الطلب",
          body: "يُغلق الطلب دون تفعيل. سيصل السبب للعميل.",
          subject,
          confirm: "إلغاء الطلب",
          noteRequired: true,
          tone: "danger" as const,
        };
      default:
        return {
          title: "تسجيل استرداد",
          body: "يُسجَّل الاسترداد في السجل المالي. أعد المبلغ للعميل من حسابك البنكي أولاً.",
          subject,
          confirm: "تسجيل الاسترداد",
          noteRequired: true,
          tone: "danger" as const,
        };
    }
  }, [action]);

  return (
    <section className="min-w-0 space-y-4" dir="rtl">
      {stats ? (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Kpi
            label="إجمالي المدفوعات"
            value={formatPaymentAmount(stats.totalRevenue)}
            tone="text-emerald-700"
          />
          <Kpi
            label="بانتظار المراجعة"
            value={stats.reviewCount}
            tone={stats.reviewCount ? "text-blue-700" : undefined}
          />
          <Kpi label="طلبات جديدة" value={stats.newCount} />
          <Kpi label="مدفوعات مؤكدة" value={stats.confirmedCount} />
          <Kpi label="مرفوضة" value={stats.rejectedCount} />
          <Kpi label="ملغاة" value={stats.cancelledCount} />
          <Kpi
            label="مستردة"
            value={`${stats.refundedCount} · ${formatPaymentAmount(stats.refundedTotal)}`}
          />
          <Kpi label="إيرادات هذا الشهر" value={formatPaymentAmount(stats.monthRevenue)} />
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className="cc-btn cc-btn--compact"
          onClick={() => setShowRevenue((v) => !v)}
        >
          سجل الإيرادات
        </button>
        <button
          type="button"
          className="cc-btn cc-btn--compact"
          disabled={query.isFetching}
          onClick={() => void query.refetch()}
        >
          <RefreshCw className={cn("h-4 w-4", query.isFetching && "animate-spin")} />
          تحديث
        </button>
        {canReview ? (
          <button
            type="button"
            className="cc-btn cc-btn--compact cc-btn--ghost"
            onClick={() =>
              void adminExpireDueMemberships()
                .then((n) =>
                  setNotice(n ? `تم إنهاء ${n} عضوية منتهية المدة.` : "لا توجد عضويات منتهية."),
                )
                .catch((e) => setNotice(paymentErrorMessage(e)))
            }
          >
            فحص العضويات المنتهية
          </button>
        ) : null}
      </div>

      {showRevenue ? (
        <div className="rounded-2xl border border-neutral-200 bg-white p-3">
          <p className="mb-2 text-[13px] font-black text-neutral-900">الإيرادات حسب الشهر</p>
          {(query.data?.revenueByMonth ?? []).length === 0 ? (
            <p className="text-[12px] text-neutral-500">لا توجد مدفوعات مؤكدة بعد.</p>
          ) : (
            <ul className="divide-y divide-neutral-100">
              {query.data!.revenueByMonth.map((m) => (
                <li key={m.month} className="flex items-center justify-between py-1.5 text-[13px]">
                  <span className="font-bold text-neutral-700" dir="ltr">
                    {m.month}
                  </span>
                  <span className="text-neutral-500">{m.count} دفعة</span>
                  <span className="font-black text-neutral-900" dir="ltr">
                    {formatPaymentAmount(m.amount)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}

      <div className="space-y-2 rounded-2xl border border-neutral-200 bg-white p-3">
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setFilter({ search: searchDraft.trim() || undefined });
          }}
        >
          <label className="relative flex-1">
            <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
            <input
              value={searchDraft}
              onChange={(e) => setSearchDraft(e.target.value)}
              placeholder="الرقم المرجعي، الاسم أو البريد"
              className="min-h-10 w-full rounded-xl border border-neutral-200 pr-9 pl-3 text-[13px]"
            />
          </label>
          <button type="submit" className="cc-btn cc-btn--compact">
            بحث
          </button>
        </form>
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {STATUS_FILTERS.map(([value, label]) => (
            <button
              key={value || "all"}
              type="button"
              onClick={() => setFilter({ status: value || undefined })}
              className={cn(
                "shrink-0 rounded-full border px-3 py-1.5 text-[12px] font-bold",
                (filters.status ?? "") === value
                  ? "border-orange-500 bg-orange-50 text-orange-700"
                  : "border-neutral-200 bg-white text-neutral-600",
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-3 gap-2">
          <select
            value={filters.method ?? ""}
            onChange={(e) => setFilter({ method: e.target.value || undefined })}
            className="min-h-10 w-full min-w-0 rounded-xl border border-neutral-200 px-1.5 text-[12px]"
            aria-label="وسيلة الدفع"
          >
            <option value="">كل الوسائل</option>
            <option value="bank_transfer">تحويل بنكي</option>
            <option value="whatsapp">واتساب</option>
          </select>
          <input
            type="date"
            value={filters.from ?? ""}
            onChange={(e) => setFilter({ from: e.target.value || undefined })}
            className="min-h-10 w-full min-w-0 rounded-xl border border-neutral-200 px-1.5 text-[12px]"
            aria-label="من تاريخ"
          />
          <input
            type="date"
            value={filters.to ?? ""}
            onChange={(e) => setFilter({ to: e.target.value || undefined })}
            className="min-h-10 w-full min-w-0 rounded-xl border border-neutral-200 px-1.5 text-[12px]"
            aria-label="إلى تاريخ"
          />
        </div>
      </div>

      {notice ? (
        <p className="cc-notice" role="status">
          {notice}
        </p>
      ) : null}
      {query.isError ? (
        <AdminErrorState
          message={paymentErrorMessage(query.error)}
          onRetry={() => void query.refetch()}
        />
      ) : null}
      {query.isLoading ? (
        <div className="space-y-2">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-32 animate-pulse rounded-2xl bg-neutral-100" />
          ))}
        </div>
      ) : null}
      {!query.isLoading && !query.isError && items.length === 0 ? (
        <AdminEmptyState
          title="لا توجد طلبات"
          body="عندما يرسل عميل طلب دفع سيظهر هنا مع تنبيه صوتي."
        />
      ) : null}

      <ul className="space-y-2">
        {items.map((r) => {
          const open = r.displayStatus === "awaiting_payment" || r.displayStatus === "under_review";
          const refundable = r.displayStatus === "activated" || r.displayStatus === "confirmed";
          return (
            <li
              key={r.id}
              className="rounded-2xl border border-neutral-200 bg-white p-3 text-right"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-[14px] font-black text-neutral-900">
                    {r.clientName ?? "—"}
                  </p>
                  <p className="truncate text-[12px] text-neutral-500" dir="ltr">
                    {r.clientEmail ?? ""}
                  </p>
                  {r.clientPhone || r.clientCountry ? (
                    <p className="text-[11px] text-neutral-400">
                      {[r.clientPhone, r.clientCountry].filter(Boolean).join(" · ")}
                    </p>
                  ) : null}
                </div>
                <span
                  className={cn(
                    "shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-extrabold",
                    TONE[PAYMENT_STATUS_TONE[r.displayStatus] ?? "neutral"],
                  )}
                >
                  {paymentStatusLabel(r.displayStatus)}
                </span>
              </div>

              <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 rounded-xl bg-neutral-50 px-3 py-2 text-[12px]">
                <dt className="text-neutral-500">الرقم المرجعي</dt>
                <dd className="font-mono font-black text-neutral-900" dir="ltr">
                  {r.referenceCode}
                </dd>
                <dt className="text-neutral-500">العضوية</dt>
                <dd className="font-bold text-neutral-900">
                  {tierDisplayName(r.tier)} · {termLabel(r.termMonths)}
                </dd>
                <dt className="text-neutral-500">المبلغ</dt>
                <dd className="font-black text-neutral-900" dir="ltr">
                  {formatPaymentAmount(r.amount, r.currency)}
                  {r.welcomeOffer ? (
                    <span className="ms-1 text-[10px] text-emerald-600">عرض ترحيبي</span>
                  ) : null}
                </dd>
                <dt className="text-neutral-500">الوسيلة</dt>
                <dd className="flex items-center gap-1 font-bold text-neutral-900">
                  {r.methodKey === "whatsapp" ? (
                    <WhatsAppIcon className="h-3.5 w-3.5 text-[#25D366]" />
                  ) : (
                    <Landmark className="h-3.5 w-3.5 text-neutral-500" />
                  )}
                  {paymentMethodLabel(r.methodKey)}
                  {r.bankName ? <span className="text-neutral-400">· {r.bankName}</span> : null}
                </dd>
                <dt className="text-neutral-500">تاريخ الطلب</dt>
                <dd className="text-neutral-700">{fmtDate(r.createdAt)}</dd>
                {r.reviewedAt ? (
                  <>
                    <dt className="text-neutral-500">تاريخ المراجعة</dt>
                    <dd className="text-neutral-700">{fmtDate(r.reviewedAt)}</dd>
                  </>
                ) : null}
              </dl>
              {r.adminNote ? (
                <p className="mt-2 text-[12px] text-neutral-600">ملاحظة: {r.adminNote}</p>
              ) : null}

              <div className="mt-2 flex flex-wrap gap-2">
                {r.proofPath ? (
                  <button
                    type="button"
                    className="cc-btn cc-btn--compact"
                    onClick={() => void openProof(r)}
                  >
                    {proofLoading === r.id ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                    إثبات التحويل
                  </button>
                ) : r.methodKey === "bank_transfer" ? (
                  <span className="self-center text-[11px] text-neutral-400">
                    لم يُرفع إثبات بعد
                  </span>
                ) : null}
                {canReview && open ? (
                  <>
                    <button
                      type="button"
                      className="cc-btn cc-btn--compact cc-btn--success"
                      onClick={() => setAction({ kind: "approve", request: r })}
                    >
                      <Check className="h-4 w-4" />
                      قبول وتفعيل
                    </button>
                    <button
                      type="button"
                      className="cc-btn cc-btn--compact cc-btn--danger"
                      onClick={() => setAction({ kind: "reject", request: r })}
                    >
                      <X className="h-4 w-4" />
                      رفض
                    </button>
                    <button
                      type="button"
                      className="cc-btn cc-btn--compact cc-btn--ghost"
                      onClick={() => setAction({ kind: "cancel", request: r })}
                    >
                      إلغاء
                    </button>
                  </>
                ) : null}
                {canReview && refundable ? (
                  <button
                    type="button"
                    className="cc-btn cc-btn--compact cc-btn--ghost"
                    onClick={() => setAction({ kind: "refund", request: r })}
                  >
                    <RotateCcw className="h-4 w-4" />
                    تسجيل استرداد
                  </button>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>

      {proof ? (
        <div
          className="fixed inset-0 z-50 flex flex-col bg-black/85 p-3"
          role="dialog"
          aria-modal="true"
          aria-label="إثبات التحويل"
          dir="rtl"
        >
          <div className="flex items-center justify-between gap-2 text-white">
            <p className="font-mono text-[13px] font-bold" dir="ltr">
              {proof.reference}
            </p>
            <div className="flex gap-2">
              <a
                href={proof.url}
                target="_blank"
                rel="noopener noreferrer"
                className="cc-btn cc-btn--compact"
              >
                فتح كامل
              </a>
              <button
                type="button"
                onClick={() => setProof(null)}
                className="cc-btn cc-btn--compact"
              >
                <X className="h-4 w-4" />
                إغلاق
              </button>
            </div>
          </div>
          <div className="mt-3 flex min-h-0 flex-1 items-center justify-center overflow-auto rounded-2xl bg-white/5">
            {proof.isPdf ? (
              <iframe
                title="إثبات التحويل"
                src={proof.url}
                className="h-full w-full rounded-2xl bg-white"
              />
            ) : (
              <img
                src={proof.url}
                alt={`إثبات التحويل ${proof.reference}`}
                className="max-h-full max-w-full object-contain"
              />
            )}
          </div>
        </div>
      ) : null}

      {action && actionCopy ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={actionCopy.title}
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) closeAction();
          }}
        >
          <div
            className="w-full max-w-md rounded-t-3xl bg-white p-4 text-right shadow-xl sm:rounded-3xl"
            dir="rtl"
          >
            <p className="text-[16px] font-black text-neutral-900">{actionCopy.title}</p>
            <p
              className="mt-1 rounded-xl bg-neutral-50 px-3 py-2 font-mono text-[12px] text-neutral-700"
              dir="auto"
            >
              {actionCopy.subject}
            </p>
            <p className="mt-2 text-[13px] leading-relaxed text-neutral-600">{actionCopy.body}</p>
            <label className="mt-3 block">
              <span className="text-[12px] font-bold text-neutral-700">
                {actionCopy.noteRequired ? "السبب (إلزامي)" : "ملاحظة (اختيارية)"}
              </span>
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={3}
                className="mt-1 w-full rounded-xl border border-neutral-200 p-2 text-[13px]"
              />
            </label>
            {action.kind === "refund" ? (
              <label className="mt-2 flex items-center gap-2 text-[13px] text-neutral-700">
                <input
                  className="h-4 w-4 shrink-0"
                  type="checkbox"
                  checked={revoke}
                  onChange={(e) => setRevoke(e.target.checked)}
                />
                إنهاء العضوية المرتبطة بهذا الدفع وإرجاع العميل إلى FREE
              </label>
            ) : null}
            {actionError ? (
              <p role="alert" className="mt-2 text-[12px] font-bold text-red-700">
                {actionError}
              </p>
            ) : null}
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                disabled={busy || (actionCopy.noteRequired && note.trim().length < 3)}
                onClick={() => void runAction()}
                className={cn(
                  "cc-btn flex-1 justify-center",
                  actionCopy.tone === "danger" ? "cc-btn--danger" : "cc-btn--primary",
                )}
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                {actionCopy.confirm}
              </button>
              <button type="button" disabled={busy} onClick={closeAction} className="cc-btn">
                تراجع
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
