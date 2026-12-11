---
name: task-scope
description: Use at the start of any non-trivial MAAKFIT task (feature, fix, change request) to decide the minimal set of files to read and edit before opening anything else. Saves tokens and keeps the change inside its scope.
---

# Scope a task

1. **Restate the task in one line** and name the world it belongs to: `/app` product, Landing, Quiz, Admin, legal, payments, DB, infra (docs/ai/SYSTEM_MAP.md §2). Landing / Quiz / Admin are protected: stop and get the owner's explicit approval for *this* change before editing (reading is fine).
2. **Find the entry point, not the whole area.** Use the generated maps instead of browsing:
   - route → file: `grep -n "<path>" docs/ai/generated/ROUTES.md`
   - RPC/table → callers: `grep -n "<name>" docs/ai/generated/DB_USAGE.md`
   - domain → who depends on it: `grep -n "<domain>" docs/ai/generated/MODULE_GRAPH.md`
   - code symbol → file: `grep -rn "<symbol>" src --include=*.ts --include=*.tsx -l`
3. **Write the file list** (aim for ≤ 5 to edit): files to edit, files to read only (direct importers or the SQL function the code calls), tests to run. Anything else is out of scope.
4. **Do not open**: `docs/*_REPORT.md`, `docs/TRAINING_*` masters, `nutrition-library/`, `TRAINING_LIBRARY_INVENTORY_AUDIT/`, `*-visual-evidence/`, `src/integrations/supabase/types.ts` (grep it instead), `src/routeTree.gen.ts`, `styles*.css` (grep a selector), unless the task names them. For large files read only the needed range.
5. **Check rules that apply** — they load by path from `.claude/rules/`; for cross-cutting ones grep `docs/ai/RULES.md`. If two sources conflict (RULES.md §9), ask the owner.
6. If the task grows beyond the list (new domain, schema change, protected file), say so and confirm before widening. Unrelated problems you notice → list as follow-ups, do not fix.

Output to the user (short): scope line, file list, tests to run, anything needing approval.
