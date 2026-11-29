import { Gift, Timer } from "lucide-react";
import { useMembership } from "@/hooks/useMembership";
import { useWelcomeOffer } from "@/hooks/useWelcomeOffer";
import { TRIAL_MONTH, formatOfficialTotal } from "@/lib/pricing-presentation";
import { SITE_WHATSAPP_URL } from "@/lib/site-legal";
import { logUpgradeRequest } from "@/lib/platform/upgrade-request-api";

/**
 * Top of the plans sheet/page (no long scroll needed):
 *  - 48h welcome offer countdown (free accounts, real deadline)
 *  - one-month PLUS trial, activated via WhatsApp
 */
export function UpgradeTopStrip({ onAction }: { onAction?: () => void }) {
  const { tier } = useMembership();
  const welcome = useWelcomeOffer();
  if (tier !== "free") return null;

  const trialMsg = [
    "مرحباً كوتش حكيم 👋",
    `أريد تجربة شهر واحد من باقة PLUS (${formatOfficialTotal(TRIAL_MONTH.priceUsd)}) في MAAKFIT.`,
    welcome.email ? `بريد حسابي: ${welcome.email}` : null,
  ]
    .filter(Boolean)
    .join("\n");

  return (
    <div className="mb-3 space-y-2" dir="rtl">
      {welcome.active ? (
        <div className="flex items-center gap-2.5 rounded-2xl border border-[#FFD8BD] bg-[#FFF4EB] px-3 py-2.5">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-primary text-white">
            <Gift className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1 text-right">
            <p className="font-[Tajawal] text-[12px] font-extrabold text-[#0F172A]">
              عرض الترحيب: خصم 20% على 3 و6 أشهر
            </p>
            <p className="flex items-center gap-1 font-[Tajawal] text-[11px] font-bold text-primary">
              <Timer className="h-3.5 w-3.5" />
              ينتهي خلال{" "}
              <span dir="ltr" className="tabular-nums">
                {welcome.clock}
              </span>
            </p>
          </div>
        </div>
      ) : null}

      <div className="flex items-center gap-2.5 rounded-2xl border border-[#E8E4DE] bg-white px-3 py-2.5">
        <div className="min-w-0 flex-1 text-right">
          <p className="font-[Tajawal] text-[12px] font-extrabold text-[#0F172A]">
            جرّب شهراً واحداً · PLUS
          </p>
          <p className="font-[Tajawal] text-[11px] font-medium text-[#64748B]">
            {formatOfficialTotal(TRIAL_MONTH.priceUsd)} لشهر واحد — بدون التزام طويل
          </p>
        </div>
        <a
          href={`${SITE_WHATSAPP_URL}?text=${encodeURIComponent(trialMsg)}`}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => {
            logUpgradeRequest({
              tier: "essential",
              months: 1,
              priceUsd: TRIAL_MONTH.priceUsd,
              source: "trial_strip",
            });
            onAction?.();
          }}
          className="shrink-0 rounded-xl border border-[#0F172A]/80 px-3 py-2 font-[Tajawal] text-[12px] font-extrabold text-[#0F172A]"
        >
          فعّل الشهر
        </a>
      </div>
    </div>
  );
}
