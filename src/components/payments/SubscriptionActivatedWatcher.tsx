import { useEffect } from "react";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { PRO_SUCCESS_SEEN_PREFIX } from "@/components/payments/SubscriptionCheckout";
import {
  fetchMyPaymentRequests,
  MY_PAYMENT_REQUESTS_KEY,
} from "@/lib/payments/manual-payments-api";

const RECENT_MS = 14 * 24 * 60 * 60 * 1000;

/**
 * After the admin confirms a payment, the client sees the «أهلاً بك في MAAKFIT PRO» screen once,
 * the next time they open the app on the home or billing page (never in the middle of a session).
 */
export function SubscriptionActivatedWatcher() {
  const location = useLocation();
  const navigate = useNavigate();
  const onCalmPage =
    location.pathname === "/app" ||
    location.pathname === "/app/" ||
    location.pathname.startsWith("/app/billing");
  const requests = useQuery({
    queryKey: MY_PAYMENT_REQUESTS_KEY,
    queryFn: fetchMyPaymentRequests,
    staleTime: 5 * 60 * 1000,
    enabled: onCalmPage,
    retry: false,
  });

  useEffect(() => {
    if (!onCalmPage || !requests.data) return;
    const activated = requests.data.find((request) => request.displayStatus === "activated");
    if (!activated?.activatedAt) return;
    if (Date.now() - Date.parse(activated.activatedAt) > RECENT_MS) return;
    if (window.localStorage.getItem(`${PRO_SUCCESS_SEEN_PREFIX}${activated.id}`)) return;
    void navigate({ to: "/app/subscribe", search: { view: "success" } });
  }, [navigate, onCalmPage, requests.data]);

  return null;
}
