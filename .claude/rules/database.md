---
paths:
  - "supabase/**"
  - "src/integrations/supabase/**"
  - "src/lib/**/*-api.ts"
---

# Supabase / database

- Migrations: new file only, `supabase/migrations/<YYYYMMDDHHMMSS>_<name>.sql`. Never edit a committed one (hook-enforced). Use skill `migration-release`.
- Apply on **Staging** `dxerwrdpcflpnjvsnrjq` first; Production `ufgrbpakuemamggwypdh` only on the owner's word. `supabase/config.toml` links Production: plain `supabase db push` hits Production.
- An RPC's current body is in the last migration that defines it (`docs/ai/generated/DB_USAGE.md`). Copy from there when you `CREATE OR REPLACE`.
- Changing a signature or return shape: update every caller listed in DB_USAGE.md "Called from", regenerate `src/integrations/supabase/types.ts` (do not hand-edit), keep `GRANT EXECUTE` / `REVOKE` lines.
- New table: `ENABLE ROW LEVEL SECURITY` + policies in the same migration (or, for server-only tables, `REVOKE ALL … FROM PUBLIC, anon, authenticated` + `GRANT … TO service_role`, as `product_runtime_settings` does). Member data via RLS or SECURITY DEFINER RPCs that check `auth.uid()`; admin RPCs check `has_role`.
- Tier/permission functions have app twins (`docs/ai/generated/CONTRACTS.md`).
- RLS test plans live in `supabase/tests/*.sql`; rollbacks in `supabase/rollbacks/`.
- Edge Functions use the service role (`_shared/supabase-admin.ts`) and must verify the caller (`_shared/verify-admin.ts` for admin actions).
