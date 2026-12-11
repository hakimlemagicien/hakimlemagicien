import { useEffect, useState } from "react";
import {
  AdminCard,
  AdminEmptyState,
  AdminErrorState,
  AdminSection,
} from "@/components/admin/AdminPage";
import { AdminSkeletonRows } from "@/components/admin/AdminConfirmDialog";
import { listAdminAuditEvents, type AdminAuditEvent } from "@/lib/admin/admin-audit-api";
import { formatRelativeAge } from "@/lib/admin/admin-status";
import { describeClientActivity, type ClientActivityKind } from "@/lib/admin/client-activity-present";
import { Activity, Crown, Dumbbell, UserRound, UtensilsCrossed, Wallet } from "lucide-react";
import "./client-360.css";

const KIND_ICON: Record<ClientActivityKind, typeof Activity> = {
  membership: Crown,
  payment: Wallet,
  training: Dumbbell,
  nutrition: UtensilsCrossed,
  profile: UserRound,
  other: Activity,
};

type Props = {
  clientId: string;
  limit?: number;
  compact?: boolean;
};

/** Unified activity timeline — audit-backed only, no fake events. */
export function ClientActivityPanel({ clientId, limit, compact = false }: Props) {
  const [rows, setRows] = useState<AdminAuditEvent[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    void listAdminAuditEvents({ subjectUserId: clientId })
      .then((events) => setRows(limit ? events.slice(0, limit) : events))
      .catch((err) => {
        console.error(err);
        setError("تعذر تحميل نشاط العميل.");
        setRows(null);
      })
      .finally(() => setLoading(false));
  }, [clientId, limit]);

  if (loading) return <AdminSkeletonRows rows={compact ? 2 : 4} />;
  if (error) return <AdminErrorState message={error} />;
  if (!rows || rows.length === 0) {
    return (
      <AdminEmptyState
        title="لا نشاط مسجّل"
        body="ستظهر هنا أحداث التدقيق والتشغيل المرتبطة بهذا العميل عند توفرها."
      />
    );
  }

  const content = (
    <ul className="cc-ci-timeline">
      {rows.map((row) => {
        const event = describeClientActivity(row);
        const Icon = KIND_ICON[event.kind];
        return (
          <li key={row.id}>
            <span className="cc-ci-timeline__icon" data-kind={event.kind} aria-hidden>
              <Icon />
            </span>
            <div className="cc-ci-timeline__body">
              <p className="cc-ci-timeline__title">{event.title}</p>
              {event.detail ? <p className="cc-ci-timeline__detail">{event.detail}</p> : null}
              <p className="cc-ci-timeline__meta">
                {formatRelativeAge(row.createdAt)} · {event.actor}
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );

  if (compact) return content;

  return (
    <AdminSection>
      <AdminCard>
        <h2 className="cc-section__title">النشاط</h2>
        <p className="cc-muted">كل ما حدث على حساب العميل، الأحدث أولاً.</p>
        {content}
      </AdminCard>
    </AdminSection>
  );
}
