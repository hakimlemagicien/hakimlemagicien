import { useQuery } from "@tanstack/react-query";
import { PaymentRequestCard } from "@/components/payments/PaymentRequestCard";
import { PROFILE_DETAILS_KEY } from "@/hooks/useProfileExperience";
import { isOpenPaymentRequest } from "@/lib/payments/manual-payments";
import {
  fetchMyPaymentRequests,
  fetchPaymentCheckoutConfig,
  MY_PAYMENT_REQUESTS_KEY,
  PAYMENT_CHECKOUT_CONFIG_KEY,
} from "@/lib/payments/manual-payments-api";
import { fetchMyProfileDetails } from "@/lib/platform/profile-api";

/** Billing page: the live request (with its actions) and the full request history. */
export function MyPaymentRequests() {
  const requests = useQuery({
    queryKey: MY_PAYMENT_REQUESTS_KEY,
    queryFn: fetchMyPaymentRequests,
    staleTime: 15_000,
  });
  const config = useQuery({
    queryKey: PAYMENT_CHECKOUT_CONFIG_KEY,
    queryFn: fetchPaymentCheckoutConfig,
    staleTime: 60_000,
  });
  const profile = useQuery({
    queryKey: PROFILE_DETAILS_KEY,
    queryFn: fetchMyProfileDetails,
    staleTime: 60_000,
  });

  if (requests.isLoading) {
    return <div className="h-24 animate-pulse rounded-2xl bg-muted/50" aria-busy="true" />;
  }
  const items = requests.data ?? [];
  if (items.length === 0) return null;

  const open = items.filter(isOpenPaymentRequest);
  const past = items.filter((r) => !isOpenPaymentRequest(r));
  const methods = config.data?.methods ?? [];

  return (
    <section className="space-y-3" dir="rtl">
      {open.length > 0 ? (
        <div className="space-y-2">
          <h2 className="text-sm font-black text-foreground">طلب الدفع الحالي</h2>
          {open.map((r) => (
            <PaymentRequestCard
              key={r.id}
              request={r}
              bankAccounts={config.data?.bankAccounts}
              whatsappMethod={methods.find((m) => m.key === "whatsapp")}
              instructions={methods.find((m) => m.key === r.methodKey)?.instructionsAr}
              clientName={profile.data?.fullName}
            />
          ))}
        </div>
      ) : null}
      {past.length > 0 ? (
        <div className="space-y-2">
          <h2 className="text-sm font-black text-foreground">سجل طلبات الدفع والاشتراكات</h2>
          {past.map((r) => (
            <PaymentRequestCard key={r.id} request={r} variant="compact" />
          ))}
        </div>
      ) : null}
    </section>
  );
}
