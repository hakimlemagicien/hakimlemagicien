import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  blockedReasonAr,
  canSelect,
  customOverwrites,
  defaultSelection,
  isInactiveClient,
  progressAr,
  splitSelection,
  syncErrorAr,
  type SyncCandidate,
} from "./template-client-sync";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

const base: SyncCandidate = {
  assignment_id: "a",
  client_id: "c",
  client_name: "عميل",
  gender: "male",
  goal: "muscle",
  assignment_status: "active",
  assigned_at: "2026-12-01T00:00:00Z",
  starts_on: "2026-12-01",
  current_week: 2,
  duration_weeks: 8,
  sessions_done: 3,
  account_status: "active",
  membership_active: true,
  custom_this_session: false,
  custom_other_sessions: false,
  safety_alternative: false,
  training_now: false,
  blocked_reason: null,
};
const c = (patch: Partial<SyncCandidate>): SyncCandidate => ({ ...base, ...patch });

const plain = c({ assignment_id: "plain" });
const custom = c({ assignment_id: "custom", custom_this_session: true });
const otherDays = c({ assignment_id: "other", custom_other_sessions: true });
const paused = c({ assignment_id: "paused", account_status: "paused" });
const expired = c({ assignment_id: "expired", membership_active: false });
const training = c({ assignment_id: "training", training_now: true, blocked_reason: "training_now" });
const woman = c({ assignment_id: "woman", gender: "female", blocked_reason: "gender_mismatch" });
const all = [plain, custom, otherDays, paused, expired, training, woman];

// Default selection: plain clients and clients edited only on OTHER sessions are ticked;
// edited-on-this-session, paused, expired and blocked clients are not.
const def = defaultSelection(all);
assert(def.has("plain") && def.has("other"), "plain + other-session edits ticked by default");
assert(!def.has("custom"), "client with a custom edit on this session is unticked by default");
assert(!def.has("paused") && !def.has("expired"), "paused / expired clients unticked by default");
assert(!def.has("training") && !def.has("woman"), "blocked clients unticked");
assert(isInactiveClient(paused) && isInactiveClient(expired) && !isInactiveClient(plain), "inactive detection");

// Blocked clients can never be selected, even if the set contains them.
assert(!canSelect(training) && !canSelect(woman) && canSelect(custom), "canSelect");
const forced = new Set(["plain", "training", "woman", "custom"]);
const { update, keep } = splitSelection(all, forced);
assert(update.map((x) => x.assignment_id).sort().join() === "custom,plain", "only selectable clients are updated");
assert(keep.length === all.length - 2 && keep.some((x) => x.assignment_id === "woman"), "the rest are kept");

// Ticking a custom-edited client requires the explicit overwrite confirmation.
assert(customOverwrites(all, def).length === 0, "no overwrite confirmation by default");
assert(customOverwrites(all, forced).map((x) => x.assignment_id).join() === "custom", "custom overwrite listed");

assert(blockedReasonAr("gender_mismatch")?.includes("نسائي"), "gender reason text names the women's template");
assert(blockedReasonAr("training_now")?.includes("الآن"), "training-now reason text");
assert(blockedReasonAr(null) === null, "no reason");
assert(progressAr(c({ current_week: 0 })) === "لم يبدأ بعد", "scheduled progress");
assert(progressAr(plain).includes("الأسبوع 2 من 8"), "progress text");
assert(syncErrorAr("custom_edit_confirmation_required:سلمى").includes("سلمى"), "error names the client");
assert(syncErrorAr("whatever").includes("لم يتغيّر"), "unknown error says nothing changed");

// Server contract: the rules above are enforced again in SQL.
const sql = readFileSync(
  join(process.cwd(), "supabase/migrations/20261211120000_template_sync_existing_clients.sql"),
  "utf8",
);
assert(sql.includes("_require_staff_permission('training.manage')"), "staff permission on both RPCs");
assert(sql.includes("custom_edit_confirmation_required"), "server refuses custom overwrite without confirmation");
// One-way gender rule (owner, 2026-12-11): men never get women's media / templates; women may get men's.
assert(
  sql.includes("WHEN v_tgender = 'female' AND f.cgender IS DISTINCT FROM 'female' THEN 'gender_mismatch'"),
  "a women's template is refused for a man (or unknown gender)",
);
assert(
  sql.includes("WHEN f.cgender IS DISTINCT FROM 'female' AND f.preferred_media_variant = 'FEMALE' THEN 'gender_mismatch'"),
  "a man on women's media is refused",
);
assert(!sql.includes("f.cgender <> v_tgender"), "a woman on a men's template is NOT refused");
assert(!/v_tgender\s*=\s*'male'/.test(sql), "no rule blocks women from men's templates");
assert(sql.includes("s.status = 'IN_PROGRESS' AND s.session_date = CURRENT_DATE"), "today's session guard");
assert(sql.includes("'structure_mismatch'"), "structure guard");
assert(!/UPDATE public\.client_program_assignments\s+SET[^;]*(starts_on|template_version|status)\s*=/.test(sql), "start date / version / status untouched");
assert(!/DELETE FROM public\.(client_program_weeks|client_program_days|workout_set_logs|workout_sessions)/.test(sql), "weeks, days and logs never deleted");
assert(sql.includes("ce.exercise_id = v_src.exercise_id"), "kept exercises updated in place (history stays linked)");
assert(sql.includes("'program_template_clients_synced'") && sql.includes("'kept'"), "batch audit with kept clients");
assert(sql.includes("'client_program_template_synced'"), "per-client audit");

const editor = readFileSync(join(process.cwd(), "src/components/admin/programs/ProgramSessionEditor.tsx"), "utf8");
assert(editor.includes("TemplateClientSyncDialog") && editor.includes("setAskSync(true)"), "editor asks after save");

console.log("template-client-sync: ok");
