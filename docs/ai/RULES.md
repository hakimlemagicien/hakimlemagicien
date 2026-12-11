# Rules — MAAKFIT (consolidated)

Every rule cites its source. Nothing here is new policy: it is collected from `AGENTS.md`, `docs/*`, `docs/v1/*`, `.cursor/rules/*`, the code, and owner decisions.
**When a rule here conflicts with its source, the source wins — fix this page.** Where older docs disagree with the live product, the current product wins (owner, 2026-12-11) — see §9.

Legend: **[MUST]** binding.

## 1. Architecture

| Rule | Source |
|------|--------|
| [MUST] The product is `/app`. `/coaching` is marketing only; never build daily features there. | AGENTS.md, APP_ARCHITECTURE §1 |
| [MUST] `/` = gateway (Quiz if anonymous, redirect to `/app` with a session). Keep `/quiz` for deep links, `?step=`, OTP callbacks. | AGENTS.md, PROJECT_STATUS §7 |
| [MUST] Onboarding lives inside Quiz. No `/onboarding` route. | AGENTS.md, Handbook §10.3 |
| [MUST] Platform path is `/app`, not `/dashboard`. | Handbook §10.2 |
| [MUST] Routes stay thin; business logic in `src/lib/`. | APP_ARCHITECTURE §5 |
| [MUST] Water lives inside the shell (overlay/card); there is no `/app/water` route. | PROJECT_STATUS §3 |
| [MUST] Upgrades happen inside the app (`MembershipUpgradeSheet` / upgrade pages), not from the landing. | APP_ARCHITECTURE §7 |
| [MUST] Smallest change that achieves the goal; no wide refactor without being asked. | Handbook §10.1 #1 |
| [MUST] Architecture decisions are documented; if behaviour changes, the reference doc is updated. | Handbook §8.2 D4 |
| [MUST] When in doubt, ask before building — especially in protected areas. | Handbook §8.2 D3 |

## 2. Protected areas (owner approval required)

| Area | Paths (hook-enforced, `scripts/ai-context/policy.mjs`) | Source |
|------|------|--------|
| Landing `/coaching` design | `src/routes/coaching.tsx`, `src/routes/pricing.tsx`, `src/components/*.tsx` (root) | AGENTS.md, APP_ARCHITECTURE §8, Handbook DS1 |
| Quiz UI | `src/routes/index.tsx`, `src/routes/quiz.tsx`, `src/components/quiz/**`, `src/hooks/use-quiz-*`, `src/lib/quiz-*`, `src/assets/quiz/**` | AGENTS.md, APP_ARCHITECTURE §8 |
| Admin flows | `src/routes/admin/**`, `src/components/admin/**`, `src/lib/admin/**`, `supabase/functions/admin-*` | AGENTS.md, APP_ARCHITECTURE §8 |
| [MUST] Test the funnel after any Quiz or Checkout change. | — | Handbook §10.1 #5 |

## 3. Environments, database, deploy

| Rule | Source |
|------|--------|
| [MUST] Source of truth: GitHub `main` + Production Supabase `ufgrbpakuemamggwypdh`. Staging is `dxerwrdpcflpnjvsnrjq`. Never use Production as Staging; never point a Staging app at the Production ref. | AGENTS.md, ENVIRONMENTS.md |
| [MUST] A Staging build resolving the Production ref throws `STAGING_ISOLATION_FAILED`. Keep that guard. | ENVIRONMENTS.md, `src/lib/env/assert-environment.ts` |
| [MUST] All schema changes, migrations and RPCs land in this repo first, in `supabase/migrations/`, and are tested on Staging before Production. | AGENTS.md |
| [MUST] New migrations only — never edit a published migration. | Handbook §10.1 #4 |
| [MUST] `supabase/config.toml` stays linked to Production; do not `supabase link` Staging over it. Pass the Staging ref explicitly. | ENVIRONMENTS.md |
| [MUST] Do not modify Production Auth for Staging work. QA accounts exist in Staging Auth only. | ENVIRONMENTS.md |
| [MUST] No live payment tokens on Staging; Staging secrets go to Vercel Preview scope only. | ENVIRONMENTS.md |
| [MUST] Production deploys from GitHub Actions on `main`; Staging is Vercel Preview only (never `--prod`). | ENVIRONMENTS.md |
| [MUST] Keep `main` deployable: `npm run build` passes before merging significant changes. | AGENTS.md, Handbook §10.1 #6 |
| [MUST] No force-push / history rewrite on `main`. Commit only when asked. | AGENTS.md, Handbook §10.2 |
| [MUST] Operational content edits (admin) do not need a code deploy; deploys are for code and schema. | APP_ARCHITECTURE §3 |

## 4. Security and permissions

| Rule | Source |
|------|--------|
| [MUST] RLS on member data (tables without RLS must be locked by grants: `REVOKE … FROM anon, authenticated`, e.g. `product_runtime_settings`); membership, billing, legal and admin operations go through RPCs (`get_my_membership`, `get_my_billing`, `accept_checkout_policies`, `admin_*`…). | APP_ARCHITECTURE §5–6, migrations |
| [MUST] The admin route guard (`requireAdminRouteAccess`) is UX; the real gate is SQL (`has_role`, checks inside `admin_*` RPCs) and `verify-admin.ts` in Edge Functions. Never rely on the client guard alone. | code: `src/lib/admin/admin-access.ts`, `supabase/functions/_shared/verify-admin.ts` |
| [MUST] Service-role key is server-only (`SUPABASE_SERVICE_ROLE_KEY`); never in `VITE_*` vars. | ENVIRONMENTS.md |
| [MUST] Secrets are never written into docs. | ENVIRONMENTS.md header |
| [MUST] Coach chat (`/app/support/chat`) is separate from general support (`/contact`, all tiers). | APP_ARCHITECTURE §10 |

## 5. Membership, entitlements, pricing

| Rule | Source |
|------|--------|
| [MUST] Internal tier ids `free | essential | premium | vip` never change; display names may (BASIC / PRO / VIP). | `pricing-presentation.ts` header, migration `20261210120000` |
| [MUST] PRO-only launch: only PRO (`premium`) is on sale, $49 / $95 / $160 for 1 / 3 / 6 months, all features incl. coach chat. BASIC and VIP stay in the DB, hidden from sale. | PR #71 / migration `20261210120000_pro_only_subscriptions`, `docs/PRO_ONLY_SUBSCRIPTION_REPORT.md` |
| [MUST] Coach chat: PRO (`premium`), VIP, admin — app `canUseCoachChat` must match SQL `member_can_use_coach_chat`. | PR #72, `src/lib/platform/coach-chat.ts` |
| [MUST] Entitlement limits come from SQL `get_my_entitlements`; the app normalises them. | `entitlements.ts`, migration `20260831120000` |
| [MUST] FREE V1: training = intro video + structure preview only; nutrition = one real breakfast by goal, other meals locked. Never a free home full of locks; free always unlocks water, weight logging, calorie calculator. | FREE_MEMBERSHIP_V1.md, `.cursor/rules/home-hub.mdc` |
| [MUST] Activation CTA wording: «فعّل برنامجك الآن» (not «اشترك الآن» / «ادفع الآن»); order summary CTA «متابعة الدفع». | Handbook §10.2, `.cursor/rules/pricing-presentation.mdc` |
| [MUST] A price change updates both `product_prices` (DB) and `src/components/PricingTransparency.tsx` (landing, protected). | code (contract `pro-prices`) |
| [MUST] Legal entity / governing law stay TBD in `policy-catalog.ts`; no claims before CEO approval. | APP_ARCHITECTURE §10 |

## 6. Product behaviour (training, nutrition, home)

| Rule | Source |
|------|--------|
| [MUST] Client goal label comes from the quiz `goalId` via `resolveClientGoalLabel()`, not short `cut/bulk` categories. | APP_ARCHITECTURE §6 |
| [MUST] Home order and daily tasks per Home Hub strategy; Daily Motivation Card first; points never for login alone. | `.cursor/rules/home-hub.mdc`, `.cursor/rules/daily-motivation-card.mdc`, Handbook §4.6–4.7 |
| [MUST] App speaks as a personal platform («تماريني», «هدفك», «عضويتك»), not marketing copy. | APP_ARCHITECTURE §9 |
| [MUST] Men's programs never show women's media (video, cover, image); verify before saving. Women may see men's media and men's templates (one-way rule). | owner decision (Claude memory, 2026-12; corrected 2026-12-11) |
| [MUST] A training session never appears twice in one week; only today's session can be resumed. | owner decision (Claude memory, 2026-12-08) |
| [MUST] Paid clients get training + nutrition automatically by goal; never wait on a coach gate. | owner decision (Claude memory, 2026-12-07); code `training-auto-assign`, `nutrition-auto-assign.ts` |
| [MUST] Nutrition: one library + per-client gram scaling; no per-goal nutrition templates. | owner decision (Claude memory, 2026-12-07); `nutrition-strategy/portion-scaling.ts` |
| [MUST] Exercise library uploads only on the owner's word; ask about doubtful clips first. | owner decision (Claude memory) |

## 7. Design and performance

| Rule | Source |
|------|--------|
| [MUST] Mobile first, Arabic RTL (`dir="rtl" lang="ar"`), fonts Tajawal / Cairo. | Handbook §11.1–11.2 |
| [MUST] App accent colour is orange `#F97316` (green only for positive completed states). | PROJECT_STATUS §7, owner 2026-12-11 (§9) |
| [MUST] UI from `src/components/ui/` (shadcn/Radix); no new UI library without a decision. | Handbook DS4 |
| [MUST] New colours as design tokens, no new random inline colours. | Handbook DS2 |
| [MUST] Placeholders look like placeholders. | Handbook DS5 |
| [MUST] Client design changes are paused: keep the current design, basics first. | owner decision (Claude memory, 2026-12-06) |
| [MUST] Keep the existing quiz photos. | owner decision (Claude memory, 2026-11-26) |
| [MUST] Performance: `OptimizedImage` for images (explicit width/height, `priority` only for LCP), skeletons with fixed size for async UI, code splitting for heavy sections, essential data first, lists > 50 items paginated, Lighthouse Performance ≥ 90 on main pages. | AGENTS.md, `docs/v1/PERFORMANCE.md` |
| [MUST] Compress assets before commit (`npm run optimize-images`). | PERFORMANCE.md |

## 8. Process

| Rule | Source |
|------|--------|
| [MUST] Work only within your task; out-of-scope findings become follow-ups, not edits. | Handbook Golden Rule, §7 |
| [MUST] Payments: no Paddle; Stripe directly after the company is registered. | owner decision (Claude memory) |
| [MUST] Executor role is Claude Code (owner dropped Cursor). `.cursor/rules/*` remain as reference content. | owner decision (Claude memory, 2026-12-06) |

## 9. Resolved conflicts and known sync points

**Owner decision 2026-12-11:** where older docs disagree with the live product, **the current product wins**. The older statements below are superseded; do not follow them.

| Topic | Superseded statement | Current rule |
|-------|----------------------|--------------|
| Paid membership | Handbook §10.2 / APP_ARCHITECTURE §10 / `.cursor/rules/pricing-presentation.mdc`: "3 or 6 months only, no monthly"; Essential/PLUS + Premium + VIP on sale | **PRO only**, 1 / 3 / 6 months, **$49 / $95 / $160** from `product_prices` (PR #71 / #72). BASIC and VIP exist in the DB, hidden from sale. |
| Tier display names | APP_ARCHITECTURE: Essential/Premium/VIP; `pricing-presentation.ts`: PLUS | BASIC / **PRO** / VIP (`membership_tiers.display_name`); ids unchanged |
| App accent colour | Handbook §11.2: platform purple `#8B5CF6` | **Orange** `#F97316`, as in the live app (PROJECT_STATUS §7) |
| Auto-assign | PROJECT_STATUS §3 (templates V1): "no auto-assign" | Automatic activation by goal (owner 2026-12-07; code `training-auto-assign`) |
| Meal table name | APP_ARCHITECTURE §6: `meal_library` | Code reads `meals` |

Known sync points (not conflicts — fix only as part of a pricing task):

| Item | State |
|------|-------|
| `src/lib/pricing-presentation.ts` | Still holds old prices (PLUS 87/149 · PRO 147/249 · VIP 397/647). DB + landing are PRO 49/95/160. Check which screens still read it before touching prices. |

Open questions (still need the owner):

| Topic | Note |
|-------|------|
| Lovable | Handbook §10.4 asks whether Lovable is still used; `vite.config.ts` does not use it. |
| CI | Deploy workflow does not run tests, lint or type-check (fact; run `npm test` yourself). |
