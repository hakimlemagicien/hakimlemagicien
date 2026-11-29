import { Link, Outlet, useRouterState } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { Crown, MessageSquare, RefreshCw, Search } from "lucide-react";
import { AdminErrorState } from "@/components/admin/AdminPage";
import { formatRelativeAge, planLabel } from "@/lib/admin/admin-status";
import { sortCoachingInbox } from "@/lib/admin/admin-attention";
import {
  conversationStatusLabel,
  type CoachingConversationStatus,
  type CoachingInboxRow,
} from "@/lib/platform/coaching-messaging";
import { fetchCoachingInbox, watchCoachingUpdates } from "@/lib/platform/coaching-messaging-api";

type InboxFilter = "all" | "unread" | CoachingConversationStatus;

const FILTERS: Array<{ id: InboxFilter; label: string }> = [
  { id: "all", label: "الكل" },
  { id: "unread", label: "غير مقروءة" },
  { id: "waiting_for_reply", label: "تحتاج رد" },
];

export function AdminInboxLayout() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const activeId = pathname.startsWith("/admin/messages/")
    ? pathname.slice("/admin/messages/".length)
    : "";
  const threadOpen = Boolean(activeId);

  const [rows, setRows] = useState<CoachingInboxRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<InboxFilter>("all");
  const [vipOnly, setVipOnly] = useState(false);

  const load = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!opts?.silent) setLoading(true);
      setError(null);
      try {
        setRows(sortCoachingInbox(await fetchCoachingInbox({ search, status: null })));
      } catch (err) {
        console.error(err);
        setError("تعذر تحميل المحادثات. أعد المحاولة.");
        if (!opts?.silent) setRows([]);
      } finally {
        if (!opts?.silent) setLoading(false);
      }
    },
    [search],
  );

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 200);
    return () => window.clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    let timer: number | undefined;
    const debouncedSilentReload = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void load({ silent: true }), 600);
    };
    const stop = watchCoachingUpdates(debouncedSilentReload);
    return () => {
      window.clearTimeout(timer);
      stop();
    };
  }, [load]);

  const unreadCount = rows.filter((row) => row.unreadCount > 0).length;
  const waitingCount = rows.filter((row) => row.status === "waiting_for_reply").length;
  const visibleRows = useMemo(() => {
    if (filter === "unread") return rows.filter((row) => row.unreadCount > 0);
    if (filter === "all") return rows;
    return rows.filter((row) => row.status === filter);
  }, [filter, rows]);
  const activeRow = rows.find((row) => row.id === activeId) ?? null;

  const vipCount = rows.filter((row) => row.membershipTier?.toLowerCase() === "vip").length;
  const chips: Array<{ id: InboxFilter | "vip"; label: string; count: number }> = [
    { id: "all", label: "الكل", count: rows.length },
    { id: "waiting_for_reply", label: "تحتاج رد", count: waitingCount },
    { id: "unread", label: "غير مقروءة", count: unreadCount },
    { id: "vip", label: "VIP", count: vipCount },
  ];
  const listRows = vipOnly
    ? visibleRows.filter((row) => row.membershipTier?.toLowerCase() === "vip")
    : visibleRows;

  return (
    <div
      className={
        threadOpen ? "cc-inbox-page cc-focus-inbox is-thread" : "cc-inbox-page cc-focus-inbox"
      }
    >
      <header className="cc-focus-inbox__head">
        <div className="min-w-0 flex-1">
          <h1>الرسائل</h1>
          <p>
            {loading
              ? "نحمّل المحادثات…"
              : waitingCount
                ? `${waitingCount.toLocaleString("ar-AE")} ${waitingCount === 1 ? "محادثة تنتظر" : "محادثات تنتظر"} ردك`
                : "لا أحد ينتظر ردك الآن ✓"}
          </p>
        </div>
        <button
          type="button"
          className="cc-focus-inbox__icon"
          onClick={() => void load()}
          disabled={loading}
          aria-label="تحديث"
        >
          <RefreshCw className={loading ? "cc-spin-icon" : undefined} aria-hidden />
        </button>
      </header>

      <div className={threadOpen ? "cc-inbox is-thread" : "cc-inbox"}>
        <section className="cc-inbox__listpane" aria-label="قائمة المحادثات">
          <label className="cc-focus-inbox__search">
            <span className="cc-vh">بحث المحادثات</span>
            <Search aria-hidden />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="ابحث بالاسم أو البريد"
            />
          </label>
          <div className="cc-focus-inbox__chips" role="tablist" aria-label="تصفية المحادثات">
            {chips.map((chip) => {
              const active = chip.id === "vip" ? vipOnly : !vipOnly && filter === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={active ? "is-active" : undefined}
                  data-chip={chip.id}
                  onClick={() => {
                    if (chip.id === "vip") {
                      setVipOnly(true);
                      setFilter("all");
                    } else {
                      setVipOnly(false);
                      setFilter(chip.id);
                    }
                  }}
                >
                  {chip.id === "vip" ? <Crown aria-hidden /> : null}
                  {chip.label}
                  <b>{chip.count.toLocaleString("ar-AE")}</b>
                </button>
              );
            })}
          </div>
          {error ? <AdminErrorState message={error} onRetry={() => void load()} /> : null}
          {loading ? (
            <div className="cc-focus-inbox__list" aria-busy="true">
              {Array.from({ length: 6 }, (_, index) => (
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
          {!loading && listRows.length === 0 ? (
            <div className="cc-focus-clients__empty">
              <MessageSquare aria-hidden />
              <strong>{rows.length ? "لا محادثات في هذا الفلتر" : "لا توجد محادثات بعد"}</strong>
              <p>
                {rows.length
                  ? "اختر فلتراً آخر أو امسح البحث."
                  : "تبدأ المحادثة عندما يراسلك العميل من التطبيق، وتظهر هنا فوراً."}
              </p>
            </div>
          ) : null}
          {!loading && listRows.length > 0 ? (
            <ul className="cc-focus-inbox__list">
              {listRows.map((row, index) => {
                const tier = (row.membershipTier ?? "free").toLowerCase();
                const waiting = row.unreadCount > 0 || row.status === "waiting_for_reply";
                const fromCoach = row.lastActor === "coach";
                return (
                  <motion.li
                    key={row.id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.22, delay: Math.min(index, 10) * 0.025 }}
                  >
                    <Link
                      to="/admin/messages/$conversationId"
                      params={{ conversationId: row.id }}
                      className={[
                        "cc-focus-inbox__row",
                        activeId === row.id ? "is-active" : "",
                        waiting ? "is-waiting" : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      <span
                        className="cc-client-card__ring"
                        style={{ background: TIER_RING[tier] ?? TIER_RING.free }}
                      >
                        <span className="cc-focus-inbox__avatar">
                          {row.memberAvatarUrl ? (
                            <img src={row.memberAvatarUrl} alt="" />
                          ) : (
                            row.memberName.slice(0, 1)
                          )}
                        </span>
                      </span>
                      <span className="cc-focus-inbox__body">
                        <span className="cc-focus-inbox__line">
                          <strong>
                            <bdi>{row.memberName}</bdi>
                          </strong>
                          {tier !== "free" ? (
                            <span className="cc-client-card__plan" data-plan={tier}>
                              {tier === "vip" ? <Crown aria-hidden /> : null}
                              {planLabel(row.membershipTier)}
                            </span>
                          ) : null}
                          <em>{row.lastMessageAt ? formatRelativeAge(row.lastMessageAt) : ""}</em>
                        </span>
                        <span className="cc-focus-inbox__line">
                          <span className="cc-focus-inbox__preview">
                            {fromCoach ? <small>أنت: </small> : null}
                            {row.lastMessagePreview || "بدون رسائل بعد"}
                          </span>
                          {row.unreadCount > 0 ? (
                            <b className="cc-client-card__unread">{row.unreadCount}</b>
                          ) : waiting ? (
                            <i
                              className="cc-focus-inbox__dot"
                              aria-label={conversationStatusLabel(row.status)}
                            />
                          ) : null}
                        </span>
                      </span>
                    </Link>
                  </motion.li>
                );
              })}
            </ul>
          ) : null}
        </section>
        <section className="cc-inbox__threadpane" aria-label="المحادثة">
          <Outlet />
        </section>
      </div>
    </div>
  );
}

const TIER_RING: Record<string, string> = {
  vip: "#F5B800",
  premium: "#F26B1D",
  essential: "#10B981",
  free: "#E5DACB",
};
