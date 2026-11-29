#!/usr/bin/env node
/**
 * STAGING ONLY — creates one fresh FREE client with real quiz answers (no program, no journey yet),
 * then writes a short-lived session to .tmp/qa-sess.json so the dev browser can open the app as that
 * client on first visit (program matching runs in the app, exactly like a new customer).
 *
 * Usage: node scripts/qa-staging-fresh-client-session.mjs [--login-only <email>]
 * The session file must be deleted right after the browser reads it.
 */
import { createClient } from "@supabase/supabase-js";
import { execSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";

const STAGING_REF = "dxerwrdpcflpnjvsnrjq";
const env = Object.fromEntries(
  readFileSync(".env.staging.local", "utf8")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#") && l.includes("="))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).replace(/^["']|["']$/g, "")]),
);
if (env.SUPABASE_PROJECT_ID !== STAGING_REF || !String(env.SUPABASE_URL).includes(STAGING_REF)) {
  console.error("STAGING_TARGET_MISMATCH — aborting.");
  process.exit(1);
}

const admin = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const dbUrl = `host=db.${STAGING_REF}.supabase.co port=5432 user=postgres dbname=postgres sslmode=require`;
const runSql = (sql) =>
  execSync(`psql "${dbUrl}" -v ON_ERROR_STOP=1 -q -A -t`, {
    input: sql,
    encoding: "utf8",
    env: { ...process.env, PGPASSWORD: env.SUPABASE_DB_PASSWORD },
  });
const q = (v) => `'${String(v).replace(/'/g, "''")}'`;

async function sessionFor(email) {
  const link = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (link.error) throw link.error;
  const res = await fetch(`${env.SUPABASE_URL}/auth/v1/verify`, {
    method: "POST",
    headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, "content-type": "application/json" },
    body: JSON.stringify({ type: "magiclink", token_hash: link.data.properties.hashed_token }),
  });
  const session = await res.json();
  if (!session.access_token) throw new Error("verify failed");
  mkdirSync(".tmp", { recursive: true });
  writeFileSync(".tmp/qa-sess.json", JSON.stringify(session));
  return session.user.id;
}

const loginOnly = process.argv.indexOf("--login-only");
if (loginOnly !== -1) {
  const id = await sessionFor(process.argv[loginOnly + 1]);
  console.log(`session ready for ${id}`);
  process.exit(0);
}

const email = `maakfit.fresh.${Date.now()}@example.com`;
const created = await admin.auth.admin.createUser({
  email,
  password: `Fr!${randomBytes(12).toString("base64url")}`,
  email_confirm: true,
  user_metadata: { password_set: true },
});
if (created.error) throw created.error;
const id = created.data.user.id;

const goalArg = process.argv.indexOf("--goal");
const goalId = goalArg !== -1 ? process.argv[goalArg + 1] : "glutes";
const answers = {
  gender: "female",
  goalId,
  trainingEnvironment: "home",
  trainingDaysPerWeek: 4,
  trainingLevel: "beginner",
  injuryIds: ["knee"],
  preferredTrainingDays: ["sun", "tue", "thu", "sat"],
  age: 29,
  heightCm: 163,
  weightKg: 61,
  activityLevel: "light",
  bodyType: "slim",
  investment: "standard",
  lastStep: "contact",
};
runSql(`
  UPDATE public.profiles SET full_name = ${q(goalId === "glutes" ? "هبة" : "سلمى")}, goal = ${q(goalId)}, training_type = 'home', location_preference = 'home',
    onboarding_completed_at = now(), first_login_seen_at = now(), updated_at = now()
  WHERE id = '${id}';
  INSERT INTO public.training_profiles (user_id, goal, training_type, location_preference, answers, updated_at)
  VALUES ('${id}', ${q(goalId)}, 'home', 'home', ${q(JSON.stringify(answers))}::jsonb, now())
  ON CONFLICT (user_id) DO UPDATE SET answers = EXCLUDED.answers, updated_at = now();
`);
await sessionFor(email);
console.log(`fresh client ${id} ${email}`);
