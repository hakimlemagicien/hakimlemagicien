import { Link } from "@tanstack/react-router";
import {
  CheckCircle2,
  ChevronLeft,
  Clock,
  Dumbbell,
  StickyNote,
  Target,
  Utensils,
} from "lucide-react";
import type { ReactNode } from "react";
import type { AdminClientOverview } from "@/lib/admin/admin-clients-api";
import type { AdminCoachNote } from "@/lib/admin/admin-notes-api";
import type { AdminConfirmRequest } from "@/components/admin/AdminConfirmDialog";
import { ClientAttentionAlerts } from "@/components/admin/ClientAttentionAlerts";
import { ClientActivityPanel } from "@/components/admin/ClientActivityPanel";
import { ClientTrainingGoalCard } from "@/components/admin/ClientTrainingGoalCard";
import { presentClientTrainingGoal } from "@/lib/admin/admin-client-goal";
import { clientNutritionSummary, type ClientAttentionAlert } from "@/lib/admin/admin-client-ops";
import { formatAdminActivityStamp, formatRelativeAge } from "@/lib/admin/admin-status";

type Props = {
  clientId: string;
  overview: AdminClientOverview;
  alerts: ClientAttentionAlert[];
  notesPreview: AdminCoachNote[];
  conversationId?: string | null;
  onUpdated: () => Promise<void> | void;
  onConfirm: (request: AdminConfirmRequest) => void;
};

/**
 * Client overview — Focus layout. The hero card above already shows plan, training (التدريب),
 * nutrition and membership (العضوية) status plus contact actions, so this tab only adds:
 * what needs attention, a 2×2 snapshot, the goal editor, the latest note and recent activity.
 */
export function ClientOverviewWorkspace({
  clientId,
  overview,
  alerts,
  notesPreview,
  onUpdated,
  onConfirm,
}: Props) {
  const goal = presentClientTrainingGoal(overview.goal);
  const lastActivity =
    overview.last_workout_at || overview.last_nutrition_at || overview.coaching?.last_message_at;

  return (
    <div className="cc-focus-overview">
      {alerts.length ? (
        <section className="cc-focus-overview__alerts" aria-labelledby="attention-heading">
          <h2 id="attention-heading" className="cc-focus-overview__title">
            يحتاج انتباهك
          </h2>
          <ClientAttentionAlerts alerts={alerts} />
        </section>
      ) : (
        <p className="cc-focus-overview__calm" role="status">
          <CheckCircle2 aria-hidden />
          لا شيء يحتاج انتباهك مع هذا العميل الآن
        </p>
      )}

      <section className="cc-focus-overview__grid" aria-label="ملخص العميل">
        <Stat icon={<Target aria-hidden />} label="الهدف" value={goal.displayAr} />
        <Stat
          icon={<Dumbbell aria-hidden />}
          label="آخر تمرين"
          value={
            overview.last_workout_at
              ? formatRelativeAge(overview.last_workout_at)
              : "لا بيانات تقدم كافية بعد"
          }
        />
        <Stat
          icon={<Utensils aria-hidden />}
          label="التغذية"
          value={clientNutritionSummary(overview)}
        />
        <Stat
          icon={<Clock aria-hidden />}
          label="آخر نشاط"
          value={lastActivity ? formatAdminActivityStamp(lastActivity) : "لا نشاط بعد"}
        />
      </section>

      <ClientTrainingGoalCard overview={overview} onUpdated={onUpdated} onConfirm={onConfirm} />

      <Link
        to="/admin/clients/$clientId"
        params={{ clientId }}
        search={{ tab: "notes" }}
        className="cc-focus-overview__note"
      >
        <span className="cc-focus-overview__note-icon">
          <StickyNote aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <b>ملاحظات المدرب</b>
          <small>
            {notesPreview[0] ? notesPreview[0].body : "لا ملاحظات داخلية بعد — اضغط لإضافة ملاحظة"}
          </small>
        </span>
        <ChevronLeft aria-hidden className="cc-focus-overview__chev" />
      </Link>

      <section className="cc-focus-overview__activity" aria-labelledby="activity-heading">
        <div className="cc-focus-overview__row">
          <h2 id="activity-heading" className="cc-focus-overview__title">
            آخر الأنشطة
          </h2>
          <Link to="/admin/clients/$clientId" params={{ clientId }} search={{ tab: "activity" }}>
            عرض الكل
          </Link>
        </div>
        <ClientActivityPanel clientId={clientId} limit={4} compact />
      </section>
    </div>
  );
}

function Stat({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <article className="cc-focus-overview__stat">
      <span className="cc-focus-overview__stat-icon">{icon}</span>
      <span className="cc-focus-overview__stat-label">{label}</span>
      <strong>{value}</strong>
    </article>
  );
}
