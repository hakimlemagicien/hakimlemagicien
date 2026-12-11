# Dependency Map — MAAKFIT

How the parts depend on each other, and which rules live in more than one layer.
The exact graph is generated; this page explains how to read it and what the hot spots are.

| Generated file | Answers |
|----------------|---------|
| [`generated/MODULE_GRAPH.md`](./generated/MODULE_GRAPH.md) | For each domain: what it imports and who imports it |
| [`generated/DB_USAGE.md`](./generated/DB_USAGE.md) | Tables / RPCs / buckets per domain; for each RPC, the migration that last defined it; RLS status per table |
| [`generated/CONTRACTS.md`](./generated/CONTRACTS.md) | Cross-layer contracts (app ↔ SQL ↔ landing ↔ config), protected and generated paths, with existence checks |
| [`generated/ROUTES.md`](./generated/ROUTES.md) | Every route, its file, guard, and direct DB calls |
| [`generated/TESTS.md`](./generated/TESTS.md) | Every test file, its domain, and whether `npm test` runs it |

Regenerate: `node scripts/ai-context/gen-maps.mjs` · Drift check: `node scripts/ai-context/gen-maps.mjs --check`.
For one file, the post-edit hook prints its importers, DB objects, contracts and the tests that reach it.

## 1. Intended direction (from APP_ARCHITECTURE §5 and the code)

```
routes/*  →  components/*  →  hooks  →  lib/*  →  integrations/supabase  →  Supabase (RPC / tables / RLS)
                                         lib/env, lib/storage, lib/performance are leaves
```

- Routes stay thin: no heavy business logic (APP_ARCHITECTURE §5).
- `components/ui` (shadcn/Radix) is the shared UI kit (Handbook DS4).

### Existing exceptions (do not add more; do not "fix" without approval)

| Edge | Note |
|------|------|
| `lib/payments` → `components/platform/upgrade` | logic layer importing UI |
| `lib/platform/{strategy-matrix,training-auto-assign,training-templates}` → `lib/admin` | app logic depends on protected admin logic: an admin edit can change client behaviour |
| `components/landing (protected)` → `components/platform/upgrade` | landing reuses app upgrade UI: an upgrade-UI edit changes the protected landing |
| `components/admin` → `components/platform/*` | admin previews render client components: a client-UI edit shows in admin |
| `routes/public` → `lib/admin` | public routes use admin helpers |

## 2. Hubs (edit with extra care — many dependents)

| Hub | Why |
|-----|-----|
| `src/lib/platform/membership.ts`, `entitlements.ts`, `src/hooks/useMembership.ts` | Every gate in `/app` reads them |
| `src/integrations/supabase/client.ts` / `types.ts` | Generated; every DB call goes through them |
| `components/platform/shared`, `components/platform/layout` | Shell and shared UI of every app screen |
| `lib/platform/strategy-matrix`, `prescription`, `program-generation` | Core of training V2; imported by most other training domains |
| `src/lib/env/assert-environment.ts` | Environment isolation for every build |

Use `Used by` in MODULE_GRAPH.md to see the blast radius of any domain.

## 3. Cross-layer contracts

One rule, several implementations. Source of truth: `scripts/ai-context/policy.mjs` (`CONTRACTS`), rendered with existence checks in [`generated/CONTRACTS.md`](./generated/CONTRACTS.md).

| Contract | Places that must agree |
|----------|------------------------|
| Coach chat access | `canUseCoachChat` in `coach-chat.ts` + `coaching-messaging.ts` ↔ SQL `member_can_use_coach_chat`, `can_access_coaching_conversation` (drifted until PR #72) |
| Tier ids | app types (`entitlements.ts`, `membership.ts`, `pricing-presentation.ts`) ↔ SQL `_tier_rank`, `_tier_capability_features`, quotes, `membership_tiers` |
| Entitlement limits | SQL `get_my_entitlements` is the source; app normalises only |
| PRO prices | `product_prices` (DB) ↔ hard-coded cards in `src/components/PricingTransparency.tsx` (protected landing) |
| Environment isolation | `assert-environment.ts` ↔ `docs/ENVIRONMENTS.md` ↔ staging workflow ↔ `supabase/config.toml` |
| Admin access | client guard `requireAdminRouteAccess` (UX) ↔ SQL `has_role` / `admin_*` checks + Edge `_shared/verify-admin.ts` (real gate) |
| Founder review account | app treats the founder email as VIP; **no SQL counterpart found** (uncertain) |
| Checkout consent | `policy-catalog.ts` versions ↔ `accept_checkout_policies` ↔ `policy_acceptances` |

Adding a contract: add an entry to `CONTRACTS` in `policy.mjs`, regenerate, commit both.

## 4. Database dependencies

- Source of truth: `supabase/migrations/` (146 files at the time of writing; latest in DB_USAGE.md header).
- An RPC's current body is in the **last** migration that defines it (DB_USAGE.md column "Last defined in migration"). Read that one, not the first.
- Before changing an RPC signature or return shape: find every caller in DB_USAGE.md "Called from", and the generated `types.ts` that must be regenerated.
- Edge Functions use the service role (`_shared/supabase-admin.ts`) and must check the caller (`_shared/verify-admin.ts`) themselves.
