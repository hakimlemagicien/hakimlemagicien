import { createFileRoute } from "@tanstack/react-router";
import { ProPaywall } from "@/components/platform/upgrade/ProPaywall";
import type { CheckoutReturnSurface } from "@/lib/payments/types";

type UpgradeSearch = {
  plan?: "essential" | "premium";
  term?: 3 | 6;
  checkout?: "return";
  surface?: CheckoutReturnSurface;
};

function parseSurface(value: unknown): CheckoutReturnSurface | undefined {
  if (
    value === "TRAINING" ||
    value === "NUTRITION" ||
    value === "DIRECT_UPGRADE" ||
    value === "BILLING"
  ) {
    return value;
  }
  return undefined;
}

export const Route = createFileRoute("/_platform/app/upgrade")({
  head: () => ({ meta: [{ title: "ترقية الاشتراك | MAAKFIT" }] }),
  validateSearch: (search: Record<string, unknown>): UpgradeSearch => ({
    plan: search.plan === "essential" || search.plan === "premium" ? search.plan : undefined,
    term:
      search.term === 3 || search.term === "3"
        ? 3
        : search.term === 6 || search.term === "6"
          ? 6
          : undefined,
    checkout: search.checkout === "return" ? "return" : undefined,
    surface: parseSurface(search.surface),
  }),
  component: UpgradeRoutePage,
});

function UpgradeRoutePage() {
  const search = Route.useSearch();
  // 2026-12-10: one membership (PRO) — the page shows the same paywall as the sheet.
  return (
    <div className="workout-v2 -mx-[var(--platform-gutter)]">
      <ProPaywall surface={search.surface ?? "DIRECT_UPGRADE"} variant="page" />
    </div>
  );
}
