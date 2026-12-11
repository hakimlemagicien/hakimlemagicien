---
paths:
  - "src/lib/payments/**"
  - "src/lib/legal/**"
  - "src/lib/pricing-presentation.ts"
  - "src/lib/platform/{membership,entitlements,coach-chat,coaching-messaging}.ts"
  - "src/hooks/useMembership.ts"
  - "src/components/{payments,checkout}/**"
  - "src/components/platform/{upgrade,billing}/**"
  - "src/routes/_platform/app/{billing,subscribe,upgrade}.tsx"
  - "src/routes/{privacy,terms,refund,contact}.tsx"
---

# Payments, membership, legal

- Tier ids `free | essential | premium | vip` are fixed; display names BASIC / PRO / VIP. PRO-only launch (2026-12-11): only `premium` on sale, $49 / $95 / $160 for 1 / 3 / 6 months, every feature incl. coach chat.
- Every tier/permission rule here has an SQL twin. Open `docs/ai/generated/CONTRACTS.md` and change both sides (new migration for SQL) — see `coach-chat-access`, `tier-ids`, `entitlements`, `pro-prices`, `checkout-policies`.
- Prices: DB `product_prices` is the source; the landing card `src/components/PricingTransparency.tsx` (protected) hard-codes them. `pricing-presentation.ts` still holds older prices (PRO 147/249) — known sync point (docs/ai/RULES.md §9); the DB prices are the truth.
- No live card PSP yet: manual multi-method payments (bank transfer, WhatsApp) reviewed in `/admin/payments`. No Paddle; Stripe after company registration (owner).
- CTA wording: «فعّل برنامجك الآن»; order summary «متابعة الدفع» (`.cursor/rules/pricing-presentation.mdc` — its "3/6 months only" line is superseded by the PRO-only launch, owner 2026-12-11).
- Legal entity / governing law stay TBD in `policy-catalog.ts`.
- After any checkout change, test the funnel (Handbook §10.1 #5). Tests: `src/lib/payments/*.test.ts`, `src/lib/legal/legal-pricing-v1.test.ts`, `coach-chat.test.ts`, `coaching-messaging.test.ts`.
