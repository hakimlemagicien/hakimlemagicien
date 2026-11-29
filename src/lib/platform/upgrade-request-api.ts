import { supabase } from "@/integrations/supabase/client";

/**
 * Records that the client asked to activate a plan via WhatsApp, so the coach sees it in the admin
 * action inbox and can activate in one tap after payment. Fire-and-forget: never blocks the link.
 */
export function logUpgradeRequest(input: {
  tier: "essential" | "premium" | "vip";
  months: 1 | 3 | 6;
  priceUsd: number;
  welcomeOffer?: boolean;
  source: string;
}): void {
  void (
    supabase as unknown as {
      rpc: (name: string, args: Record<string, unknown>) => Promise<{ error: unknown }>;
    }
  )
    .rpc("client_log_upgrade_request", {
      p_tier: input.tier,
      p_months: input.months,
      p_price_usd: input.priceUsd,
      p_welcome_offer: Boolean(input.welcomeOffer),
      p_source: input.source,
    })
    .then(({ error }) => {
      if (error) console.warn("[upgrade-request] log failed", error);
    });
}
