---
name: impact-check
description: Use before editing a MAAKFIT source file that other code depends on, and again before accepting your own change — finds importers, shared DB objects, cross-layer contracts (app vs SQL vs landing) and the tests that cover the change.
---

# Impact check

Before the edit:
1. **Importers**: `grep -rln "<module path without extension>" src` or the `Used by` column of the file's domain in `docs/ai/generated/MODULE_GRAPH.md`. If you change an export's name, signature or return shape, every importer is in scope — list them.
2. **DB**: does the file call `.rpc()` / `.from()`? Find the RPC in `docs/ai/generated/DB_USAGE.md`, open the **last** migration that defines it, and confirm the shape you rely on. A signature/shape change means a new migration + Staging (skill `migration-release`).
3. **Contracts**: `grep -n "<file path>" docs/ai/generated/CONTRACTS.md`. If listed, the same rule exists elsewhere (SQL function, landing card, config): change all sides together or not at all.
4. **Protected edges**: client training code imports `src/lib/admin/**`; the landing imports `components/platform/upgrade`; admin previews render `components/platform/*`. An edit on one side shows on the other.

After each edit the post-edit hook prints the same facts for that file — read it, do not ignore CONTRACT lines.

Before accepting:
5. Run every test the hook listed (`npx --yes tsx <file>`); run `npm test` if a hub changed (membership, entitlements, strategy-matrix, prescription, program-generation, shell/layout).
6. `git diff --stat`: every changed file must be on the scope list. Revert anything else.
7. State the result: what changed, who is affected, tests run and their result, what is not verified.
