import { Link } from "@tanstack/react-router";
import {
  ChevronRight,
  Crown,
  Dumbbell,
  Eye,
  IdCard,
  MessageCircle,
  MessageSquare,
  StickyNote,
  UtensilsCrossed,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import type { AdminClientOverview } from "@/lib/admin/admin-clients-api";
import { presentClientTrainingGoal } from "@/lib/admin/admin-client-goal";
import { AdminClientAvatar } from "@/components/admin/AdminClientAvatar";
import { formatAdminDate } from "@/lib/admin/admin-status";
import {
  clientAccountStatusLabel,
  normalizeClientAccountStatus,
} from "@/lib/admin/admin-client-account";
import { directoryPlanLabelAr } from "@/lib/admin/admin-client-ops";
import { getClientExperiencePreview } from "@/lib/admin/admin-command-center-api";
import { waLink } from "@/lib/admin/admin-action-inbox";
import { ClientInfoSheet } from "@/components/admin/ClientInfoSheet";
import { MISSING_AR, environmentLabelAr, trainingLevelLabelAr } from "@/lib/admin/client-intake";

type Props = {
  overview: AdminClientOverview;
  conversationId?: string | null;
  onAddNote?: () => void;
  /** Refresh the page data after a correction made from «معلومات العميل». */
  onUpdated?: () => Promise<void> | void;
};

const PLAN_RING: Record<string, string> = {
  vip: "#F5B800",
  premium: "#F26B1D",
  essential: "#10B981",
  free: "rgba(255,255,255,.25)",
};

/**
 * Client profile hero — Focus design: one dark card with identity, plan, the two things that
 * matter (training / nutrition ready) and one-tap actions. Everything else lives in the tabs below.
 */
export function Client360Header({ overview, conversationId, onAddNote, onUpdated }: Props) {
  const [infoOpen, setInfoOpen] = useState(false);
  const account = normalizeClientAccountStatus(overview.account_status);
  const plan = (overview.membership?.tier ?? "free").toLowerCase();
  const [profileMeta, setProfileMeta] = useState<{
    gender: string | null;
    level: string | null;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    void getClientExperiencePreview(overview.id)
      .then((preview) => {
        if (!cancelled && preview)
          setProfileMeta({ gender: preview.client.gender, level: preview.client.level });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [overview.id]);

  const firstName = (overview.full_name ?? "").trim().split(/\s+/)[0] ?? "";
  const whatsapp = waLink(overview.phone, `أهلاً ${firstName} 👋 معك الكوتش حكيم من MAAKFIT.`);
  const facts = [
    presentClientTrainingGoal(overview.goal).displayAr,
    profileMeta?.gender === "female" ? "أنثى" : profileMeta?.gender === "male" ? "ذكر" : null,
    profileMeta?.level ? trainingLevelLabelAr(profileMeta.level) : null,
    overview.training_type ? environmentLabelAr(overview.training_type) : null,
    `انضم ${formatAdminDate(overview.created_at)}`,
  ].filter((fact) => fact && fact !== MISSING_AR);
  const ends = overview.membership?.ends_at;

  return (
    <div className="cc-focus-profile">
      <Link to="/admin/clients" search={{ q: undefined }} className="cc-focus-profile__back">
        <ChevronRight aria-hidden />
        العملاء
      </Link>

      <header className="cc-focus-profile__hero">
        <div className="cc-focus-profile__identity">
          <span
            className="cc-focus-profile__ring"
            style={{ background: PLAN_RING[plan] ?? PLAN_RING.free }}
          >
            <AdminClientAvatar
              name={overview.full_name}
              avatarPath={overview.avatar_path}
              size="lg"
            />
          </span>
          <div className="min-w-0 flex-1">
            <div className="cc-focus-profile__name">
              <h2>
                <bdi>{overview.full_name || "بدون اسم"}</bdi>
              </h2>
              <span className="cc-focus-profile__plan" data-plan={plan}>
                {plan === "vip" ? <Crown aria-hidden /> : null}
                {directoryPlanLabelAr(plan)}
              </span>
            </div>
            <p className="cc-focus-profile__contact">
              <bdi>{overview.email || overview.phone || "بدون بريد"}</bdi>
            </p>
            <p className="cc-focus-profile__facts">{facts.join(" · ")}</p>
          </div>
        </div>

        {account !== "active" ? (
          <p className="cc-focus-profile__account">{clientAccountStatusLabel(account)}</p>
        ) : null}

        <div className="cc-focus-profile__status">
          <StatusTile
            to="training"
            clientId={overview.id}
            icon={<Dumbbell aria-hidden />}
            label="التدريب"
            value={
              overview.assignment ? overview.assignment.name_ar || "برنامج نشط" : "بدون برنامج"
            }
            ok={Boolean(overview.assignment)}
          />
          <StatusTile
            to="nutrition"
            clientId={overview.id}
            icon={<UtensilsCrossed aria-hidden />}
            label="التغذية"
            value={overview.nutrition_assignment ? "خطة جاهزة" : "بدون خطة"}
            ok={Boolean(overview.nutrition_assignment)}
          />
          <StatusTile
            to="membership"
            clientId={overview.id}
            icon={<Crown aria-hidden />}
            label="الاشتراك"
            value={plan === "free" ? "مجاني" : ends ? `حتى ${formatAdminDate(ends)}` : "مفعّل"}
            ok={plan !== "free"}
          />
        </div>

        <div className="cc-focus-profile__actions">
          <button type="button" className="is-info" onClick={() => setInfoOpen(true)}>
            <IdCard aria-hidden />
            <span>معلومات العميل</span>
          </button>
          {whatsapp ? (
            <a href={whatsapp} target="_blank" rel="noopener noreferrer" className="is-wa">
              <MessageCircle aria-hidden />
              <span>واتساب</span>
            </a>
          ) : null}
          {conversationId ? (
            <Link to="/admin/messages/$conversationId" params={{ conversationId }}>
              <MessageSquare aria-hidden />
              <span>إرسال رسالة</span>
            </Link>
          ) : null}
          <Link
            to="/admin/clients/$clientId"
            params={{ clientId: overview.id }}
            search={{ tab: "membership" }}
            hash="cc-membership-control"
          >
            <Crown aria-hidden />
            <span>تغيير العضوية</span>
          </Link>
          {onAddNote ? (
            <button type="button" onClick={onAddNote}>
              <StickyNote aria-hidden />
              <span>إضافة ملاحظة</span>
            </button>
          ) : (
            <Link
              to="/admin/clients/$clientId"
              params={{ clientId: overview.id }}
              search={{ tab: "notes" }}
            >
              <StickyNote aria-hidden />
              <span>إضافة ملاحظة</span>
            </Link>
          )}
          <Link
            to="/admin/client-preview/$clientId"
            params={{ clientId: overview.id }}
            search={{ screen: "home" }}
          >
            <Eye aria-hidden />
            <span>كتجربة العميل</span>
          </Link>
        </div>
      </header>
      <ClientInfoSheet
        open={infoOpen}
        onOpenChange={setInfoOpen}
        overview={overview}
        onUpdated={async () => {
          await onUpdated?.();
        }}
      />
    </div>
  );
}

function StatusTile({
  to,
  clientId,
  icon,
  label,
  value,
  ok,
}: {
  to: "training" | "nutrition" | "membership";
  clientId: string;
  icon: ReactNode;
  label: string;
  value: string;
  ok: boolean;
}) {
  return (
    <Link
      to="/admin/clients/$clientId"
      params={{ clientId }}
      search={{ tab: to }}
      className={ok ? "cc-focus-profile__tile is-ok" : "cc-focus-profile__tile is-missing"}
    >
      <span className="cc-focus-profile__tile-icon">{icon}</span>
      <span className="cc-focus-profile__tile-label">
        <i aria-hidden />
        {label}
      </span>
      <strong>{value}</strong>
    </Link>
  );
}
