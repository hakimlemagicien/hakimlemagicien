# AI context system — how it works

Goal: each task reads only what it needs, respects every rule, and checks impact before a change is accepted — without trading quality or security for fewer tokens.

## Layers (load order)

| Layer | File(s) | Loaded |
|-------|---------|--------|
| 1. Global rules | `CLAUDE.md` (+ `@AGENTS.md`) | every session, always — keep it short |
| 2. Domain rules | `.claude/rules/*.md` with `paths:` frontmatter | only when Claude reads/edits a matching file |
| 3. Workflows | `.claude/skills/*/SKILL.md` | only when the task matches the skill description, or `/name` |
| 4. Maps | `docs/ai/SYSTEM_MAP.md`, `DEPENDENCY_MAP.md`, `RULES.md`, `VERIFICATION.md`, `generated/*` | on demand, when a step needs them |
| 5. Guards | `.claude/settings.json` → `.claude/hooks/guard.mjs` | automatically, on every edit / bash command / stop |

## Hooks (`.claude/hooks/guard.mjs`)

| Event | Does |
|-------|------|
| PreToolUse Edit/Write | **deny**: generated files, committed migrations, Production ref in a Staging file. **ask** (owner approves in the prompt): protected areas Landing / Quiz / Admin |
| PreToolUse Bash | **deny**: force-push to `main`, commands mixing "staging" with the Production ref. **ask**: `supabase db push/reset/link/migration up/repair/functions deploy`, writes against the Production ref, `vercel --prod`, `git push … main` |
| PostToolUse Edit/Write | adds an impact note for Claude: importers, DB objects shared with other files, matching contracts, tests to run |
| Stop | if this session edited code and the generated maps are stale, asks Claude once to regenerate them |

Rules for the hooks (paths, contracts, refs) live in `scripts/ai-context/policy.mjs`. Hooks fail open on internal errors so a bug never blocks work; a matched rule always reports.

Test the hooks: `node scripts/ai-context/test-hooks.mjs`.

## Keeping the maps current

- Derivable parts are generated: `node scripts/ai-context/gen-maps.mjs` (writes `docs/ai/generated/`), `--check` exits 1 on drift.
- Hand-written parts (`SYSTEM_MAP.md`, `DEPENDENCY_MAP.md`, `RULES.md`) change when a domain's role, a rule or a contract changes — skill `update-maps`.
- A new cross-layer rule → add it to `CONTRACTS` in `policy.mjs`, regenerate.

## Skills

| Skill | Use |
|-------|-----|
| `task-scope` | start of any non-trivial task: decide the minimal file set |
| `impact-check` | before editing and before accepting a change |
| `verify-change` | choose and run the right checks, write the PR checklist |
| `migration-release` | any DB change: new migration → Staging → Production on the owner's word |
| `update-maps` | after routes / migrations / domains change, or when drift is flagged |
