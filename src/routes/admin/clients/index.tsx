import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { AnimatePresence, motion } from "framer-motion";
import {
  ChevronLeft,
  ChevronRight,
  Crown,
  Search,
  SlidersHorizontal,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  AdminEmptyState,
  AdminErrorState,
  AdminStatusBadge,
  AdminTable,
} from "@/components/admin/AdminPage";
import { AdminConfirmDialog } from "@/components/admin/AdminConfirmDialog";
import {
  ADMIN_CLIENT_MIN_QUERY,
  ADMIN_CLIENT_PAGE_SIZE,
  searchAdminClients,
  type AdminClientListItem,
  type AdminClientSearchResult,
} from "@/lib/admin/admin-clients-api";
import {
  buildClientDirectorySummary,
  clientNeedsAttention,
  directoryOperationalLabel,
  directoryOperationalStatus,
  directoryOperationalTone,
  directoryPlanLabelAr,
  directoryPlanTone,
  paginationPages,
} from "@/lib/admin/admin-client-ops";
import { formatAdminActivityStamp } from "@/lib/admin/admin-status";
import { AdminClientAvatar } from "@/components/admin/AdminClientAvatar";

type ClientsSearch = { q?: string };
type ClientSort = "joined" | "activity" | "unread";
type DirectoryTab = "all" | "active" | "paused" | "attention";

export const Route = createFileRoute("/admin/clients/")({
  ssr: false,
  validateSearch: (search: Record<string, unknown>): ClientsSearch => ({
    q: typeof search.q === "string" ? search.q : undefined,
  }),
  head: () => ({ meta: [{ title: "العملاء | مركز التشغيل" }] }),
  component: AdminClientsPage,
});

function AdminClientsPage() {
  const { q } = Route.useSearch();
  const navigate = useNavigate({ from: "/admin/clients/" });
  const [value, setValue] = useState(q ?? "");
  const [result, setResult] = useState<AdminClientSearchResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [offset, setOffset] = useState(0);
  const [onboardingFilter, setOnboardingFilter] = useState<"all" | "complete" | "incomplete">(
    "all",
  );
  const [planFilter, setPlanFilter] = useState<"all" | "vip" | "premium" | "essential" | "free">(
    "all",
  );
  const [sort, setSort] = useState<ClientSort>("joined");
  const [accountFilter, setAccountFilter] = useState<
    "daily" | "all" | "active" | "suspended" | "archived"
  >("all");
  const [attentionFilter, setAttentionFilter] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [signupOpen, setSignupOpen] = useState(false);

  const directoryTab: DirectoryTab = attentionFilter
    ? "attention"
    : accountFilter === "active"
      ? "active"
      : accountFilter === "suspended"
        ? "paused"
        : "all";

  useEffect(() => {
    setValue(q ?? "");
  }, [q]);

  useEffect(() => {
    const query = value.trim();
    const timer = window.setTimeout(() => {
      const nextQ = query || undefined;
      const currentQ = (q ?? "").trim() || undefined;
      if (currentQ === nextQ) return;
      void navigate({ search: { q: nextQ }, replace: true });
    }, 280);
    return () => window.clearTimeout(timer);
  }, [value, navigate, q]);

  useEffect(() => {
    setOffset(0);
  }, [q, onboardingFilter, planFilter, accountFilter, attentionFilter]);

  const query = (q ?? "").trim();
  const blocked = query.length > 0 && query.length < ADMIN_CLIENT_MIN_QUERY;

  useEffect(() => {
    if (blocked) {
      setResult(null);
      setError(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    void searchAdminClients(query, {
      onboarding: onboardingFilter === "all" ? undefined : onboardingFilter,
      plan: planFilter === "all" ? undefined : planFilter,
      accountStatus:
        accountFilter === "daily" ? undefined : accountFilter === "all" ? "all" : accountFilter,
      offset,
    })
      .then((next) => {
        if (!cancelled) setResult(next);
      })
      .catch((err) => {
        console.error(err);
        if (!cancelled) {
          setError("تعذر تحميل العملاء. أعد المحاولة.");
          setResult(null);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [q, onboardingFilter, planFilter, accountFilter, blocked, offset]);

  const filteredRows = useMemo(() => {
    const base = result?.rows ?? [];
    if (!attentionFilter) return base;
    return base.filter(clientNeedsAttention);
  }, [result, attentionFilter]);

  const rows = useMemo(() => sortClientRows(filteredRows, sort), [filteredRows, sort]);

  const summary = useMemo(
    () => buildClientDirectorySummary(result?.rows ?? [], result?.totalCount ?? 0),
    [result],
  );

  const extraFiltersActive =
    onboardingFilter !== "all" ||
    planFilter !== "all" ||
    sort !== "joined" ||
    accountFilter === "daily" ||
    accountFilter === "archived";

  const hasActiveFilters = extraFiltersActive || directoryTab !== "all";

  const setDirectoryTab = (tab: DirectoryTab) => {
    setAttentionFilter(tab === "attention");
    if (tab === "active") setAccountFilter("active");
    else if (tab === "paused") setAccountFilter("suspended");
    else setAccountFilter("all");
  };

  const clearFilters = () => {
    setOnboardingFilter("all");
    setPlanFilter("all");
    setAttentionFilter(false);
    setSort("joined");
    setAccountFilter("all");
  };

  const totalCount = result?.totalCount ?? 0;
  const pageSize = ADMIN_CLIENT_PAGE_SIZE;
  const currentPage = Math.floor(offset / pageSize) + 1;
  const pageCount = Math.max(1, Math.ceil(totalCount / pageSize));
  const rangeStart = totalCount === 0 ? 0 : offset + 1;
  const rangeEnd = Math.min(offset + (result?.rows.length ?? 0), totalCount);

  const tabs: Array<{
    id: DirectoryTab | "incomplete";
    label: string;
    count: number;
    dot?: string;
  }> = [
    { id: "all", label: "الكل", count: summary.totalClients },
    { id: "active", label: "نشط", count: summary.activeClients, dot: "#16A34A" },
    { id: "attention", label: "متابعة", count: summary.needsAttention, dot: "#F26B1D" },
    { id: "incomplete", label: "غير مكتمل", count: summary.incompleteOnboarding, dot: "#A8A29E" },
  ];
  const activeTab =
    onboardingFilter === "incomplete" && directoryTab === "all" ? "incomplete" : directoryTab;
  const plans: Array<[typeof planFilter, string]> = [
    ["all", "كل الباقات"],
    ["vip", "VIP"],
    ["premium", "PRO"],
    ["essential", "PLUS"],
    ["free", "FREE"],
  ];

  return (
    <div dir="rtl" className="cc-focus-clients" style={{ gridColumn: "1 / -1" }}>
      {/* header */}
      <header className="cc-focus-clients__head">
        <div className="min-w-0 flex-1">
          <h1>العملاء</h1>
          <p>
            إدارة العملاء ومتابعة تقدمهم
            {result ? <> · {totalCount.toLocaleString("ar-AE")} عميل</> : null}
          </p>
        </div>
        <button
          type="button"
          className="cc-focus-clients__add"
          onClick={() => setSignupOpen(true)}
          aria-label="إضافة عميل"
        >
          <UserPlus aria-hidden />
          <span>إضافة عميل</span>
        </button>
      </header>

      {/* search + filters */}
      <div className="cc-focus-clients__search">
        <label className="cc-focus-clients__field">
          <Search aria-hidden />
          <input
            type="search"
            aria-label="بحث العملاء"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            placeholder="ابحث بالاسم أو البريد أو الهاتف"
          />
          {value ? (
            <button type="button" aria-label="مسح البحث" onClick={() => setValue("")}>
              <X aria-hidden />
            </button>
          ) : null}
        </label>
        <button
          type="button"
          className={
            extraFiltersActive ? "cc-focus-clients__filter is-on" : "cc-focus-clients__filter"
          }
          onClick={() => setFiltersOpen(true)}
          aria-label="تصفية وترتيب"
          aria-expanded={filtersOpen}
        >
          <SlidersHorizontal aria-hidden />
          {extraFiltersActive ? <i aria-hidden /> : null}
        </button>
      </div>

      {/* status chips = live counters + filters */}
      <div className="cc-focus-clients__tabs" role="tablist" aria-label="حالة العملاء">
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={active ? "is-active" : undefined}
              onClick={() => {
                if (tab.id === "incomplete") {
                  setDirectoryTab("all");
                  setOnboardingFilter("incomplete");
                } else {
                  setOnboardingFilter("all");
                  setDirectoryTab(tab.id);
                }
              }}
            >
              <b>{result ? tab.count.toLocaleString("ar-AE") : "–"}</b>
              <span>
                {tab.dot ? <i style={{ background: tab.dot }} aria-hidden /> : null}
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>

      {/* plan chips */}
      <div className="cc-focus-clients__plans" aria-label="الباقة">
        {plans.map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={planFilter === id}
            className={planFilter === id ? "is-active" : undefined}
            data-plan={id}
            onClick={() => setPlanFilter(id)}
          >
            {id === "vip" ? <Crown aria-hidden /> : null}
            {label}
          </button>
        ))}
        {hasActiveFilters ? (
          <button type="button" className="is-clear" onClick={clearFilters}>
            <X aria-hidden /> مسح الفلاتر
          </button>
        ) : null}
      </div>

      {blocked ? (
        <AdminEmptyState
          title="أكمل البحث"
          body="أدخل حرفين على الأقل أو امسح الحقل لتصفح الصفحة."
        />
      ) : null}
      {error ? (
        <AdminErrorState message={error} onRetry={() => void navigate({ search: { q } })} />
      ) : null}

      {loading ? (
        <div className="cc-focus-clients__list" aria-busy="true">
          {Array.from({ length: 7 }, (_, index) => (
            <div key={index} className="cc-focus-clients__skeleton">
              <span />
              <div>
                <span />
                <span />
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {!loading && result && rows.length === 0 && !blocked ? (
        <div className="cc-focus-clients__empty">
          <Users aria-hidden />
          <strong>لا نتائج</strong>
          <p>لا يوجد عميل مطابق لهذه التصفية.</p>
          {hasActiveFilters ? (
            <button
              type="button"
              className="cc-btn cc-btn--ghost cc-btn--compact"
              onClick={clearFilters}
            >
              مسح الفلاتر
            </button>
          ) : null}
        </div>
      ) : null}

      {!loading && result && rows.length > 0 ? (
        <>
          <div className="cc-table-panel">
            <div className="cc-table-wrap cc-table-wrap--desktop">
              <AdminTable>
                <thead>
                  <tr>
                    <th>العميل</th>
                    <th>الحالة</th>
                    <th>العضوية</th>
                    <th>التدريب</th>
                    <th>التغذية</th>
                    <th>آخر نشاط</th>
                    <th>الإجراءات</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <ClientDirectoryRow key={row.id} row={row} />
                  ))}
                </tbody>
              </AdminTable>
            </div>

            <div className="cc-client-card-list cc-focus-clients__list">
              {rows.map((row, index) => (
                <ClientDirectoryCard key={row.id} row={row} index={index} />
              ))}
            </div>
          </div>

          <div className="cc-focus-clients__pager">
            <button
              type="button"
              disabled={currentPage <= 1 || loading}
              onClick={() => setOffset(Math.max(0, offset - pageSize))}
              aria-label="الصفحة السابقة"
            >
              <ChevronRight aria-hidden />
            </button>
            <p>
              {rangeStart.toLocaleString("ar-AE")}–{rangeEnd.toLocaleString("ar-AE")} من{" "}
              {totalCount.toLocaleString("ar-AE")}
              {pageCount > 1 ? (
                <small>
                  {" "}
                  · صفحة {currentPage} من {pageCount}
                </small>
              ) : null}
            </p>
            <button
              type="button"
              disabled={currentPage >= pageCount || loading || !result.truncated}
              onClick={() => setOffset(offset + pageSize)}
              aria-label="الصفحة التالية"
            >
              <ChevronLeft aria-hidden />
            </button>
          </div>
        </>
      ) : null}

      {/* filters sheet */}
      <AnimatePresence>
        {filtersOpen ? (
          <>
            <motion.div
              className="fixed inset-0 bg-black/40"
              style={{ zIndex: 80 }}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setFiltersOpen(false)}
            />
            <motion.div
              dir="rtl"
              role="dialog"
              aria-modal="true"
              aria-label="تصفية وترتيب"
              className="cc-focus-clients__sheet"
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ type: "spring", stiffness: 320, damping: 32 }}
            >
              <div className="cc-focus-clients__sheet-head">
                <strong>تصفية وترتيب</strong>
                <button type="button" aria-label="إغلاق" onClick={() => setFiltersOpen(false)}>
                  <X aria-hidden />
                </button>
              </div>
              <label className="cc-filter">
                <span>الخطة</span>
                <select
                  value={planFilter}
                  onChange={(event) => setPlanFilter(event.target.value as typeof planFilter)}
                >
                  <option value="all">الكل</option>
                  <option value="vip">Internal VIP</option>
                  <option value="premium">PRO</option>
                  <option value="essential">PLUS</option>
                  <option value="free">FREE</option>
                </select>
              </label>
              <label className="cc-filter">
                <span>الحالة</span>
                <select
                  value={accountFilter}
                  onChange={(event) => setAccountFilter(event.target.value as typeof accountFilter)}
                >
                  <option value="daily">التشغيل اليومي</option>
                  <option value="all">الكل</option>
                  <option value="active">نشط</option>
                  <option value="suspended">موقوف</option>
                  <option value="archived">مؤرشف</option>
                </select>
              </label>
              <label className="cc-filter">
                <span>التسجيل</span>
                <select
                  value={onboardingFilter}
                  onChange={(event) =>
                    setOnboardingFilter(event.target.value as typeof onboardingFilter)
                  }
                >
                  <option value="all">الكل</option>
                  <option value="complete">مكتمل</option>
                  <option value="incomplete">غير مكتمل</option>
                </select>
              </label>
              <label className="cc-filter">
                <span>ترتيب الصفحة</span>
                <select
                  value={sort}
                  onChange={(event) => setSort(event.target.value as ClientSort)}
                >
                  <option value="joined">تاريخ الانضمام</option>
                  <option value="activity">آخر نشاط</option>
                  <option value="unread">غير مقروء</option>
                </select>
              </label>
              <div className="cc-focus-clients__sheet-actions">
                <button type="button" className="cc-btn cc-btn--ghost" onClick={clearFilters}>
                  مسح الفلاتر
                </button>
                <button
                  type="button"
                  className="cc-btn cc-btn--primary"
                  onClick={() => setFiltersOpen(false)}
                >
                  عرض النتائج
                </button>
              </div>
            </motion.div>
          </>
        ) : null}
      </AnimatePresence>

      {signupOpen ? (
        <AdminConfirmDialog
          request={{
            title: "إضافة عميل",
            body: "لا يمكن إنشاء حساب عميل من لوحة الإدارة. الحساب يُنشأ عندما يسجّل العميل في التطبيق أو الاختبار.",
            impact: "افتح صفحة التسجيل لنسخ الرابط أو لمرافقة العميل أثناء إنشائه لحسابه.",
            confirmLabel: "فتح صفحة التسجيل",
            onConfirm: () => {
              window.open("/quiz", "_blank", "noopener,noreferrer");
            },
          }}
          onClose={() => setSignupOpen(false)}
        />
      ) : null}
    </div>
  );
}

function ClientDirectoryRow({ row }: { row: AdminClientListItem }) {
  const status = directoryOperationalStatus(row);

  return (
    <tr>
      <td>
        <Link
          to="/admin/clients/$clientId"
          params={{ clientId: row.id }}
          className="cc-client-directory__identity"
        >
          <AdminClientAvatar name={row.fullName} avatarPath={row.avatarPath} />
          <div>
            <strong>{row.fullName || "بدون اسم"}</strong>
            <span className="cc-meta">{row.email || row.phone || "—"}</span>
          </div>
        </Link>
      </td>
      <td>
        <AdminStatusBadge tone={directoryOperationalTone(status)}>
          {directoryOperationalLabel(status)}
        </AdminStatusBadge>
      </td>
      <td>
        {row.membershipPlan ? (
          <AdminStatusBadge tone={directoryPlanTone(row.membershipPlan)}>
            {directoryPlanLabelAr(row.membershipPlan)}
          </AdminStatusBadge>
        ) : (
          "—"
        )}
      </td>
      <td className="cc-muted" title="حالة الالتزام غير متوفرة في قائمة العملاء">
        —
      </td>
      <td className="cc-muted" title="حالة الالتزام غير متوفرة في قائمة العملاء">
        —
      </td>
      <td className="cc-meta">{formatAdminActivityStamp(row.lastActivityAt)}</td>
      <td>
        <ClientRowMenu clientId={row.id} />
      </td>
    </tr>
  );
}

const PLAN_RING: Record<string, string> = {
  vip: "#F5B800",
  premium: "#F26B1D",
  essential: "#10B981",
  free: "#E5DACB",
};

function ClientDirectoryCard({ row, index }: { row: AdminClientListItem; index: number }) {
  const status = directoryOperationalStatus(row);
  const plan = (row.membershipPlan ?? "free").toLowerCase();
  const unread = row.unreadCoachingCount;
  const statusColor =
    status === "attention" ? "#F26B1D" : status === "paused" ? "#A8A29E" : "#16A34A";

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, delay: Math.min(index, 10) * 0.025 }}
    >
      <Link
        to="/admin/clients/$clientId"
        params={{ clientId: row.id }}
        search={{ tab: "overview" }}
        className="cc-client-card"
        aria-label={`فتح العميل ${row.fullName || ""}`}
      >
        <span
          className="cc-client-card__ring"
          style={{ background: PLAN_RING[plan] ?? PLAN_RING.free }}
        >
          <AdminClientAvatar name={row.fullName} avatarPath={row.avatarPath} />
        </span>
        <div className="cc-client-card__body">
          <div className="cc-client-card__line">
            <strong>
              <bdi>{row.fullName || "بدون اسم"}</bdi>
            </strong>
            {row.membershipPlan && plan !== "free" ? (
              <span className="cc-client-card__plan" data-plan={plan}>
                {plan === "vip" ? <Crown aria-hidden /> : null}
                {directoryPlanLabelAr(row.membershipPlan)}
              </span>
            ) : null}
          </div>
          <p className="cc-meta">
            <i style={{ background: statusColor }} aria-hidden />
            {directoryOperationalLabel(status)} ·{" "}
            {row.lastActivityAt ? formatAdminActivityStamp(row.lastActivityAt) : "لم يبدأ بعد"}
          </p>
        </div>
        {unread > 0 ? (
          <span className="cc-client-card__unread" aria-label={`${unread} رسالة غير مقروءة`}>
            {unread}
          </span>
        ) : (
          <ChevronLeft className="cc-client-card__chev" aria-hidden />
        )}
      </Link>
    </motion.div>
  );
}

function ClientRowMenu({ clientId }: { clientId: string }) {
  return (
    <details className="cc-row-menu">
      <summary className="cc-row-menu__trigger" aria-label="إجراءات العميل">
        ⋮
      </summary>
      <div className="cc-row-menu__panel">
        <Link to="/admin/clients/$clientId" params={{ clientId }}>
          فتح العميل
        </Link>
        <Link to="/admin/clients/$clientId" params={{ clientId }} search={{ tab: "training" }}>
          التدريب
        </Link>
        <Link to="/admin/clients/$clientId" params={{ clientId }} search={{ tab: "nutrition" }}>
          التغذية
        </Link>
        <Link to="/admin/clients/$clientId" params={{ clientId }} search={{ tab: "membership" }}>
          العضوية والفوترة
        </Link>
        <Link to="/admin/clients/$clientId" params={{ clientId }} search={{ tab: "notes" }}>
          الملاحظات
        </Link>
      </div>
    </details>
  );
}

function sortClientRows(rows: AdminClientListItem[], sort: ClientSort): AdminClientListItem[] {
  const copy = [...rows];
  if (sort === "activity") {
    return copy.sort((a, b) => (b.lastActivityAt ?? "").localeCompare(a.lastActivityAt ?? ""));
  }
  if (sort === "unread") {
    return copy.sort(
      (a, b) =>
        b.unreadCoachingCount - a.unreadCoachingCount ||
        Number(b.waitingCoaching) - Number(a.waitingCoaching),
    );
  }
  return copy;
}
