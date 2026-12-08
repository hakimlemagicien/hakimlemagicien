import type { PaymentProviderAdapter, ProviderConfiguration } from "./provider-adapter";
import { resolvePublicProviderProductMapping } from "./provider-product-map";
import type {
  ProviderCheckoutResult,
  ProviderCheckoutSession,
  ProviderProductMapping,
  PublicPaidTierId,
  TrustedCheckoutRequest,
} from "./types";
import type { SubscriptionTermMonths } from "@/lib/pricing-presentation";

/**
 * Stripe — placeholder behind the shared provider interface (owner decision: Stripe direct,
 * after the company + bank account exist). Until a server endpoint creates Checkout Sessions
 * and a webhook calls `apply_provider_subscription_event`, this adapter always reports
 * PROVIDER_BINDING_PENDING, so the app keeps using the manual methods (bank transfer, WhatsApp).
 *
 * To go live:
 *  1. Edge Function `stripe-checkout` creates a Checkout Session from the server price
 *     (product_prices) — never from the browser amount. Cards, Apple Pay and Google Pay are
 *     enabled on the Stripe side (Payment Element / Checkout).
 *  2. Edge Function `stripe-webhook` verifies the signature and calls
 *     apply_provider_subscription_event (idempotent on provider_event_id).
 *  3. Set config.integration_ready = true on the visa / mastercard / apple_pay / google_pay rows
 *     in payment_method_settings; the admin can then switch them to "available".
 *  4. Set VITE_PAYMENT_PROVIDER=stripe and VITE_STRIPE_PUBLISHABLE_KEY.
 */

function readClientEnv(name: string): string | undefined {
  const env =
    typeof import.meta !== "undefined" && import.meta.env
      ? (import.meta.env as Record<string, string | undefined>)
      : undefined;
  return env?.[name]?.trim() || undefined;
}

export class StripeAdapter implements PaymentProviderAdapter {
  readonly id = "stripe" as const;

  isConfigured(): boolean {
    return Boolean(readClientEnv("VITE_STRIPE_PUBLISHABLE_KEY"));
  }

  getConfiguration(): ProviderConfiguration {
    return {
      provider: "stripe",
      configured: this.isConfigured(),
      clientTokenPresent: this.isConfigured(),
      // No server-side Checkout Session endpoint yet.
      bindingReady: false,
    };
  }

  mapProduct(plan: PublicPaidTierId, termMonths: SubscriptionTermMonths): ProviderProductMapping {
    return resolvePublicProviderProductMapping(plan, termMonths, "stripe");
  }

  async createCheckoutSession(request: TrustedCheckoutRequest): Promise<ProviderCheckoutSession> {
    return {
      provider: "stripe",
      bindingStatus: "PROVIDER_BINDING_PENDING",
      customData: {
        user_id: request.userId,
        plan: request.plan,
        term_months: String(request.termMonths),
        catalog_version: request.catalogVersion,
      },
    };
  }

  async openCheckout(_session: ProviderCheckoutSession): Promise<ProviderCheckoutResult> {
    return {
      ok: false,
      code: "PROVIDER_BINDING_PENDING",
      message: "الدفع بالبطاقة سيتوفر قريباً.",
    };
  }

  normalizeCheckoutReturn(params: URLSearchParams): {
    outcome: "PROCESSING" | "CONFIRMATION_DELAYED" | "CANCELLED";
  } {
    if (params.get("checkout") === "cancelled") return { outcome: "CANCELLED" };
    return { outcome: "PROCESSING" };
  }
}

export const stripeAdapter = new StripeAdapter();
