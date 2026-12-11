---
paths:
  - "docs/ai/**"
  - "scripts/ai-context/**"
  - ".claude/**"
  - "CLAUDE.md"
---

# AI context system

- `docs/ai/generated/*` is generated: run `node scripts/ai-context/gen-maps.mjs`, never hand-edit.
- Guard rules, contracts and refs live in `scripts/ai-context/policy.mjs`; hooks in `.claude/hooks/guard.mjs`. After changing either, run `node scripts/ai-context/test-hooks.mjs` and regenerate the maps.
- Keep `CLAUDE.md` short (global rules only); domain detail belongs in `.claude/rules/` with `paths:`.
- Do not weaken a guard to get a task through; ask the owner.
