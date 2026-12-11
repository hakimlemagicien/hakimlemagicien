// Shared scanner for the AI context maps (docs/ai/generated/*) and the Claude Code hooks.
// Read-only: it never touches application code. No dependencies beyond Node >= 18.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, dirname, resolve, sep } from "node:path";

export const ROOT = resolve(dirname(new URL(import.meta.url).pathname), "..", "..");

const SRC_EXT = /\.(ts|tsx|mts|mjs|js)$/;
const SKIP_DIRS = new Set(["node_modules", ".git", "dist", ".output", ".vercel", ".tanstack", ".nitro"]);

export function toPosix(p) {
  return p.split(sep).join("/");
}

export function walk(dir, filter = () => true, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const abs = join(dir, entry.name);
    if (entry.isDirectory()) walk(abs, filter, out);
    else if (filter(abs)) out.push(abs);
  }
  return out;
}

/** Domain = the unit used in the Dependency Map. Keep in sync with docs/ai/DEPENDENCY_MAP.md. */
export function domainOf(rel) {
  const p = toPosix(rel);
  let m;
  if (p === "src/routeTree.gen.ts") return "generated/routeTree";
  if ((m = p.match(/^src\/routes\/_platform\//))) return "routes/app";
  if ((m = p.match(/^src\/routes\/admin\//))) return "routes/admin";
  if ((m = p.match(/^src\/routes\/dev\//))) return "routes/dev";
  if ((m = p.match(/^src\/routes\/_authenticated\//))) return "routes/legacy-authenticated";
  if (p.startsWith("src/routes/")) return "routes/public";
  if ((m = p.match(/^src\/lib\/platform\/([^/]+)\//))) return `lib/platform/${m[1]}`;
  if (p.startsWith("src/lib/platform/")) return "lib/platform (core)";
  if ((m = p.match(/^src\/lib\/([^/]+)\//))) return `lib/${m[1]}`;
  if (p.startsWith("src/lib/")) return "lib (root)";
  if ((m = p.match(/^src\/components\/platform\/([^/]+)\//))) return `components/platform/${m[1]}`;
  if ((m = p.match(/^src\/components\/([^/]+)\//))) return `components/${m[1]}`;
  if (p.startsWith("src/components/")) return "components/landing (protected)";
  if (p.startsWith("src/hooks/")) return "hooks";
  if (p.startsWith("src/integrations/supabase/")) return "integrations/supabase";
  if (p.startsWith("src/")) return "src (root)";
  if ((m = p.match(/^supabase\/functions\/([^/]+)\//))) return `edge/${m[1]}`;
  return "other";
}

const IMPORT_RE = /(?:import|export)\s+(?:[^'"`;]*?\s+from\s+)?["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g;
const RPC_RE = /\.rpc\(\s*["'`]([A-Za-z0-9_]+)["'`]/g;
const FROM_RE = /\.from\(\s*["'`]([A-Za-z0-9_\-]+)["'`]/g;

function resolveImport(fromAbs, spec) {
  let base;
  if (spec.startsWith("@/")) base = join(ROOT, "src", spec.slice(2));
  else if (spec.startsWith(".")) base = resolve(dirname(fromAbs), spec);
  else return null; // package import
  const candidates = [base, `${base}.ts`, `${base}.tsx`, `${base}.mts`, `${base}.mjs`, `${base}.js`, join(base, "index.ts"), join(base, "index.tsx")];
  for (const c of candidates) {
    if (existsSync(c) && statSync(c).isFile()) return toPosix(relative(ROOT, c));
  }
  return null;
}

export function scanSourceFile(abs) {
  const text = readFileSync(abs, "utf8");
  const imports = new Set();
  for (const m of text.matchAll(IMPORT_RE)) {
    const spec = m[1] ?? m[2];
    const target = resolveImport(abs, spec);
    if (target) imports.add(target);
  }
  const rpcs = new Set();
  for (const m of text.matchAll(RPC_RE)) rpcs.add(m[1]);
  const tables = new Set();
  const buckets = new Set();
  for (const m of text.matchAll(FROM_RE)) {
    const before = text.slice(Math.max(0, m.index - 40), m.index);
    if (/storage\s*$/.test(before) || /storage[\s\S]*$/.test(before.split(/[;\n]{2,}/).pop() ?? "")) buckets.add(m[1]);
    else tables.add(m[1]);
  }
  return { imports: [...imports].sort(), rpcs: [...rpcs].sort(), tables: [...tables].sort(), buckets: [...buckets].sort() };
}

export function scanSources() {
  const files = [
    ...walk(join(ROOT, "src"), (f) => SRC_EXT.test(f)),
    ...walk(join(ROOT, "supabase", "functions"), (f) => SRC_EXT.test(f)),
  ];
  const index = {};
  for (const abs of files) {
    const rel = toPosix(relative(ROOT, abs));
    if (rel === "src/routeTree.gen.ts" || rel === "src/integrations/supabase/types.ts") {
      index[rel] = { domain: domainOf(rel), imports: [], rpcs: [], tables: [], buckets: [], importedBy: [] };
      continue;
    }
    index[rel] = { domain: domainOf(rel), ...scanSourceFile(abs), importedBy: [] };
  }
  for (const [rel, info] of Object.entries(index)) {
    for (const target of info.imports) index[target]?.importedBy.push(rel);
  }
  for (const info of Object.values(index)) info.importedBy.sort();
  return index;
}

const FN_RE = /create\s+(?:or\s+replace\s+)?function\s+(?:public\.)?"?([a-z_0-9]+)"?/gi;
const DROP_FN_RE = /drop\s+function\s+(?:if\s+exists\s+)?(?:public\.)?"?([a-z_0-9]+)"?/gi;
const TABLE_RE = /create\s+table\s+(?:if\s+not\s+exists\s+)?(?:public\.)?"?([a-z_0-9]+)"?/gi;
const RLS_RE = /alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?(?:public\.)?"?([a-z_0-9]+)"?\s+enable\s+row\s+level\s+security/gi;
const POLICY_RE = /create\s+policy\s+(?:"[^"]+"|[a-z_0-9]+)\s+on\s+(?:"?([a-z_0-9]+)"?\.)?"?([a-z_0-9]+)"?/gi;
const SECDEF_RE = /security\s+definer/i;
// Table-level grants (not ON FUNCTION). Tracks whether client roles (anon/authenticated) lost access.
const REVOKE_TBL_RE = /revoke\s+[a-z ,]+?\s+on\s+(?:table\s+)?(?:public\.)?"?([a-z_0-9]+)"?\s+from\s+([^;]+);/gi;
const GRANT_TBL_RE = /grant\s+[a-z ,]+?\s+on\s+(?:table\s+)?(?:public\.)?"?([a-z_0-9]+)"?\s+to\s+([^;]+);/gi;
const SCHEMA_WIDE_GRANT_RE = /grant\s+[^;]+\s+on\s+all\s+tables\s+in\s+schema\s+public\s+to\s+[^;]*(anon|authenticated)/i;

export function scanMigrations() {
  const dir = join(ROOT, "supabase", "migrations");
  const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".sql")).sort() : [];
  const functions = {}; // name -> { firstMigration, lastMigration, dropped, securityDefiner }
  const tables = {}; // name -> { createdIn, rls, policies, clientRevoked }
  for (const file of files) {
    const sql = readFileSync(join(dir, file), "utf8").replace(/--[^\n]*/g, "");
    // Split on CREATE FUNCTION boundaries to detect SECURITY DEFINER per definition.
    const chunks = sql.split(/(?=create\s+(?:or\s+replace\s+)?function\s)/i);
    for (const chunk of chunks) {
      const m = /^create\s+(?:or\s+replace\s+)?function\s+(?:public\.)?"?([a-z_0-9]+)"?/i.exec(chunk);
      if (!m) continue;
      const name = m[1].toLowerCase();
      const body = chunk.split(/\$\$|\$function\$/i).slice(0, 3).join(" ");
      const entry = (functions[name] ??= { firstMigration: file, lastMigration: file, dropped: false, securityDefiner: false });
      entry.lastMigration = file;
      entry.dropped = false;
      entry.securityDefiner = SECDEF_RE.test(chunk.slice(0, 4000)) || SECDEF_RE.test(body);
    }
    for (const m of sql.matchAll(DROP_FN_RE)) {
      const name = m[1].toLowerCase();
      // A drop followed by a re-create in the same file is a signature change, not a removal.
      const recreated = new RegExp(`create\\s+(?:or\\s+replace\\s+)?function\\s+(?:public\\.)?"?${name}"?\\s*\\(`, "i").test(sql.slice(m.index));
      if (functions[name] && !recreated) functions[name].dropped = true;
    }
    for (const m of sql.matchAll(TABLE_RE)) {
      const name = m[1].toLowerCase();
      tables[name] ??= { createdIn: file, rls: false, policies: 0, clientRevoked: false };
    }
    // Grants in file order: a later GRANT to anon/authenticated undoes an earlier REVOKE.
    const grantEvents = [
      ...[...sql.matchAll(REVOKE_TBL_RE)].map((m) => ({ at: m.index, kind: "revoke", name: m[1].toLowerCase(), roles: m[2] })),
      ...[...sql.matchAll(GRANT_TBL_RE)].map((m) => ({ at: m.index, kind: "grant", name: m[1].toLowerCase(), roles: m[2] })),
    ].sort((a, b) => a.at - b.at);
    for (const ev of grantEvents) {
      if (ev.name === "function" || !tables[ev.name]) continue;
      const anon = /\banon\b/i.test(ev.roles);
      const auth = /\bauthenticated\b/i.test(ev.roles);
      if (ev.kind === "revoke" && anon && auth) tables[ev.name].clientRevoked = true;
      if (ev.kind === "grant" && (anon || auth)) tables[ev.name].clientRevoked = false;
    }
    if (SCHEMA_WIDE_GRANT_RE.test(sql)) for (const t of Object.values(tables)) t.clientRevoked = false;
    for (const m of sql.matchAll(RLS_RE)) {
      const name = m[1].toLowerCase();
      (tables[name] ??= { createdIn: "(outside repo migrations)", rls: false, policies: 0 }).rls = true;
    }
    for (const m of sql.matchAll(POLICY_RE)) {
      if (m[1] && m[1].toLowerCase() !== "public") continue; // storage.objects etc. are not app tables
      const name = m[2].toLowerCase();
      (tables[name] ??= { createdIn: "(outside repo migrations)", rls: false, policies: 0 }).policies += 1;
    }
  }
  return { files, functions, tables, latest: files.at(-1) ?? null };
}

export function routePathOf(rel) {
  let p = toPosix(rel).replace(/^src\/routes\//, "").replace(/\.(tsx|ts)$/, "");
  if (p === "__root" || p.endsWith("README")) return null;
  p = p
    .split("/")
    .filter((seg) => !seg.startsWith("_"))
    .join("/");
  p = p.replace(/(^|\/)route$/, "").replace(/(^|\/)index$/, "");
  return `/${p}`.replace(/\/$/, "") || "/";
}

export function readTestChain() {
  const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
  const chain = (script) =>
    [...(pkg.scripts?.[script] ?? "").matchAll(/tsx\s+(\S+\.test\.tsx?)/g)].map((m) => m[1]);
  return { pretest: chain("pretest"), test: chain("test") };
}

export function allTestFiles() {
  return walk(join(ROOT, "src"), (f) => /\.test\.tsx?$/.test(f)).map((f) => toPosix(relative(ROOT, f))).sort();
}
