#!/usr/bin/env node
// Self-test for the AI context system: hook decisions, rule globs, skill frontmatter, map script.
//   node scripts/ai-context/test-hooks.mjs
import { spawnSync } from "node:child_process";
import { globSync, readdirSync, readFileSync, existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "./map-lib.mjs";

const HOOK = join(ROOT, ".claude", "hooks", "guard.mjs");
let failed = 0;
const ok = (cond, label) => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${label}`);
  if (!cond) failed += 1;
};

function run(mode, input) {
  const r = spawnSync("node", [HOOK, mode], { input: JSON.stringify(input), env: { ...process.env, CLAUDE_PROJECT_DIR: ROOT }, encoding: "utf8" });
  let out = null;
  try {
    out = r.stdout ? JSON.parse(r.stdout) : null;
  } catch {}
  return { code: r.status, out, stderr: r.stderr };
}
const decision = (r) => r.out?.hookSpecificOutput?.permissionDecision ?? "none";
const edit = (rel, extra = {}) => ({ tool_name: "Edit", tool_input: { file_path: join(ROOT, rel), new_string: "x", ...extra } });
const bash = (command) => ({ tool_name: "Bash", tool_input: { command } });

// ---- pre-edit
ok(decision(run("pre-edit", edit("src/components/quiz/QuizPage.tsx"))) === "ask", "Quiz edit asks owner");
ok(decision(run("pre-edit", edit("src/components/Hero.tsx"))) === "ask", "Landing edit asks owner");
ok(decision(run("pre-edit", edit("src/routes/admin/payments.tsx"))) === "ask", "Admin route edit asks owner");
ok(decision(run("pre-edit", edit("src/lib/admin/admin-access.ts"))) === "ask", "Admin lib edit asks owner");
ok(decision(run("pre-edit", edit("src/lib/platform/home-today.ts"))) === "none", "App lib edit allowed");
ok(decision(run("pre-edit", edit("src/components/platform/home/HomeTodayCard.tsx"))) === "none", "App component edit allowed");
ok(decision(run("pre-edit", edit("src/routeTree.gen.ts"))) === "deny", "Generated routeTree denied");
ok(decision(run("pre-edit", edit("src/integrations/supabase/types.ts"))) === "deny", "Generated DB types denied");
ok(decision(run("pre-edit", edit("docs/ai/generated/ROUTES.md"))) === "deny", "Generated maps denied");
const firstMigration = readdirSync(join(ROOT, "supabase", "migrations")).filter((f) => f.endsWith(".sql")).sort()[0];
ok(decision(run("pre-edit", edit(`supabase/migrations/${firstMigration}`))) === "deny", "Committed migration denied");
ok(decision(run("pre-edit", { tool_name: "Write", tool_input: { file_path: join(ROOT, "supabase/migrations/29991231000000_probe.sql"), content: "select 1;" } })) === "none", "New migration allowed");
ok(decision(run("pre-edit", { tool_name: "Write", tool_input: { file_path: join(ROOT, ".env.staging.local"), content: "VITE_SUPABASE_URL=https://ufgrbpakuemamggwypdh.supabase.co" } })) === "deny", "Production ref in Staging env denied");
ok(decision(run("pre-edit", { tool_name: "Write", tool_input: { file_path: join(ROOT, ".env.staging.local"), content: "VITE_SUPABASE_URL=https://dxerwrdpcflpnjvsnrjq.supabase.co" } })) === "none", "Staging ref in Staging env allowed");
ok(decision(run("pre-edit", { tool_name: "Write", tool_input: { file_path: "/tmp/outside.txt", content: "x" } })) === "none", "File outside repo ignored");

// ---- pre-bash
ok(decision(run("pre-bash", bash("supabase db push"))) === "ask", "supabase db push asks (linked = Production)");
ok(decision(run("pre-bash", bash("supabase db push --project-ref dxerwrdpcflpnjvsnrjq"))) === "ask", "Staging db push asks too");
ok(decision(run("pre-bash", bash("supabase functions deploy notify-coaching-message"))) === "ask", "Edge function deploy asks");
ok(decision(run("pre-bash", bash("npx --yes supabase db push --dry-run --linked 2>&1 | tail -4"))) === "none", "db push --dry-run passes without asking (owner 2026-12-11)");
ok(decision(run("pre-bash", bash("rtk npx supabase db push --dry-run --linked"))) === "none", "db push --dry-run passes (RTK prefix)");
ok(decision(run("pre-bash", bash("supabase db push --dry-run --linked && supabase db push --linked --yes"))) === "ask", "dry-run chained with a real push still asks");
ok(decision(run("pre-bash", bash("supabase db reset --dry-run"))) === "ask", "db reset asks even with --dry-run");
ok(decision(run("pre-bash", bash("rtk git push --force origin main"))) === "deny", "Force-push to main denied (RTK prefix)");
ok(decision(run("pre-bash", bash("VITE_APP_ENV=staging VITE_SUPABASE_URL=https://ufgrbpakuemamggwypdh.supabase.co npm run build"))) === "deny", "Staging build with Production ref denied");
ok(decision(run("pre-bash", bash("npx vercel deploy --prod"))) === "ask", "vercel --prod asks");
ok(decision(run("pre-bash", bash("git push origin main"))) === "ask", "Direct push to main asks");
ok(decision(run("pre-bash", bash("git push -u origin feat/x"))) === "none", "Branch push allowed");
ok(decision(run("pre-bash", bash("npm test"))) === "none", "npm test allowed");
ok(decision(run("pre-bash", bash("git status"))) === "none", "git status allowed");

// ---- post-edit
const sid = `selftest-${process.pid}`;
const post = run("post-edit", { session_id: sid, ...edit("src/lib/platform/coach-chat.ts") });
const ctx = post.out?.hookSpecificOutput?.additionalContext ?? "";
ok(/imported by \d+ file/.test(ctx), "Impact note lists importers");
ok(ctx.includes("coach-chat.test.ts"), "Impact note lists reaching tests");
ok(ctx.includes("CONTRACT coach-chat-access"), "Impact note names the contract");
const postMig = run("post-edit", { session_id: sid, ...edit(`supabase/migrations/${firstMigration}`) });
ok((postMig.out?.hookSpecificOutput?.additionalContext ?? "").includes("STAGING"), "Migration note points to Staging");

// ---- stop (maps are current in a clean tree → no block)
const stopR = run("stop", { session_id: sid });
const mapsCurrent = spawnSync("node", [join(ROOT, "scripts/ai-context/gen-maps.mjs"), "--check"], { cwd: ROOT }).status === 0;
ok(mapsCurrent ? stopR.out === null : stopR.out?.decision === "block", `Stop hook ${mapsCurrent ? "silent when maps current" : "blocks once on drift"}`);
rmSync(join(ROOT, ".claude", "cache", `edited-${sid.replace(/[^a-zA-Z0-9_-]/g, "")}`), { force: true });

// ---- map generator: grant-locked tables are not reported as open RLS risks
const { scanMigrations } = await import("./map-lib.mjs");
const dbScan = scanMigrations();
ok(dbScan.tables.product_runtime_settings?.clientRevoked === true, "product_runtime_settings detected as locked by grants");
ok(dbScan.tables.leads?.rls === true, "leads keeps RLS on");

// ---- rules: every paths: glob matches at least one file
for (const file of readdirSync(join(ROOT, ".claude", "rules")).filter((f) => f.endsWith(".md"))) {
  const text = readFileSync(join(ROOT, ".claude", "rules", file), "utf8");
  const fm = text.match(/^---\n([\s\S]*?)\n---/);
  ok(Boolean(fm) && /^paths:/m.test(fm[1]), `rule ${file} has paths: frontmatter`);
  const globs = [...(fm?.[1] ?? "").matchAll(/^\s+-\s+"([^"]+)"/gm)].map((m) => m[1]);
  for (const g of globs) {
    const hits = globSync(g, { cwd: ROOT, exclude: (p) => p.includes("node_modules") });
    ok(hits.length > 0, `  ${file}: "${g}" matches ${hits.length} file(s)`);
  }
}

// ---- skills: frontmatter with name + description
for (const dir of readdirSync(join(ROOT, ".claude", "skills"))) {
  const p = join(ROOT, ".claude", "skills", dir, "SKILL.md");
  const text = existsSync(p) ? readFileSync(p, "utf8") : "";
  ok(/^---\nname: [a-z-]+\ndescription: .+/m.test(text), `skill ${dir} has name + description`);
}

console.log(failed ? `\n${failed} check(s) failed` : "\nall checks passed");
process.exit(failed ? 1 : 0);
