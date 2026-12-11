---
name: update-maps
description: Use when MAAKFIT routes, migrations, module structure, cross-layer rules or project rules change, or when the Stop hook / gen-maps --check reports map drift — regenerates the derived maps and updates the hand-written System Map, Dependency Map and Rules.
---

# Update the maps

1. `node scripts/ai-context/gen-maps.mjs` then `git diff --stat docs/ai/generated/`. Read the diff, not the whole files: new routes, new RPC callers, `NOT IN MIGRATIONS ⚠️`, `DROPPED ⚠️`, `RLS OFF ⚠️`, `MISSING ⚠️`, `NOT CHAINED` tests. Report new warnings to the owner; do not fix them as part of a map update.
2. If the drift comes from someone else's uncommitted work in the same checkout, do not regenerate from it — say so.
3. Hand-written pages — update only what changed:
   - `docs/ai/SYSTEM_MAP.md`: a new world/route area, a new domain, a change of role, environment/deploy changes, membership model changes.
   - `docs/ai/DEPENDENCY_MAP.md`: a new hub, a new layering exception, a new contract.
   - `docs/ai/RULES.md`: a new or changed rule **with its source** (doc, code, or owner decision + date). Never invent a rule; mark conflicts in §9.
4. A new rule implemented in two layers → add to `CONTRACTS` in `scripts/ai-context/policy.mjs`. A new protected path or generated file → `PROTECTED` / `GENERATED` there. Then regenerate and run `node scripts/ai-context/test-hooks.mjs`.
5. A new domain directory under `src/lib/platform/` → add it to the matching `.claude/rules/*.md` `paths:` list (training / nutrition) so its rules load.
6. Commit the map changes with the code change that caused them.
