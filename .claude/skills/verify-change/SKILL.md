---
name: verify-change
description: Use when a MAAKFIT change is ready to be checked, committed or put in a PR — picks the right tests/build for the touched areas, runs them, and writes the acceptance checklist.
---

# Verify a change

1. `git diff --name-only origin/main...HEAD` plus uncommitted files → the touched set.
2. For each area, take the checks from `docs/ai/VERIFICATION.md` §2. Run them; capture pass/fail lines only (do not paste whole logs).
3. Routes, UI, config, or a significant change → `npm run build` (includes `scripts/verify-vercel-build.mjs`). UI → also look at the screen in the browser preview at mobile width (RTL).
4. Types: the repo has ~259 pre-existing `tsc` errors. Compare only the files you touched: `npx tsc --noEmit 2>&1 | grep -E "^(<touched files regex>)"` on your branch vs `origin/main`.
5. `node scripts/ai-context/gen-maps.mjs --check`; if stale, regenerate and include `docs/ai/generated/` in the commit.
6. Copy the acceptance checklist from VERIFICATION.md §6 into the PR with real results. Never tick a box you did not run; say "not verified" instead.
