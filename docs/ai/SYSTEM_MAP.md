# System Map — MAAKFIT

**Status:** hand-written overview, checked against `main` on 2026-12-11 (after PR #72).
Derivable detail (every route, import edge, RPC, table, test) is generated in [`generated/`](./generated/) — trust that over this page when they differ, then fix this page.

## 1. Layers

```
Browser (Arabic, RTL, mobile first)
  │
  ▼
TanStack Start + React 19 + Vite  (SSR via Nitro → Vercel function)
  src/routes/        thin route files (file-based routing → routeTree.gen.ts)
  src/components/    UI  — platform/* = app, admin/* = admin, quiz/* = Quiz, root *.tsx = Landing
  src/hooks/         React Query hooks gluing UI to lib
  src/lib/           business logic + Supabase API wrappers (pure logic is unit-tested with tsx)
  src/integrations/supabase/  browser + server clients, generated DB types
  │
  ▼
Supabase  (Production ufgrbpakuemamggwypdh · Staging dxerwrdpcflpnjvsnrjq)
  Auth · Postgres + RLS · RPCs (SECURITY DEFINER for membership, payments, admin) · Storage · Realtime
  Edge Functions: admin-accept-payment, admin-invite-staff, admin-resend-access,
                  notify-coaching-message, notify-receipt-upload (+ _shared helpers)
  │
  ▼
Vercel  — Production deploys from GitHub Actions on `main` (.github/workflows/deploy.yml: npm ci → npm run build → vercel deploy --prebuilt --prod → smoke test)
          Staging = Vercel Preview (.github/workflows/deploy-staging.yml)
```

## 2. Four worlds (routes)

| World | Routes | Purpose | Protected? |
|-------|--------|---------|------------|
| Marketing | `/coaching`, `/pricing` (redirect) | Acquisition only, no daily value | **Yes** (Landing design) |
| Conversion | `/` (gateway), `/quiz` (legacy), `/auth` | Quiz + onboarding + account creation; `/` sends a signed-in user to `/app` | **Yes** (Quiz UI) |
| Legal / general support | `/privacy`, `/terms`, `/refund`, `/contact` | Policies (ar/en via `?lang=`), support tickets | No |
| **Product** | `/app/*` (layout `src/routes/_platform/route.tsx`, session required) | Home, program/workout, nutrition, progress, discover, exercises, profile, billing, subscribe/upgrade, support + coach chat, tools, achievements, studio | No — this is where work normally happens |
| Admin | `/admin/*` (guard `requireAdminRouteAccess`) | Clients, training, nutrition, memberships, payments, messages, content, settings | **Yes** (Admin flows) |
| Dev only | `/dev/*` | Design / template labs | — |
| Legacy | `/_authenticated/dashboard` | Old path; product path is `/app` (Handbook §10.2) | — |

Full list with files: [`generated/ROUTES.md`](./generated/ROUTES.md).

## 3. Domains in `src/lib/`

| Domain | What it owns | Main DB objects (see generated/DB_USAGE.md) |
|--------|--------------|------------------------------------|
| `lib/platform (core)` (148 flat files) | Membership read model (`membership.ts`, `entitlements.ts`), home/today, profile, progress, water, discover, coach chat, meal library, nutrition runtime, workout APIs | `get_my_membership`, `get_my_entitlements`, `coaching_*` tables, `meals`, `nutrition_goal_menus`, `workout_sessions`, `workout_set_logs`, `daily_readiness_checks` |
| `lib/platform/*` training engine (prescription, progression, volume, continuity, goal-intelligence, strategy-matrix, program-generation, training-templates, workout-runtime, client-loop, coach-override, training-progress, training-assignment-orchestrator, training-auto-assign, training-strategy-hardening, exercise-media-variants, training-v2-release) | Goal-based adaptive training V2: build, prescribe, run and progress a client's program | `client_program_assignments`, `program_templates`, `training_profiles`, `client_training_levels`, `exercises`, `workout_set_logs` + many RPCs |
| `lib/platform/nutrition-strategy` | One nutrition library, per-client gram scaling, goal menus, swaps | `meals`, `nutrition_goal_menus`, `client_nutrition_assignments`, `client_nutrition_profiles` (older docs say `meal_library`; the code reads `meals`) |
| `lib/payments` | Provider-neutral payments: subscription quotes, manual payments (bank transfer / WhatsApp), provider adapters (Paddle legacy, Stripe planned) | `product_prices`, `promo_codes`, payment request tables, `_subscription_quote`, `_manual_payment_quote` |
| `lib/legal` | Policy catalog + content, checkout disclosure, billing self-service, support guards | `policy_acceptances`, `support_tickets`, `get_my_billing`, `cancel_my_renewal` |
| `lib/admin` (96 files, **protected**) | Admin command center logic, access guard, client/program/nutrition/membership ops | many `admin_*` RPCs |
| `lib/env` | Environment identity (`PRODUCTION_SUPABASE_REF`, `STAGING_SUPABASE_REF`, origins) | — |
| `lib/storage`, `lib/performance` | Stable signed media URLs; React Query defaults | Storage buckets |
| `lib (root)` | Auth flow, quiz onboarding API (**Quiz – protected**), pricing presentation, leads, PWA, errors | `create_lead`, onboarding RPCs |

## 4. Membership (current, 2026-12-11)

- Tier ids: `free | essential | premium | vip` (+ `admin` in the app). Display: BASIC / **PRO** / VIP.
- **PRO-only launch** (PR #71, migration `20261210120000_pro_only_subscriptions`): only `premium` (PRO) is on sale, $49 / $95 / $160 for 1 / 3 / 6 months, with every feature including coach chat. BASIC and VIP stay in the DB, hidden from sale (`membership_tiers.for_sale / visible`).
- Limits per tier come from SQL (`get_my_entitlements`, `_tier_capability_features`); the app normalises them (`src/lib/platform/entitlements.ts`). FREE = structure preview + intro video + one real breakfast (`docs/FREE_MEMBERSHIP_V1.md`).
- Payments: no card PSP live yet; manual multi-method payments (bank transfer, WhatsApp) reviewed in `/admin/payments`. Stripe comes after the company is registered (owner decision).

## 5. Environments and config

| Item | Where |
|------|-------|
| Env identity + isolation check (`STAGING_ISOLATION_FAILED`) | `src/lib/env/assert-environment.ts` |
| Env var names | `docs/ENVIRONMENTS.md`, `.env.example` |
| Local env | `.env.local` / `.env.staging.local` (gitignored). Production keys in `.env.production.local` (owner's machine). |
| Supabase CLI link | `supabase/config.toml` → **Production** by default. `supabase db push` without `--project-ref` targets Production. |
| Build | `npm run build` (vite build) → `postbuild` runs `scripts/verify-vercel-build.mjs` (checks `.vercel/output` layout, SSR chunk, no external `tslib`). The build does **not** type-check. |
| Tests | `npm test` = `pretest` + `test` chains of `npx --yes tsx <file>`; see [`generated/TESTS.md`](./generated/TESTS.md) |
| CI | Deploy workflow builds and deploys; it does **not** run `npm test`, lint or `tsc`. |

## 6. Known state worth knowing (facts, not rules)

- `tsc --noEmit` reports ~259 pre-existing errors (mostly `null` vs `undefined`, router `search` props). Do not treat a new error count as zero-based; compare before/after for the files you touched.
- `product_runtime_settings` has no RLS but is locked by grants: migration `20260916130000` revokes all from `PUBLIC, anon, authenticated` and grants only `service_role`; no later migration grants it back, and Production anon REST read/PATCH return 42501. It is read only inside SECURITY DEFINER functions. Enabling RLS there is an optional defense-in-depth step (owner decision), not an open risk.
- `src/lib/pricing-presentation.ts` still holds old prices (PRO 147/249); DB + landing are PRO 49/95/160. Known sync point.
- `lib/platform/training-v2-release` is imported by no other module (tests only).
- Some lower layers import higher ones: `lib/payments` → `components/platform/upgrade`, `lib/platform/*` → `lib/admin`. Do not add more such edges.
