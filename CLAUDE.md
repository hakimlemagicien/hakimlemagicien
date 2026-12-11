# MAAKFIT — Claude Code entry point

@AGENTS.md

## Global rules (every task)

1. **Scope first.** Before reading widely, name the files the task needs (skill `task-scope`). Open only those, their direct importers if the change can break them, and the path rules that load with them. Do not browse `docs/` reports, `scripts/`, `nutrition-library/`, `TRAINING_LIBRARY_INVENTORY_AUDIT/` or evidence folders unless the task names them.
2. **Smallest change that does the job** (Handbook §10.1 #1). No refactor, rename, move or reformat of existing code without the owner's prior approval. No drive-by fixes: list them as follow-ups.
3. **Protected areas need the owner's explicit approval:** Landing `/coaching` (`src/components/*.tsx` root, `src/routes/coaching.tsx`), Quiz UI (`/`, `/quiz`, `src/components/quiz/`), Admin flows (`src/routes/admin/`, `src/components/admin/`, `src/lib/admin/`). A hook asks before any edit there.
4. **Environments never mix.** Production Supabase `ufgrbpakuemamggwypdh`, Staging `dxerwrdpcflpnjvsnrjq`. DB changes: new migration file → Staging → Production only on the owner's word (skill `migration-release`). Never edit a committed migration.
5. **Never hand-edit generated files:** `src/routeTree.gen.ts`, `src/integrations/supabase/types.ts`, `src/integrations/supabase/client.ts`, `docs/ai/generated/*`.
6. **Check impact before you accept your own change** (skill `impact-check`): importers, DB objects, cross-layer contracts, tests. The post-edit hook prints this for every edited source file — read it.
7. **Verify** with the checks for the touched area (`docs/ai/VERIFICATION.md`). `npm run build` must pass before a significant change is merged. Say plainly what you did not verify.
8. **Keep the maps current.** Route, migration or module changes → `node scripts/ai-context/gen-maps.mjs` and commit the result (the Stop hook flags drift). Update the hand-written maps when a domain's role changes (skill `update-maps`).
9. Git: commit only when asked; never force-push or rewrite `main`; work on a branch and open a PR.
10. The owner speaks Arabic: reply in Arabic unless asked otherwise. Write code, comments and commit messages in English.

## Where things are

| Need | Read |
|------|------|
| Current product state | `docs/PROJECT_STATUS.md` |
| What each part of the system is | `docs/ai/SYSTEM_MAP.md` |
| Who depends on whom, DB per domain, contracts | `docs/ai/DEPENDENCY_MAP.md` → `docs/ai/generated/*` |
| Every rule, with its source and known conflicts | `docs/ai/RULES.md` |
| What to run for each area | `docs/ai/VERIFICATION.md` |
| How this context system works | `docs/ai/README.md` |

Domain rules load on their own from `.claude/rules/` when you touch matching files; you do not need to open them first.

Bash output may be rewritten by RTK (`rtk …` prefix) from the owner's global config; hooks here match commands with or without it.
