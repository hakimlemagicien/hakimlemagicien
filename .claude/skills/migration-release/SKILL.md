---
name: migration-release
description: Use for any MAAKFIT database change (table, column, RLS policy, RPC/SQL function, seed, Edge Function) — writes a new migration, applies and tests it on Staging, and prepares the Production step for the owner's go-ahead.
---

# Migration: repo → Staging → Production

Refs: **Staging `dxerwrdpcflpnjvsnrjq`**, **Production `ufgrbpakuemamggwypdh`**. `supabase/config.toml` links Production, so plain `supabase db push` hits Production — always pass the ref explicitly.

1. **Write** `supabase/migrations/<YYYYMMDDHHMMSS>_<name>.sql` (timestamp later than the latest in `docs/ai/generated/DB_USAGE.md`). Never edit a committed migration (hook denies).
   - Replacing an RPC: start from its body in the **last** migration that defines it. Keep `SECURITY DEFINER`, `SET search_path`, `GRANT EXECUTE`/`REVOKE` lines.
   - New table: `ENABLE ROW LEVEL SECURITY` + policies in the same file.
   - Tier/permission logic: update the app twin listed in `docs/ai/generated/CONTRACTS.md` in the same PR.
   - Add a rollback in `supabase/rollbacks/` when the change is not trivially reversible.
2. **Apply on Staging only** (the hook will ask; say it is Staging). Verify with SQL probes or the matching `supabase/tests/*_rls_test_plan.sql`, and once through the app against Staging.
3. **App side**: regenerate `src/integrations/supabase/types.ts` if the app reads the changed schema; run the tests for every caller in DB_USAGE.md "Called from".
4. **Maps**: `node scripts/ai-context/gen-maps.mjs`; commit migration + app + maps together on a branch; open a PR. Do not merge.
5. **Production**: only when the owner says so, for this migration. Before: confirm Staging result, read-only check of the current Production state for the objects touched, backup/rollback plan. After: verify, and record it in the PR / `docs/PROJECT_STATUS.md` if it changes product state.

Never: apply to Production as a test, point a Staging app at Production, modify Production Auth for Staging work, put secrets in files.
