# Verification — what to run before a change is accepted

Run the **smallest set that covers what you touched**, then widen only if something fails. Report exactly what ran and what did not.

## 1. Always

| Check | Command | When |
|-------|---------|------|
| Impact note | printed by the post-edit hook after each edit | read it; act on CONTRACT lines |
| Tests that reach the file | `npx --yes tsx <test file>` for each test the hook lists | every source change |
| Map drift | `node scripts/ai-context/gen-maps.mjs --check` | before commit; the Stop hook also runs it |
| Diff review | `git diff --stat` + read the diff | before commit: only files the task needs |

## 2. Per area

| Area touched | Run | Also |
|--------------|-----|------|
| `src/lib/platform/**`, `src/hooks/**` | the hook's listed tests; for training engine dirs the test in that dir (e.g. `src/lib/platform/continuity/continuity-engine.test.ts`) | `npm test` if a hub changed (`membership.ts`, `entitlements.ts`, `strategy-matrix/`, `prescription/`, `program-generation/`) |
| Membership / entitlements / coach chat | `npx --yes tsx src/lib/platform/coach-chat.test.ts`, `…/coaching-messaging.test.ts`, `…/entitlements-swap.test.ts`, `…/free-membership-v1.test.ts` | compare with the SQL function named in CONTRACTS.md |
| `src/lib/payments/**`, checkout, upgrade | `npx --yes tsx src/lib/payments/<each>.test.ts` (p4a, p5, p6, p7, manual-payments) + `src/lib/legal/legal-pricing-v1.test.ts` | funnel test after Checkout change (Handbook §10.1 #5) |
| `src/lib/legal/**`, legal routes | `npx --yes tsx src/lib/legal/legal-pricing-v1.test.ts` | |
| `src/lib/admin/**`, admin UI (**protected**) | `npx --yes tsx src/lib/admin/<matching>.test.ts`; many admin tests are in `npm test` | owner approval first |
| `src/lib/env/**`, `.env*`, workflows | `npx --yes tsx src/lib/env/assert-environment.test.ts` | confirm no Production ref in any Staging file |
| Routes (`src/routes/**`) | `npm run build` (regenerates `routeTree.gen.ts`, checks the Vercel output) | regenerate maps; open the page in the preview |
| UI components | `npm run build`; check the screen in the browser preview (mobile width, RTL) | PERFORMANCE.md pre-merge checklist |
| `supabase/migrations/**` | apply on **Staging** only (skill `migration-release`); run the matching `supabase/tests/*_rls_test_plan.sql` if one exists | regenerate maps; regenerate `types.ts` if the schema the app reads changed |
| `supabase/functions/**` | deploy to Staging, call it once | check `verify-admin.ts` use for admin functions |
| Significant / cross-domain change | `npm test` and `npm run build` | |

## 3. Type errors

`tsc --noEmit` has ~259 **pre-existing** errors and the build does not type-check. Do not try to fix them in passing. To check your change:

```bash
npx tsc --noEmit 2>&1 | grep -E "^src/(path/you/touched)" 
```

Compare with the same command on `origin/main` for those files; your change must not add errors there.

## 4. Lint

`npm run lint` (ESLint). Run it on the files you touched: `npx eslint <files>`.

## 5. Tests not in `npm test`

`docs/ai/generated/TESTS.md` lists test files marked NOT CHAINED. They are not run by `npm test` or CI. Run them directly when you touch their area; adding them to the chain changes `package.json` and needs the owner's OK.

## 6. Acceptance checklist (copy into the PR)

- [ ] Only files the task needs were changed (no refactor, no drive-by fixes)
- [ ] No protected area changed without the owner's approval
- [ ] Impact note read; every CONTRACT line kept in step
- [ ] Tests listed by the hook pass (names + result)
- [ ] `npm run build` passes (if routes, UI, config or a significant change)
- [ ] DB change applied on Staging only, verified there
- [ ] `node scripts/ai-context/gen-maps.mjs --check` passes
- [ ] What was not verified is stated
