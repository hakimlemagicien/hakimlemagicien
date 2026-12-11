---
paths:
  - ".env*"
  - ".github/**"
  - "vercel.json"
  - "vite.config.ts"
  - "supabase/config.toml"
  - "src/lib/env/**"
  - "src/server.ts"
  - "src/start.ts"
  - "scripts/verify-vercel-build.mjs"
  - "package.json"
---

# Environments, build, deploy

- Production Supabase `ufgrbpakuemamggwypdh`, Staging `dxerwrdpcflpnjvsnrjq`. A Staging file or build must never contain or resolve the Production ref (hook-enforced; app throws `STAGING_ISOLATION_FAILED`). Refs live once in `src/lib/env/assert-environment.ts`.
- Never write secret values into tracked files or docs. Local secrets in `*.local` (gitignored); Production keys in `.env.production.local` on the owner's machine; `.env.local` points at local Docker.
- Production deploys only via GitHub Actions on `main`; Staging = Vercel Preview, never `--prod`.
- `npm run build` = vite build + `postbuild` `scripts/verify-vercel-build.mjs`. The build does not type-check; CI does not run tests.
- `package.json` `test` / `pretest` are the test chains; adding or removing a chained test changes what `npm test` checks — mention it in the PR.
- Do not change `vite.config.ts` `manualChunks` without checking bundle impact (PERFORMANCE.md).
