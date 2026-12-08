import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Landmark, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { AdminErrorState } from "@/components/admin/AdminPage";
import { WhatsAppIcon } from "@/components/icons/WhatsAppIcon";
import { PaymentBrandLogo } from "@/components/payments/PaymentBrandLogos";
import {
  buildWhatsAppPaymentMessage,
  formatIban,
  paymentErrorMessage,
} from "@/lib/payments/manual-payments";
import {
  ADMIN_PAYMENT_SETTINGS_KEY,
  deleteAdminBankAccount,
  fetchAdminPaymentSettings,
  PAYMENT_CHECKOUT_CONFIG_KEY,
  saveAdminBankAccount,
  saveAdminPaymentMethod,
  saveAdminPaymentSettings,
  type AdminBankAccountRow,
  type AdminPaymentMethodRow,
} from "@/lib/payments/manual-payments-api";
import { cn } from "@/lib/utils";

const STATUS_OPTIONS = [
  ["available", "متاحة"],
  ["coming_soon", "قريباً"],
  ["unavailable", "غير متاحة"],
] as const;

const input = "min-h-10 w-full rounded-xl border border-neutral-200 bg-white px-3 text-[13px]";
const label = "block text-[12px] font-bold text-neutral-600";

function Card({
  title,
  children,
  actions,
}: {
  title: string;
  children: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-neutral-200 bg-white p-3 text-right">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-[14px] font-black text-neutral-900">{title}</h3>
        {actions}
      </div>
      {children}
    </section>
  );
}

function MethodEditor({
  method,
  canEdit,
  isFirst,
  isLast,
  onMove,
  onSaved,
}: {
  method: AdminPaymentMethodRow;
  canEdit: boolean;
  isFirst: boolean;
  isLast: boolean;
  onMove: (dir: -1 | 1) => void;
  onSaved: (message: string) => void;
}) {
  const [draft, setDraft] = useState(() => ({
    label_ar: method.label_ar,
    description_ar: method.description_ar ?? "",
    status: method.status,
    enabled: method.enabled,
    instructions_ar: method.instructions_ar ?? "",
    whatsapp_phone: method.config.phone ?? "",
    whatsapp_template: method.config.message_template ?? "",
  }));
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isWhatsapp = method.key === "whatsapp";
  const isProvider = method.kind === "provider";

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const payload: Record<string, unknown> = {
        key: method.key,
        label_ar: draft.label_ar,
        description_ar: draft.description_ar,
        status: draft.status,
        enabled: draft.enabled,
        instructions_ar: draft.instructions_ar,
      };
      if (isWhatsapp) {
        payload.whatsapp_phone = draft.whatsapp_phone;
        payload.whatsapp_template = draft.whatsapp_template;
      }
      await saveAdminPaymentMethod(payload);
      onSaved(`تم حفظ «${draft.label_ar}».`);
      setOpen(false);
    } catch (err) {
      setError(paymentErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="rounded-xl border border-neutral-200 p-2.5">
      <div className="flex items-center gap-2">
        <span className="grid h-9 w-12 shrink-0 place-items-center">
          {method.key === "bank_transfer" ? (
            <Landmark className="h-5 w-5 text-orange-600" />
          ) : isWhatsapp ? (
            <WhatsAppIcon className="h-5 w-5 text-[#25D366]" />
          ) : (
            <PaymentBrandLogo methodKey={method.key} />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-black leading-tight text-neutral-900">{method.label_ar}</p>
          <p className="text-[11px] text-neutral-500">
            {STATUS_OPTIONS.find(([v]) => v === method.status)?.[1]}
            {method.enabled ? "" : " · موقوفة"}
            {isProvider ? " · تحتاج ربط مزود" : ""}
          </p>
        </div>
        {canEdit ? (
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              aria-label="أعلى"
              disabled={isFirst}
              onClick={() => onMove(-1)}
              className="cc-btn cc-btn--compact cc-btn--ghost"
            >
              <ArrowUp className="h-4 w-4" />
            </button>
            <button
              type="button"
              aria-label="أسفل"
              disabled={isLast}
              onClick={() => onMove(1)}
              className="cc-btn cc-btn--compact cc-btn--ghost"
            >
              <ArrowDown className="h-4 w-4" />
            </button>
            <button
              type="button"
              aria-label="تعديل"
              onClick={() => setOpen((v) => !v)}
              className="cc-btn cc-btn--compact"
            >
              <Pencil className="h-4 w-4" />
            </button>
          </div>
        ) : null}
      </div>

      {open ? (
        <div className="mt-3 space-y-2 border-t border-neutral-100 pt-3">
          <div className="grid grid-cols-2 gap-2">
            <label>
              <span className={label}>الحالة</span>
              <select
                className={input}
                value={draft.status}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, status: e.target.value as typeof d.status }))
                }
              >
                {STATUS_OPTIONS.map(([v, l]) => (
                  <option key={v} value={v} disabled={isProvider && v === "available"}>
                    {l}
                    {isProvider && v === "available" ? " (بعد الربط التقني)" : ""}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-end gap-2 pb-2 text-[13px] font-bold text-neutral-700">
              <input
                className="h-4 w-4 shrink-0"
                type="checkbox"
                checked={draft.enabled}
                onChange={(e) => setDraft((d) => ({ ...d, enabled: e.target.checked }))}
              />
              مفعّلة
            </label>
          </div>
          <label className="block">
            <span className={label}>الاسم الظاهر للعميل</span>
            <input
              className={input}
              value={draft.label_ar}
              onChange={(e) => setDraft((d) => ({ ...d, label_ar: e.target.value }))}
            />
          </label>
          <label className="block">
            <span className={label}>وصف قصير</span>
            <input
              className={input}
              value={draft.description_ar}
              onChange={(e) => setDraft((d) => ({ ...d, description_ar: e.target.value }))}
            />
          </label>
          {!isProvider ? (
            <label className="block">
              <span className={label}>تعليمات الدفع المعروضة للعميل</span>
              <textarea
                rows={3}
                className={cn(input, "py-2")}
                value={draft.instructions_ar}
                onChange={(e) => setDraft((d) => ({ ...d, instructions_ar: e.target.value }))}
              />
            </label>
          ) : null}
          {isWhatsapp ? (
            <>
              <label className="block">
                <span className={label}>رقم واتساب (بالصيغة الدولية)</span>
                <input
                  className={input}
                  dir="ltr"
                  inputMode="tel"
                  placeholder="+212600000000"
                  value={draft.whatsapp_phone}
                  onChange={(e) => setDraft((d) => ({ ...d, whatsapp_phone: e.target.value }))}
                />
              </label>
              <label className="block">
                <span className={label}>الرسالة التلقائية</span>
                <textarea
                  rows={6}
                  className={cn(input, "py-2")}
                  value={draft.whatsapp_template}
                  onChange={(e) => setDraft((d) => ({ ...d, whatsapp_template: e.target.value }))}
                />
                <span className="text-[11px] text-neutral-500">
                  المتغيرات: {"{name} {plan} {term} {amount} {reference}"}
                </span>
              </label>
              <div className="rounded-xl bg-[#ECF7EA] p-2">
                <p className="text-[11px] font-bold text-emerald-800">معاينة الرسالة</p>
                <p className="whitespace-pre-line text-[12px] text-emerald-900">
                  {buildWhatsAppPaymentMessage({
                    template: draft.whatsapp_template,
                    name: "سارة",
                    tier: "premium",
                    termMonths: 3,
                    amount: 147,
                    reference: "MF-261208-AB12C",
                  })}
                </p>
              </div>
            </>
          ) : null}
          {error ? <p className="text-[12px] font-bold text-red-700">{error}</p> : null}
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void save()}
              className="cc-btn cc-btn--primary flex-1 justify-center"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              حفظ
            </button>
            <button type="button" onClick={() => setOpen(false)} className="cc-btn">
              إغلاق
            </button>
          </div>
        </div>
      ) : null}
    </li>
  );
}

const EMPTY_BANK = {
  id: "",
  country: "",
  currency: "USD",
  beneficiary_name: "",
  bank_name: "",
  account_number: "",
  iban: "",
  swift: "",
  instructions_ar: "",
  is_active: true,
};

function BankForm({
  initial,
  onDone,
  onCancel,
}: {
  initial: typeof EMPTY_BANK;
  onDone: (message: string) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set =
    (k: keyof typeof EMPTY_BANK) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setDraft((d) => ({ ...d, [k]: e.target.value }));

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await saveAdminBankAccount({ ...draft, id: draft.id || undefined });
      onDone(draft.id ? "تم تحديث الحساب البنكي." : "تمت إضافة الحساب البنكي.");
    } catch (err) {
      setError(paymentErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2 rounded-xl border border-orange-200 bg-orange-50/40 p-3">
      <div className="grid grid-cols-2 gap-2">
        <label>
          <span className={label}>الدولة</span>
          <input
            className={input}
            value={draft.country}
            onChange={set("country")}
            placeholder="المغرب"
          />
        </label>
        <label>
          <span className={label}>العملة (ISO)</span>
          <input
            className={input}
            dir="ltr"
            maxLength={3}
            value={draft.currency}
            onChange={(e) => setDraft((d) => ({ ...d, currency: e.target.value.toUpperCase() }))}
          />
        </label>
      </div>
      <label className="block">
        <span className={label}>اسم المستفيد</span>
        <input
          className={input}
          value={draft.beneficiary_name}
          onChange={set("beneficiary_name")}
        />
      </label>
      <label className="block">
        <span className={label}>اسم البنك</span>
        <input className={input} value={draft.bank_name} onChange={set("bank_name")} />
      </label>
      <label className="block">
        <span className={label}>رقم الحساب</span>
        <input
          className={input}
          dir="ltr"
          value={draft.account_number}
          onChange={set("account_number")}
        />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label>
          <span className={label}>IBAN</span>
          <input className={input} dir="ltr" value={draft.iban} onChange={set("iban")} />
        </label>
        <label>
          <span className={label}>SWIFT</span>
          <input className={input} dir="ltr" value={draft.swift} onChange={set("swift")} />
        </label>
      </div>
      <label className="block">
        <span className={label}>تعليمات خاصة بهذا الحساب (اختياري)</span>
        <textarea
          rows={2}
          className={cn(input, "py-2")}
          value={draft.instructions_ar}
          onChange={set("instructions_ar")}
        />
      </label>
      <label className="flex items-center gap-2 text-[13px] font-bold text-neutral-700">
        <input
          className="h-4 w-4 shrink-0"
          type="checkbox"
          checked={draft.is_active}
          onChange={(e) => setDraft((d) => ({ ...d, is_active: e.target.checked }))}
        />
        ظاهر للعملاء
      </label>
      {error ? <p className="text-[12px] font-bold text-red-700">{error}</p> : null}
      <div className="flex gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => void save()}
          className="cc-btn cc-btn--primary flex-1 justify-center"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          حفظ الحساب
        </button>
        <button type="button" onClick={onCancel} className="cc-btn">
          إلغاء
        </button>
      </div>
    </div>
  );
}

function ClientPreview({
  methods,
  banks,
  accepting,
  note,
}: {
  methods: AdminPaymentMethodRow[];
  banks: AdminBankAccountRow[];
  accepting: boolean;
  note: string;
}) {
  const visible = methods.filter((m) => m.enabled && m.status !== "unavailable");
  const available = visible.filter((m) => m.status === "available" && m.kind === "manual");
  const soon = visible.filter((m) => m.status === "coming_soon");
  return (
    <div
      className="mx-auto w-full max-w-[340px] rounded-[28px] border-[6px] border-neutral-900 bg-[#FAF8F5] p-3"
      dir="rtl"
    >
      <p className="text-[13px] font-black text-neutral-900">اختر وسيلة الدفع</p>
      {!accepting ? (
        <p className="mt-2 rounded-xl bg-amber-50 px-2 py-1.5 text-[11px] font-bold text-amber-800">
          استقبال المدفوعات متوقف: يرى العميل زر التفعيل عبر واتساب فقط.
        </p>
      ) : null}
      <div className="mt-2 space-y-1.5">
        {available.map((m) => (
          <div
            key={m.key}
            className="flex items-center gap-2 rounded-xl border border-neutral-200 bg-white p-2"
          >
            {m.key === "bank_transfer" ? (
              <Landmark className="h-4 w-4 text-orange-600" />
            ) : (
              <WhatsAppIcon className="h-4 w-4 text-[#25D366]" />
            )}
            <div className="min-w-0">
              <p className="text-[12px] font-extrabold">{m.label_ar}</p>
              {m.description_ar ? (
                <p className="truncate text-[10px] text-neutral-500">{m.description_ar}</p>
              ) : null}
            </div>
          </div>
        ))}
        {available.some((m) => m.key === "bank_transfer") &&
        banks.filter((b) => b.is_active).length === 0 ? (
          <p className="text-[10px] font-bold text-amber-700">
            لا يوجد حساب بنكي ظاهر: التحويل البنكي لن يعمل.
          </p>
        ) : null}
      </div>
      {soon.length > 0 ? (
        <div className="mt-2 rounded-xl border border-neutral-200 bg-white p-2">
          <div className="flex flex-wrap gap-1">
            {soon.map((m) => (
              <PaymentBrandLogo key={m.key} methodKey={m.key} />
            ))}
          </div>
          <p className="mt-1 text-[10px] leading-relaxed text-neutral-500">{note}</p>
        </div>
      ) : null}
    </div>
  );
}

export function AdminPaymentMethodsPanel() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ADMIN_PAYMENT_SETTINGS_KEY,
    queryFn: fetchAdminPaymentSettings,
  });
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [bankForm, setBankForm] = useState<typeof EMPTY_BANK | null>(null);
  const [note, setNote] = useState("");
  const [confirmGate, setConfirmGate] = useState(false);

  useEffect(() => {
    if (query.data) setNote(query.data.settings.coming_soon_note);
  }, [query.data]);

  const refresh = async (message?: string) => {
    if (message) setNotice(message);
    setError(null);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ADMIN_PAYMENT_SETTINGS_KEY }),
      queryClient.invalidateQueries({ queryKey: PAYMENT_CHECKOUT_CONFIG_KEY }),
    ]);
  };

  const guard = async (fn: () => Promise<unknown>, message: string) => {
    try {
      await fn();
      await refresh(message);
    } catch (err) {
      setError(paymentErrorMessage(err));
    }
  };

  if (query.isLoading) return <div className="h-64 animate-pulse rounded-2xl bg-neutral-100" />;
  if (query.isError || !query.data)
    return (
      <AdminErrorState
        message={paymentErrorMessage(query.error)}
        onRetry={() => void query.refetch()}
      />
    );

  const { settings, methods, bankAccounts, canEdit } = query.data;

  const move = (index: number, dir: -1 | 1) => {
    const a = methods[index];
    const b = methods[index + dir];
    if (!a || !b) return;
    void guard(async () => {
      // Swap with distinct values even when two rows share a sort order.
      const aOrder = b.sort_order === a.sort_order ? a.sort_order + dir : b.sort_order;
      await saveAdminPaymentMethod({ key: a.key, sort_order: aOrder });
      await saveAdminPaymentMethod({ key: b.key, sort_order: a.sort_order });
    }, "تم تحديث ترتيب الظهور.");
  };

  return (
    <div className="min-w-0 space-y-3" dir="rtl">
      {!canEdit ? (
        <p className="cc-notice">العرض فقط: تعديل وسائل الدفع متاح لمدير النظام.</p>
      ) : null}
      {notice ? (
        <p className="cc-notice" role="status">
          {notice}
        </p>
      ) : null}
      {error ? (
        <p
          role="alert"
          className="rounded-xl bg-red-50 px-3 py-2 text-[13px] font-bold text-red-700"
        >
          {error}
        </p>
      ) : null}

      <Card title="استقبال المدفوعات">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p
              className={cn(
                "text-[14px] font-black",
                settings.accepting_payments ? "text-emerald-700" : "text-amber-700",
              )}
            >
              {settings.accepting_payments
                ? "مفعّل — العملاء يرسلون طلبات دفع"
                : "متوقف — لا تُقبل مدفوعات حقيقية"}
            </p>
            <p className="text-[12px] text-neutral-500">
              فعّله فقط بعد اعتماد الحسابات البنكية والأهلية القانونية للشركة.
            </p>
          </div>
          {canEdit ? (
            <button
              type="button"
              onClick={() =>
                settings.accepting_payments
                  ? void guard(
                      () => saveAdminPaymentSettings({ accepting_payments: false }),
                      "تم إيقاف استقبال المدفوعات.",
                    )
                  : setConfirmGate(true)
              }
              className={cn(
                "cc-btn cc-btn--compact shrink-0",
                settings.accepting_payments ? "cc-btn--danger" : "cc-btn--success",
              )}
            >
              {settings.accepting_payments ? "إيقاف" : "تفعيل"}
            </button>
          ) : null}
        </div>
        {confirmGate ? (
          <div className="mt-2 rounded-xl bg-amber-50 p-2.5">
            <p className="text-[12px] font-bold text-amber-900">
              سيبدأ العملاء بتحويل أموال حقيقية إلى الحسابات الظاهرة. هل الحسابات البنكية معتمدة
              والشركة جاهزة قانونياً؟
            </p>
            <div className="mt-2 flex gap-2">
              <button
                type="button"
                className="cc-btn cc-btn--compact cc-btn--success"
                onClick={() => {
                  setConfirmGate(false);
                  void guard(
                    () => saveAdminPaymentSettings({ accepting_payments: true }),
                    "تم تفعيل استقبال المدفوعات.",
                  );
                }}
              >
                نعم، فعّل
              </button>
              <button
                type="button"
                className="cc-btn cc-btn--compact"
                onClick={() => setConfirmGate(false)}
              >
                تراجع
              </button>
            </div>
          </div>
        ) : null}
      </Card>

      <Card title="وسائل الدفع وترتيب الظهور">
        <ul className="space-y-2">
          {methods.map((m, i) => (
            <MethodEditor
              key={`${m.key}-${m.updated_at}`}
              method={m}
              canEdit={canEdit}
              isFirst={i === 0}
              isLast={i === methods.length - 1}
              onMove={(dir) => move(i, dir)}
              onSaved={(msg) => void refresh(msg)}
            />
          ))}
        </ul>
        <label className="mt-3 block">
          <span className={label}>عبارة وسائل الدفع القادمة</span>
          <textarea
            rows={2}
            className={cn(input, "py-2")}
            value={note}
            disabled={!canEdit}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
        {canEdit && note !== settings.coming_soon_note ? (
          <button
            type="button"
            className="cc-btn cc-btn--compact cc-btn--primary mt-2"
            onClick={() =>
              void guard(
                () => saveAdminPaymentSettings({ coming_soon_note: note }),
                "تم حفظ العبارة.",
              )
            }
          >
            حفظ العبارة
          </button>
        ) : null}
      </Card>

      <Card
        title="الحسابات البنكية"
        actions={
          canEdit && !bankForm ? (
            <button
              type="button"
              className="cc-btn cc-btn--compact"
              onClick={() => setBankForm({ ...EMPTY_BANK })}
            >
              <Plus className="h-4 w-4" />
              إضافة حساب
            </button>
          ) : null
        }
      >
        {bankForm && !bankForm.id ? (
          <BankForm
            initial={bankForm}
            onCancel={() => setBankForm(null)}
            onDone={(msg) => {
              setBankForm(null);
              void refresh(msg);
            }}
          />
        ) : null}
        {bankAccounts.length === 0 && !bankForm ? (
          <p className="text-[12px] text-neutral-500">
            لا توجد حسابات بنكية بعد. أضف حساباً لتفعيل التحويل البنكي.
          </p>
        ) : null}
        <ul className="mt-2 space-y-2">
          {bankAccounts.map((b) =>
            bankForm?.id === b.id ? (
              <li key={b.id}>
                <BankForm
                  initial={bankForm}
                  onCancel={() => setBankForm(null)}
                  onDone={(msg) => {
                    setBankForm(null);
                    void refresh(msg);
                  }}
                />
              </li>
            ) : (
              <li
                key={b.id}
                className={cn(
                  "rounded-xl border border-neutral-200 p-2.5",
                  !b.is_active && "opacity-60",
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[13px] font-black text-neutral-900">
                      {b.bank_name} · {b.country} · {b.currency}
                      {!b.is_active ? (
                        <span className="ms-1 text-[11px] text-neutral-500">(مخفي)</span>
                      ) : null}
                    </p>
                    <p className="text-[12px] text-neutral-600">{b.beneficiary_name}</p>
                    {b.iban ? (
                      <p className="break-all font-mono text-[11px] text-neutral-500" dir="ltr">
                        {formatIban(b.iban)}
                      </p>
                    ) : null}
                    {b.account_number ? (
                      <p className="font-mono text-[11px] text-neutral-500" dir="ltr">
                        {b.account_number}
                      </p>
                    ) : null}
                  </div>
                  {canEdit ? (
                    <div className="flex shrink-0 gap-1">
                      <button
                        type="button"
                        aria-label="تعديل"
                        className="cc-btn cc-btn--compact"
                        onClick={() =>
                          setBankForm({
                            id: b.id,
                            country: b.country,
                            currency: b.currency,
                            beneficiary_name: b.beneficiary_name,
                            bank_name: b.bank_name,
                            account_number: b.account_number ?? "",
                            iban: b.iban ?? "",
                            swift: b.swift ?? "",
                            instructions_ar: b.instructions_ar ?? "",
                            is_active: b.is_active,
                          })
                        }
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        aria-label="حذف"
                        className="cc-btn cc-btn--compact cc-btn--danger"
                        onClick={() => {
                          if (
                            !window.confirm(
                              `حذف حساب ${b.bank_name}؟ إذا استُخدم في طلبات سابقة سيُخفى فقط.`,
                            )
                          )
                            return;
                          void guard(async () => {
                            const r = await deleteAdminBankAccount(b.id);
                            setNotice(
                              r.deleted
                                ? "تم حذف الحساب."
                                : "الحساب مستخدم في طلبات سابقة: تم إخفاؤه.",
                            );
                          }, "");
                        }}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ) : null}
                </div>
              </li>
            ),
          )}
        </ul>
      </Card>

      <Card title="معاينة داخل التطبيق">
        <ClientPreview
          methods={methods}
          banks={bankAccounts}
          accepting={settings.accepting_payments}
          note={note}
        />
      </Card>
    </div>
  );
}
