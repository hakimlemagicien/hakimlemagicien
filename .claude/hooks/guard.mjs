#!/usr/bin/env node
// Claude Code hooks for this repo. Wired in .claude/settings.json. Modes:
//   pre-edit   PreToolUse  Edit|Write|MultiEdit|NotebookEdit  protected areas, generated files, published migrations, env isolation
//   pre-bash   PreToolUse  Bash                               Production DB / deploy / history-rewrite commands
//   post-edit  PostToolUse Edit|Write|MultiEdit|NotebookEdit  impact note (importers, DB, contracts, tests) + map drift marker
//   stop       Stop                                           regenerate maps once if this session changed routes / migrations / src
// Rules live in scripts/ai-context/policy.mjs. Hooks fail open on internal errors (never break a session),
// except that a guard that matched a rule always reports it.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";

const PROJECT = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const mode = process.argv[2];

function readInput() {
  try {
    return JSON.parse(readFileSync(0, "utf8") || "{}");
  } catch {
    return {};
  }
}

function emit(obj) {
  process.stdout.write(JSON.stringify(obj));
  process.exit(0);
}

function decide(decision, reason) {
  emit({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: decision, permissionDecisionReason: reason } });
}

function relPath(abs) {
  if (!abs) return null;
  const r = relative(PROJECT, abs).split("\\").join("/");
  return r.startsWith("..") ? null : r;
}

async function loadPolicy() {
  return import(join(PROJECT, "scripts", "ai-context", "policy.mjs"));
}

function newContentOf(input) {
  const t = input.tool_input ?? {};
  if (typeof t.content === "string") return t.content;
  if (typeof t.new_string === "string") return t.new_string;
  if (Array.isArray(t.edits)) return t.edits.map((e) => e.new_string ?? "").join("\n");
  if (typeof t.new_source === "string") return t.new_source;
  return "";
}

function isTracked(rel) {
  try {
    execFileSync("git", ["ls-files", "--error-unmatch", rel], { cwd: PROJECT, stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

const AREA_AR = {
  "Landing /coaching": "صفحة الهبوط /coaching",
  "Quiz UI (also / and /quiz, onboarding inside Quiz)": "الكويز (الصفحة الرئيسية / و/quiz)",
  "Admin flows": "لوحة الإدارة",
};

async function preEdit() {
  const input = readInput();
  const abs = input.tool_input?.file_path ?? input.tool_input?.notebook_path;
  const rel = relPath(abs);
  if (!rel) return;
  const policy = await loadPolicy();
  const content = newContentOf(input);

  // 1. Environment isolation: a Staging file must never point at the Production ref.
  const stagingFile = /(^|\/)\.env[^/]*staging|^\.github\/workflows\/[^/]*staging|^scripts\/[^/]*staging/i.test(rel);
  if (stagingFile && content.includes(policy.PRODUCTION_REF)) {
    decide("deny", `ممنوع: ${rel} ملف خاص بـStaging، والمحتوى الجديد فيه مرجع قاعدة بيانات Production (${policy.PRODUCTION_REF}). Staging يجب أن يستعمل ${policy.STAGING_REF} (docs/ENVIRONMENTS.md).`);
  }

  // 2. Generated files.
  const gen = policy.GENERATED.find((g) => g.pattern.test(rel));
  if (gen) decide("deny", `ممنوع: ${rel} ملف مولَّد ولا يُعدَّل يدوياً — ${gen.why}.`);

  // 3. Published migrations are immutable (Handbook §10.1 #4): add a new migration instead.
  if (/^supabase\/migrations\/.+\.sql$/.test(rel) && existsSync(abs) && isTracked(rel)) {
    decide("deny", `ممنوع: ${rel} migration منشورة ولا تُعدَّل أبداً. أنشئ ملفاً جديداً supabase/migrations/<timestamp>_<name>.sql (skill: migration-release).`);
  }

  // 4. Protected areas: the owner must approve in the permission prompt.
  const prot = policy.PROTECTED.find((p) => p.patterns.some((r) => r.test(rel)));
  if (prot) {
    decide("ask", `منطقة محمية (${AREA_AR[prot.area] ?? prot.area}): تعديل الملف ${rel}.\nوافق فقط إذا كنتَ طلبتَ هذا التعديل.`);
  }
}

async function preBash() {
  const input = readInput();
  const cmd = String(input.tool_input?.command ?? "");
  if (!cmd) return;
  const policy = await loadPolicy();
  const c = cmd.replace(/\s+/g, " ");

  // Messages are in Arabic: the owner reads them in the approval prompt (owner request 2026-12-11).
  if (/git push\b.*(--force\b|-f\b|--force-with-lease)/.test(c) && /\bmain\b/.test(c)) {
    decide("deny", "ممنوع: الدفع بالقوة (force-push) إلى main يعيد كتابة التاريخ المنشور (AGENTS.md).");
  }
  if (/staging/i.test(c) && c.includes(policy.PRODUCTION_REF)) {
    decide("deny", `ممنوع: هذا الأمر يخلط Staging مع قاعدة بيانات Production (${policy.PRODUCTION_REF}). Staging هو ${policy.STAGING_REF} (docs/ENVIRONMENTS.md).`);
  }
  // A dry-run only shows what would change; it is allowed without asking (owner 2026-12-11).
  // Judge each part of a chained command on its own, so "dry-run && real push" still asks.
  const segments = c.split(/&&|\|\||;|\|/).map((s) => s.trim()).filter(Boolean);
  const isDbWrite = (s) =>
    /\bsupabase\b.*\bdb\b.*\b(push|reset)\b/.test(s) ||
    /\bsupabase\b.*\bmigration\b.*\b(up|repair)\b/.test(s) ||
    /\bsupabase\b.*\blink\b/.test(s) ||
    /\bsupabase\b.*\bfunctions\b.*\bdeploy\b/.test(s) ||
    (s.includes(policy.PRODUCTION_REF) && /\b(psql|supabase|curl)\b/.test(s) && !/\bselect\b/i.test(s));
  const isDryRun = (s) => /\bsupabase\b.*\bdb\b.*\bpush\b/.test(s) && /--dry-run\b/.test(s) && !/\b--yes\b/.test(s);
  const writes = segments.filter((s) => isDbWrite(s) && !isDryRun(s));
  if (writes.length) {
    const w = writes.join(" ; ");
    const target = w.includes(policy.STAGING_REF)
      ? "قاعدة بيانات Staging (الاختبار)"
      : w.includes(policy.PRODUCTION_REF)
        ? "قاعدة بيانات Production (العملاء الحقيقيون)"
        : "المشروع المرتبط، وهو Production افتراضياً (العملاء الحقيقيون)";
    const what = /\bfunctions\b.*\bdeploy\b/.test(w)
      ? "نشر دالة خادم (Edge Function)"
      : /\bdb\b.*\breset\b/.test(w)
        ? "إعادة ضبط قاعدة البيانات بالكامل"
        : /\blink\b/.test(w)
          ? "تغيير المشروع المرتبط بقاعدة البيانات"
          : "تطبيق تعديلات (migrations) على قاعدة البيانات";
    decide("ask", `تعديل على ${target}: ${what}.\nالقاعدة: يُجرَّب على Staging أولاً، ولا يُطبَّق على Production إلا بموافقتك.\nالأمر: ${cmd.slice(0, 160)}`);
  }
  if (/\bvercel\b.*(--prod\b|\bpromote\b)/.test(c)) {
    decide("ask", "نشر مباشر على الموقع الحقيقي (Production) عبر Vercel. النشر العادي يتم تلقائياً بعد الدمج في main. وافق فقط إذا طلبتَ نشراً يدوياً.");
  }
  if (/git push\b.*\b(origin )?main\b/.test(c) && !/--dry-run/.test(c)) {
    decide("ask", "رفع مباشر إلى main، وmain يُنشر على الموقع الحقيقي. الطريقة العادية فرع وطلب دمج. وافق فقط إذا طلبتَ رفعاً مباشراً.");
  }
}

function markerPath(sessionId) {
  const dir = join(PROJECT, ".claude", "cache");
  mkdirSync(dir, { recursive: true });
  return join(dir, `edited-${String(sessionId || "unknown").replace(/[^a-zA-Z0-9_-]/g, "")}`);
}

async function postEdit() {
  const input = readInput();
  const abs = input.tool_input?.file_path ?? input.tool_input?.notebook_path;
  const rel = relPath(abs);
  if (!rel) return;
  const mapRelevant = /^(src\/|supabase\/(migrations|functions)\/|package\.json$|scripts\/ai-context\/)/.test(rel);
  if (mapRelevant) writeFileSync(markerPath(input.session_id), rel + "\n", { flag: "a" });
  if (!/^(src|supabase\/functions)\/.+\.(ts|tsx|mts|mjs)$/.test(rel) && !/^supabase\/migrations\//.test(rel)) return;

  const policy = await loadPolicy();
  const lines = [];

  if (/^supabase\/migrations\//.test(rel)) {
    lines.push(`Migration changed: ${rel}. Apply on STAGING ${policy.STAGING_REF} first and verify; Production only on the owner's word (skill: migration-release). If it changes an RPC the app calls, check the callers in docs/ai/generated/DB_USAGE.md.`);
  } else {
    const lib = await import(join(PROJECT, "scripts", "ai-context", "map-lib.mjs"));
    const index = lib.scanSources();
    const info = index[rel];
    if (info) {
      const importers = info.importedBy;
      const domains = [...new Set(importers.map((f) => index[f]?.domain))].filter(Boolean).sort();
      lines.push(`Impact of ${rel} [${info.domain}]: imported by ${importers.length} file(s)${domains.length ? ` in ${domains.join(", ")}` : ""}.`);
      if (info.rpcs.length || info.tables.length) {
        const shared = [];
        for (const name of [...info.rpcs, ...info.tables]) {
          const others = Object.entries(index)
            .filter(([f, i]) => f !== rel && (i.rpcs.includes(name) || i.tables.includes(name)))
            .map(([f]) => f);
          shared.push(`${name}${others.length ? ` (also used by ${others.length}: ${others.slice(0, 3).join(", ")}${others.length > 3 ? ", …" : ""})` : ""}`);
        }
        lines.push(`DB touched: ${shared.join("; ")}. Signature or row-shape changes need a new migration + Staging test.`);
      }
      // Tests reaching this file within 3 import hops.
      const tests = new Set();
      let frontier = [rel];
      const seen = new Set(frontier);
      for (let depth = 0; depth < 3 && frontier.length; depth++) {
        const next = [];
        for (const f of frontier) {
          for (const imp of index[f]?.importedBy ?? []) {
            if (seen.has(imp)) continue;
            seen.add(imp);
            if (/\.test\.tsx?$/.test(imp)) tests.add(imp);
            else next.push(imp);
          }
        }
        frontier = next;
      }
      if (/\.test\.tsx?$/.test(rel)) tests.add(rel);
      const chain = lib.readTestChain();
      const chained = new Set([...chain.pretest, ...chain.test]);
      const list = [...tests].sort();
      lines.push(
        list.length
          ? `Tests to run: ${list.slice(0, 8).map((t) => `npx --yes tsx ${t}${chained.has(t) ? "" : " (not in npm test)"}`).join(" ; ")}${list.length > 8 ? ` (+${list.length - 8} more)` : ""}.`
          : "No test reaches this file within 3 import hops — check by hand or say it is unverified.",
      );
    }
  }
  for (const c of policy.CONTRACTS) {
    if (c.files.includes(rel)) {
      lines.push(`CONTRACT ${c.id}: ${c.rule} Keep in step: ${[...c.files.filter((f) => f !== rel), ...c.sql.map((s) => `SQL ${s}`)].join(", ") || "—"}.`);
    }
  }
  if (lines.length) emit({ hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: lines.join("\n") } });
}

async function stop() {
  const input = readInput();
  if (input.stop_hook_active) return; // already asked once in this stop cycle
  const marker = markerPath(input.session_id);
  if (!existsSync(marker)) return;
  try {
    execFileSync("node", [join(PROJECT, "scripts", "ai-context", "gen-maps.mjs"), "--check"], { cwd: PROJECT, stdio: "pipe" });
    unlinkSync(marker);
    return; // maps current
  } catch (err) {
    const out = String(err.stdout ?? "").trim();
    if (!out.startsWith("MAP DRIFT")) return; // script failure: fail open
    unlinkSync(marker); // ask once per batch of edits
    emit({
      decision: "block",
      reason: `${out}\nخرائط النظام لم تعد محدّثة بعد تعديلات هذه الجلسة. This session changed code covered by the System/Dependency maps. Run \`node scripts/ai-context/gen-maps.mjs\`, review the diff of docs/ai/generated/, and include it with the change. If the drift comes from someone else's uncommitted work, say so instead of regenerating.`,
    });
  }
}

const handlers = { "pre-edit": preEdit, "pre-bash": preBash, "post-edit": postEdit, stop };
try {
  await (handlers[mode] ?? (async () => {}))();
} catch (err) {
  process.stderr.write(`[guard ${mode}] internal error, failing open: ${err?.message ?? err}\n`);
}
process.exit(0);
