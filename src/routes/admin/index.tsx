import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ActionInbox, ActivationSheet } from "@/components/admin/ActionInbox";
import {
  EMPTY_ACTION_INBOX,
  buildActionItems,
  dismissInboxItem,
  restoreInboxItem,
  fetchActionInbox,
  resolveUpgradeRequest,
  type ActionInboxPayload,
  type ActionItem,
} from "@/lib/admin/admin-action-inbox";
import {
  fetchAdminPaymentExceptions,
  type AdminPaymentExceptionRow,
} from "@/lib/admin/admin-billing-ops-api";
import { applyAdminMembershipOverride } from "@/lib/admin/admin-membership-override-api";
import {
  listAdminSupportTickets,
  type AdminSupportTicketListItem,
} from "@/lib/admin/admin-ops-api";
import { dayGreeting } from "@/lib/admin/admin-status";
import { fetchCoachingInbox } from "@/lib/platform/coaching-messaging-api";
import type { CoachingInboxRow } from "@/lib/platform/coaching-messaging";

/**
 * Admin home = action inbox: only what needs the coach now, ordered by urgency
 * (activation requests, VIP messages, payment issues → messages, clients without a program,
 * new members → renewals, program reviews). Analytics and settings live under «المزيد».
 */
export const Route = createFileRoute("/admin/")({
  ssr: false,
  head: () => ({ meta: [{ title: "ما يحتاجك الآن | MAAKFIT" }] }),
  component: AdminActionHome,
});

function AdminActionHome() {
  const [inbox, setInbox] = useState<ActionInboxPayload>(EMPTY_ACTION_INBOX);
  const [messages, setMessages] = useState<CoachingInboxRow[]>([]);
  const [support, setSupport] = useState<AdminSupportTicketListItem[]>([]);
  const [payments, setPayments] = useState<AdminPaymentExceptionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activating, setActivating] = useState<ActionItem | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const results = await Promise.allSettled([
      fetchActionInbox(),
      fetchCoachingInbox(),
      Promise.all([
        listAdminSupportTickets({ status: "received" }),
        listAdminSupportTickets({ status: "in_review" }),
      ]).then(([a, b]) => [...a, ...b]),
      fetchAdminPaymentExceptions(),
    ]);
    const [a, m, s, p] = results;
    if (a.status === "fulfilled") setInbox(a.value);
    if (m.status === "fulfilled") setMessages(m.value);
    if (s.status === "fulfilled") setSupport(s.value);
    if (p.status === "fulfilled") setPayments(p.value);
    const failed = results.filter((r) => r.status === "rejected").length;
    setError(failed ? "تعذر تحميل جزء من البيانات. اسحب للتحديث أو اضغط ↻." : null);
    setLoading(false);
  }, []);

  useEffect(() => {
    document.body.classList.add("cc-focus-home");
    return () => document.body.classList.remove("cc-focus-home");
  }, []);

  useEffect(() => {
    void load();
    const t = window.setInterval(() => void load(), 60_000);
    return () => window.clearInterval(t);
  }, [load]);

  const items = useMemo(
    () => buildActionItems({ inbox, messages, support, paymentExceptions: payments }),
    [inbox, messages, support, payments],
  );

  return (
    <>
      <ActionInbox
        items={items}
        loading={loading}
        error={error}
        greeting={`${dayGreeting()}، حكيم`}
        onRefresh={() => void load()}
        onActivate={setActivating}
        onDismiss={async (item) => {
          if (!item.dismissKey) return;
          await dismissInboxItem(item.dismissKey);
          await load();
        }}
        onRestore={async (item) => {
          if (!item.dismissKey) return;
          await restoreInboxItem(item.dismissKey);
          await load();
        }}
      />
      <ActivationSheet
        item={activating}
        onClose={() => setActivating(null)}
        onConfirm={async (tier, months) => {
          const req = activating?.activation;
          if (!req) return;
          await applyAdminMembershipOverride({
            clientId: req.user_id,
            tier,
            billingPeriodMonths: months,
            reason: `تفعيل بعد دفع واتساب${req.price_usd ? ` ($${Number(req.price_usd)})` : ""}`,
          });
          await resolveUpgradeRequest(req.id, "activated");
          setActivating(null);
          await load();
        }}
        onReject={async () => {
          const req = activating?.activation;
          if (!req) return;
          await resolveUpgradeRequest(req.id, "dismissed");
          setActivating(null);
          await load();
        }}
      />
    </>
  );
}
