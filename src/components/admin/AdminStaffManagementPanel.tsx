import { AnimatePresence, motion } from "framer-motion";
import {
  CheckCircle2,
  ChevronLeft,
  Crown,
  Lock,
  Mail,
  Plus,
  ShieldCheck,
  UserX,
  X,
} from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useState } from "react";
import {
  AdminConfirmDialog,
  type AdminConfirmRequest,
} from "@/components/admin/AdminConfirmDialog";
import { AdminEmptyState, AdminErrorState } from "@/components/admin/AdminPage";
import { AdminSkeletonRows } from "@/components/admin/AdminConfirmDialog";
import { AdminStaffRolesMatrix } from "@/components/admin/AdminStaffRolesMatrix";
import { AdminTeamHubTabs } from "@/components/admin/AdminTeamHubTabs";
import {
  STAFF_ROLE_LABELS,
  STAFF_ROLES,
  permissionsForRole,
  type StaffRole,
} from "@/lib/admin/admin-permissions";
import { ADMIN_NAV_GROUPS, ADMIN_NAV_PRIMARY } from "@/lib/admin/admin-nav";
import {
  claimPlatformOwner,
  fetchPlatformOwner,
  inviteStaffMember,
  listStaffMembers,
  setStaffStatus,
  setStaffPassword,
  updateStaffRole,
  validateStaffPassword,
  type StaffMemberRow,
} from "@/lib/admin/admin-staff-api";
import { formatAdminDate } from "@/lib/admin/admin-status";

type PasswordDialogState = {
  row: StaffMemberRow;
};

function StaffPasswordDialog({
  state,
  onClose,
  onSaved,
}: {
  state: PasswordDialogState | null;
  onClose: () => void;
  onSaved: (label: string) => void;
}) {
  const titleId = useId();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    setPassword("");
    setConfirmPassword("");
    setReason("");
    setSubmitting(false);
    setActionError(null);
  }, [state]);

  useEffect(() => {
    if (!state) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !submitting) onClose();
    };
    window.addEventListener("keydown", onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [state, onClose, submitting]);

  if (!state) return null;

  const passwordError = validateStaffPassword(password);
  const mismatch = confirmPassword.length > 0 && password !== confirmPassword;
  const reasonOk = reason.trim().length >= 5;
  const canSubmit =
    !submitting && !passwordError && !mismatch && password === confirmPassword && reasonOk;
  const subject = state.row.displayName || state.row.email || state.row.userId;

  return (
    <div className="cc-dialog-scrim" role="presentation" onClick={() => !submitting && onClose()}>
      <div
        className="cc-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id={titleId} className="cc-dialog__title">
          تغيير كلمة المرور
        </h2>
        <p className="cc-dialog__subject">{subject}</p>
        <p className="cc-dialog__body">
          سيتم تحديث كلمة مرور حساب الطاقم فورًا. الجلسات الأخرى تُنهى ويحتاج المستخدم لتسجيل الدخول
          من جديد.
        </p>
        <p className="cc-dialog__impact">الإجراء مطلوب ويُسجَّل في سجل التدقيق.</p>

        <label className="cc-dialog__reason">
          كلمة المرور الجديدة
          <input
            className="cc-input"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            minLength={8}
            maxLength={128}
            disabled={submitting}
            required
          />
        </label>
        <label className="cc-dialog__reason">
          تأكيد كلمة المرور
          <input
            className="cc-input"
            type="password"
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            minLength={8}
            maxLength={128}
            disabled={submitting}
            required
          />
        </label>
        <label className="cc-dialog__reason">
          سبب التغيير (5 أحرف على الأقل)
          <textarea
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            rows={3}
            required
            minLength={5}
            maxLength={1000}
            disabled={submitting}
          />
        </label>

        {passwordError && password.length > 0 ? (
          <p className="cc-field__error" role="alert">
            {passwordError}
          </p>
        ) : null}
        {mismatch ? (
          <p className="cc-field__error" role="alert">
            كلمتا المرور غير متطابقتين
          </p>
        ) : null}
        {actionError ? (
          <p className="cc-field__error" role="alert">
            {actionError}
          </p>
        ) : null}

        <div className="cc-dialog__actions">
          <button
            type="button"
            className="cc-btn cc-btn--ghost"
            disabled={submitting}
            onClick={onClose}
          >
            إلغاء
          </button>
          <button
            type="button"
            className="cc-btn cc-btn--danger"
            disabled={!canSubmit}
            onClick={() => {
              void (async () => {
                setSubmitting(true);
                setActionError(null);
                try {
                  await setStaffPassword(state.row.userId, password, reason);
                  onSaved(subject);
                  onClose();
                } catch (err) {
                  setActionError(err instanceof Error ? err.message : "تعذر تغيير كلمة المرور");
                  setSubmitting(false);
                }
              })();
            }}
          >
            {submitting ? "جارٍ الحفظ…" : "حفظ كلمة المرور"}
          </button>
        </div>
      </div>
    </div>
  );
}

/** What each ready role is for (plain Arabic), shown when choosing a role. */
const ROLE_PURPOSE: Record<StaffRole, string> = {
  super_admin: "كل شيء: العملاء، القوالب، المدفوعات، الفريق والإعدادات.",
  coach: "العملاء والرسائل وبرامج التدريب ومكتبة التمارين والتقدم.",
  nutrition: "العملاء وقوالب التغذية ومكتبة الوجبات والتقدم.",
  support: "الرسائل والدعم وعرض العضويات، بدون تعديل البرامج.",
  finance: "المدفوعات والعضويات والتقارير المالية.",
  read_only: "مشاهدة فقط، بدون أي تعديل.",
};

const ROLE_TONE: Record<StaffRole, { bg: string; fg: string }> = {
  super_admin: { bg: "#2A1E14", fg: "#FFFFFF" },
  coach: { bg: "#FDEBDD", fg: "#C2410C" },
  nutrition: { bg: "#DCFCE7", fg: "#15803D" },
  support: { bg: "#E0F2FE", fg: "#0369A1" },
  finance: { bg: "#FEF3C7", fg: "#B45309" },
  read_only: { bg: "#F4ECE2", fg: "#6B6155" },
};

/** Admin sections a role can open — derived from the same permission matrix the server enforces. */
function roleSections(role: StaffRole): string[] {
  const perms = new Set(permissionsForRole(role));
  const items = [ADMIN_NAV_PRIMARY, ...ADMIN_NAV_GROUPS.flatMap((g) => g.items)];
  return items
    .filter((item) => !item.requiredPermission || perms.has(item.requiredPermission))
    .map((item) => (item.id === "home" ? "الرئيسية" : item.label));
}

function initials(name: string) {
  const parts = name
    .replace(/@.*/, "")
    .trim()
    .split(/[\s._-]+/)
    .filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "؟";
}

function RolePicker({
  value,
  onChange,
}: {
  value: StaffRole;
  onChange: (role: StaffRole) => void;
}) {
  return (
    <div className="cc-team-roles" role="radiogroup" aria-label="الدور">
      {STAFF_ROLES.map((role) => (
        <button
          key={role}
          type="button"
          role="radio"
          aria-checked={value === role}
          className={value === role ? "is-active" : undefined}
          onClick={() => onChange(role)}
        >
          <span
            className="cc-team-roles__chip"
            style={{ background: ROLE_TONE[role].bg, color: ROLE_TONE[role].fg }}
          >
            {STAFF_ROLE_LABELS[role]}
          </span>
          <small>{ROLE_PURPOSE[role]}</small>
          {value === role ? <CheckCircle2 className="cc-team-roles__check" aria-hidden /> : null}
        </button>
      ))}
    </div>
  );
}

function Sheet({
  label,
  onClose,
  children,
}: {
  label: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <>
      <motion.div
        className="fixed inset-0 bg-black/40"
        style={{ zIndex: 80 }}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
      />
      <motion.div
        dir="rtl"
        role="dialog"
        aria-modal="true"
        aria-label={label}
        className="cc-team-sheet"
        initial={{ y: "100%" }}
        animate={{ y: 0 }}
        exit={{ y: "100%" }}
        transition={{ type: "spring", stiffness: 300, damping: 32 }}
      >
        <div className="cc-focus-clients__sheet-head">
          <strong>{label}</strong>
          <button type="button" aria-label="إغلاق" onClick={onClose}>
            <X aria-hidden />
          </button>
        </div>
        {children}
      </motion.div>
    </>
  );
}

function AddMemberSheet({
  onClose,
  onAdded,
}: {
  onClose: () => void;
  onAdded: (message: string) => void;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<StaffRole>("coach");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valid = name.trim().length >= 2 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  return (
    <Sheet label="إضافة عضو للفريق" onClose={onClose}>
      <div className="cc-team-form">
        <label>
          الاسم
          <input
            id="team-add-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="مثال: سارة المدربة"
          />
        </label>
        <label>
          البريد الإلكتروني
          <input
            id="team-add-email"
            type="email"
            dir="ltr"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@example.com"
          />
        </label>
        <span className="cc-team-form__label">المسؤولية (الدور)</span>
        <RolePicker value={role} onChange={setRole} />
        <p className="cc-team-form__sees">
          <ShieldCheck aria-hidden /> سيرى: {roleSections(role).join("، ")}
        </p>
        {error ? (
          <p className="cc-field__error" role="alert">
            {error}
          </p>
        ) : null}
        <button
          type="button"
          className="cc-team-form__submit"
          disabled={!valid || busy}
          onClick={async () => {
            setBusy(true);
            setError(null);
            try {
              const result = await inviteStaffMember({ email, displayName: name, staffRole: role });
              onAdded(
                result.mode === "existing"
                  ? `تمت إضافة ${name.trim()} بدور ${STAFF_ROLE_LABELS[role]}. يدخل بحسابه الحالي ثم يفتح maakfit.com/admin.`
                  : result.emailSent
                    ? `تمت إضافة ${name.trim()} بدور ${STAFF_ROLE_LABELS[role]} وأُرسل له رابط الدخول على ${email.trim()}.`
                    : `تمت إضافة ${name.trim()} بدور ${STAFF_ROLE_LABELS[role]}، لكن البريد لم يُرسل. اطلب منه الدخول من maakfit.com/auth ← «نسيت كلمة المرور» بنفس البريد.`,
              );
              onClose();
            } catch (err) {
              setError(err instanceof Error ? err.message : "تعذر إضافة العضو.");
            } finally {
              setBusy(false);
            }
          }}
        >
          <Mail aria-hidden /> {busy ? "جارٍ الإضافة…" : "إضافة وإرسال رابط الدخول"}
        </button>
      </div>
    </Sheet>
  );
}

export function AdminStaffManagementPanel({ section = "team" }: { section?: "team" | "roles" }) {
  const [rows, setRows] = useState<StaffMemberRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<AdminConfirmRequest | null>(null);
  const [passwordDialog, setPasswordDialog] = useState<PasswordDialogState | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [owner, setOwner] = useState<{ ownerId: string | null; isMe: boolean }>({
    ownerId: null,
    isMe: false,
  });

  const load = useCallback(async () => {
    if (section !== "team") {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [list, own] = await Promise.all([listStaffMembers(), fetchPlatformOwner()]);
      setRows(list);
      setOwner(own);
    } catch (err) {
      console.error(err);
      setError("تعذر تحميل قائمة الطاقم.");
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [section]);

  useEffect(() => {
    void load();
  }, [load]);

  const open = useMemo(() => rows.find((r) => r.userId === openId) ?? null, [rows, openId]);
  const activeCount = rows.filter((r) => r.status === "active").length;

  const openRoleChange = (row: StaffMemberRow, nextRole: StaffRole) => {
    if (nextRole === row.staffRole) return;
    setConfirm({
      title: "تغيير دور موظف",
      subjectLabel: row.displayName || row.email || row.userId,
      body: `سيتم تغيير دور هذا العضو في مركز التشغيل.`,
      impact: `سيرى بعد الحفظ: ${roleSections(nextRole).join("، ")}.`,
      diff: [
        {
          label: "الدور",
          before: STAFF_ROLE_LABELS[row.staffRole],
          after: STAFF_ROLE_LABELS[nextRole],
        },
      ],
      confirmLabel: "تأكيد تغيير الدور",
      tone: "danger",
      reasonRequired: true,
      reasonLabel: "سبب تغيير الدور (5 أحرف على الأقل)",
      onConfirm: async (reason) => {
        await updateStaffRole(row.userId, nextRole, reason ?? "");
        setNotice(
          `تم تغيير دور ${row.displayName || row.email} إلى ${STAFF_ROLE_LABELS[nextRole]}.`,
        );
        await load();
      },
    });
  };

  const openStatusChange = (row: StaffMemberRow) => {
    const next = row.status === "active" ? "inactive" : "active";
    setConfirm({
      title: next === "inactive" ? "إيقاف عضو" : "إعادة تفعيل عضو",
      subjectLabel: row.displayName || row.email || row.userId,
      body:
        next === "inactive"
          ? "لن يستطيع الدخول إلى لوحة الإدارة بعد الإيقاف. حسابه وبياناته تبقى كما هي."
          : "سيستعيد الدخول إلى لوحة الإدارة بنفس دوره.",
      impact: "يُسجَّل في سجل التدقيق.",
      confirmLabel: next === "inactive" ? "إيقاف العضو" : "إعادة التفعيل",
      tone: next === "inactive" ? "danger" : "primary",
      reasonRequired: true,
      reasonLabel: "السبب (5 أحرف على الأقل)",
      onConfirm: async (reason) => {
        await setStaffStatus(row.userId, next, reason ?? "");
        setNotice(next === "inactive" ? "تم إيقاف العضو." : "تمت إعادة تفعيل العضو.");
        await load();
      },
    });
  };

  return (
    <div dir="rtl" className="cc-focus-clients" style={{ gridColumn: "1 / -1" }}>
      <header className="cc-focus-clients__head">
        <div className="min-w-0 flex-1">
          <h1>الفريق</h1>
          <p>{loading ? "نحمّل الفريق…" : `${activeCount} عضو نشط · لكل عضو مسؤولية محددة`}</p>
        </div>
        {section === "team" ? (
          <button
            type="button"
            className="cc-focus-clients__add"
            onClick={() => setAdding(true)}
            aria-label="إضافة عضو"
          >
            <Plus aria-hidden />
            <span>إضافة عضو</span>
          </button>
        ) : null}
      </header>

      <AdminTeamHubTabs active={section === "roles" ? "roles" : "team"} />

      {section === "roles" ? <AdminStaffRolesMatrix /> : null}

      {section === "team" ? (
        <>
          {error ? <AdminErrorState message={error} onRetry={() => void load()} /> : null}
          {notice ? (
            <p className="cc-team-notice" role="status">
              <CheckCircle2 aria-hidden /> {notice}
            </p>
          ) : null}
          {!loading && !owner.ownerId ? (
            <section className="cc-owner-banner">
              <Crown aria-hidden />
              <div>
                <b>ثبّت حسابك كمالك للمنصة</b>
                <p>
                  حساب المالك لا يمكن إيقافه أو تغيير دوره أو حذفه من لوحة الإدارة، حتى من مدير آخر.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  setConfirm({
                    title: "تثبيت مالك المنصة",
                    body: "سيصبح حسابك الحالي مالك المنصة: مدير كامل دائم ومحمي. يمكن تثبيت مالك واحد فقط.",
                    impact: "لا يمكن التراجع عنه من لوحة الإدارة.",
                    confirmLabel: "تثبيت حسابي كمالك",
                    tone: "primary",
                    onConfirm: async () => {
                      await claimPlatformOwner();
                      setNotice("تم تثبيت حسابك كمالك للمنصة. حسابك محمي الآن.");
                      await load();
                    },
                  })
                }
              >
                تثبيت
              </button>
            </section>
          ) : null}
          {loading ? <AdminSkeletonRows rows={4} /> : null}
          {!loading && rows.length === 0 ? (
            <AdminEmptyState
              title="لا يوجد أعضاء بعد"
              body="اضغط «إضافة عضو» لإضافة مدرب أو موظف دعم أو مالية."
            />
          ) : null}
          {!loading && rows.length > 0 ? (
            <ul className="cc-focus-inbox__list">
              {rows.map((row) => {
                const tone = ROLE_TONE[row.staffRole];
                const name = row.displayName || row.email || "عضو";
                return (
                  <li key={row.userId}>
                    <button
                      type="button"
                      className="cc-team-row"
                      data-inactive={row.status !== "active"}
                      onClick={() => setOpenId(row.userId)}
                    >
                      <span className="cc-team-row__avatar">{initials(name)}</span>
                      <span className="cc-team-row__body">
                        <b>
                          <bdi>{name}</bdi>
                        </b>
                        <small>
                          <bdi>{row.email}</bdi>
                          {row.lastSignInAt
                            ? ` · آخر دخول ${formatAdminDate(row.lastSignInAt)}`
                            : " · لم يدخل بعد"}
                        </small>
                      </span>
                      <span
                        className="cc-team-row__role"
                        style={{ background: tone.bg, color: tone.fg }}
                      >
                        {row.userId === owner.ownerId ? (
                          <>
                            <Crown className="inline h-3 w-3" aria-hidden /> المالك
                          </>
                        ) : row.status === "active" ? (
                          STAFF_ROLE_LABELS[row.staffRole]
                        ) : (
                          "موقوف"
                        )}
                      </span>
                      <ChevronLeft className="cc-client-card__chev" aria-hidden />
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : null}

          <section className="cc-danger-zone" aria-label="منطقة حساسة">
            <h2 className="cc-danger-zone__title">حماية الفريق</h2>
            <p className="cc-muted">
              كل تغيير في الأدوار أو الحالة أو كلمات المرور يحتاج سبباً ويُسجَّل. لا يمكن إيقاف آخر
              مدير كامل، ولا يستطيع أحد تغيير دوره بنفسه.
            </p>
          </section>
        </>
      ) : null}

      <AnimatePresence>
        {adding ? (
          <AddMemberSheet
            onClose={() => setAdding(false)}
            onAdded={(m) => {
              setNotice(m);
              void load();
            }}
          />
        ) : null}
      </AnimatePresence>

      <AnimatePresence>
        {open ? (
          <Sheet label={open.displayName || open.email || "عضو"} onClose={() => setOpenId(null)}>
            <p className="cc-team-sheet__email">
              <bdi>{open.email}</bdi> · {open.status === "active" ? "نشط" : "موقوف"}
            </p>
            {open.userId === owner.ownerId ? (
              <p className="cc-owner-locked">
                <Lock aria-hidden /> حساب مالك المنصة محمي: مدير كامل دائم، لا يمكن تغيير دوره أو
                إيقافه.
              </p>
            ) : (
              <>
                <span className="cc-team-form__label">المسؤولية (الدور)</span>
                <RolePicker
                  value={open.staffRole}
                  onChange={(role) => openRoleChange(open, role)}
                />
              </>
            )}
            <p className="cc-team-form__sees">
              <ShieldCheck aria-hidden /> يرى الآن: {roleSections(open.staffRole).join("، ")}
            </p>
            <div className="cc-team-sheet__actions">
              <button
                type="button"
                disabled={open.status !== "active"}
                onClick={() => {
                  setNotice(null);
                  setPasswordDialog({ row: open });
                }}
              >
                تغيير كلمة المرور
              </button>
              <button
                type="button"
                className={open.status === "active" ? "is-danger" : undefined}
                disabled={open.userId === owner.ownerId}
                onClick={() => openStatusChange(open)}
              >
                <UserX aria-hidden /> {open.status === "active" ? "إيقاف العضو" : "إعادة التفعيل"}
              </button>
            </div>
          </Sheet>
        ) : null}
      </AnimatePresence>

      <AdminConfirmDialog request={confirm} onClose={() => setConfirm(null)} />
      <StaffPasswordDialog
        state={passwordDialog}
        onClose={() => setPasswordDialog(null)}
        onSaved={(label) => setNotice(`تم تحديث كلمة مرور ${label}.`)}
      />
    </div>
  );
}
