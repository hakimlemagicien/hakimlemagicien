import { createFileRoute } from "@tanstack/react-router";
import { SubscriptionCheckout } from "@/components/payments/SubscriptionCheckout";
import type { SubscriptionTermMonths } from "@/lib/payments/subscription-api";

type SubscribeSearch = {
  term?: SubscriptionTermMonths;
  code?: string;
  view?: "success" | "status";
};

function parseTerm(value: unknown): SubscriptionTermMonths | undefined {
  const n = Number(value);
  return n === 1 || n === 3 || n === 6 ? n : undefined;
}

export const Route = createFileRoute("/_platform/app/subscribe")({
  head: () => ({ meta: [{ title: "إتمام الاشتراك | MAAKFIT" }] }),
  validateSearch: (search: Record<string, unknown>): SubscribeSearch => ({
    term: parseTerm(search.term),
    code:
      typeof search.code === "string" && /^[A-Za-z0-9_-]{2,40}$/.test(search.code)
        ? search.code.toUpperCase()
        : undefined,
    view: search.view === "success" || search.view === "status" ? search.view : undefined,
  }),
  component: SubscribePage,
});

function SubscribePage() {
  const search = Route.useSearch();
  return (
    <div className="workout-v2 -mx-[var(--platform-gutter)]">
      <SubscriptionCheckout term={search.term ?? 3} code={search.code} view={search.view} />
    </div>
  );
}
