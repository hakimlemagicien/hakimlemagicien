import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  MISSING_AR,
  buildClientInfoSections,
  diffIntakePatch,
  intakeErrorAr,
  parseClientIntakeValues,
  patchAffectsProgram,
  trainingLevelLabelAr,
} from "./client-intake";
import { describeClientActivity } from "./client-activity-present";
import type { AdminClientOverview } from "./admin-clients-api";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`FAIL: ${message}`);
}

const root = process.cwd();
const overview = {
  id: "c1",
  full_name: "نور",
  email: "nour@example.com",
  phone: null,
  avatar_path: null,
  goal: "GLUTE_GROWTH",
  city: null,
  training_type: "home",
  program_start_date: null,
  onboarding_completed_at: null,
  created_at: "2026-11-28T10:00:00Z",
  membership: { tier: "premium", is_active: true, source: "admin_override", starts_at: "2026-11-28", ends_at: "2027-02-28T00:00:00Z" },
  coaching: null,
  assignment: null,
  last_workout_at: null,
  notes_count: 0,
} as AdminClientOverview;

// 1. Parsing quiz answers
const values = parseClientIntakeValues({
  answers: {
    gender: "female",
    age: 27,
    heightCm: 163,
    weightKg: 61,
    activityLevel: "light",
    bodyType: "curvy",
    challengeId: "glutes",
    trainingEnvironment: "home",
    trainingDaysPerWeek: 3,
    injuryIds: ["none"],
  },
  trainingType: "home",
  level: "BEGINNER",
  allergy: null,
});
assert(values.gender === "female", "gender parsed");
assert(values.trainingDaysPerWeek === 3, "explicit days parsed");
assert(values.injuryIds.length === 0 && values.injuriesAnswered, "'none' means answered, no injuries");
assert(values.targetWeightKg === null, "missing target weight stays null");

const noDays = parseClientIntakeValues({ answers: { trainingDaysPerWeek: 7 }, trainingType: "both", level: null, allergy: null });
assert(noDays.trainingDaysPerWeek === null, "unsupported days are not shown as real");
assert(noDays.trainingEnvironment === "anywhere", "legacy 'both' maps to anywhere");

// 2. Sections: Arabic only, missing marked, no raw codes
const sections = buildClientInfoSections({ overview, values, level: "BEGINNER", allergy: null });
const allText = sections.flatMap((s) => s.rows.map((r) => `${r.label} ${r.value}`)).join(" | ");
for (const raw of ["beginner", "BEGINNER", "admin_override", "premium", "home", "curvy", "glutes", "light"]) {
  assert(!allText.includes(raw), `no raw code "${raw}" in the info sheet`);
}
assert(allText.includes("مبتدئ"), "level label in Arabic");
assert(allText.includes("المنزل"), "place label in Arabic");
assert(allText.includes("لا توجد إصابات"), "no injuries sentence");
assert(allText.includes(`الهاتف ${MISSING_AR}`), "missing phone marked");
assert(sections.map((s) => s.id).join() === "identity,body,goal,training,health,membership", "section order");
assert(!sections.find((s) => s.id === "identity")?.editable, "identity (gender) is read-only");
assert(trainingLevelLabelAr("intermediate") === "متوسط", "lowercase level label");

// 3. Patch diff + program impact
const same = diffIntakePatch(values, { trainingEnvironment: "home", trainingDaysPerWeek: 3, injuryIds: [] });
assert(Object.keys(same).length === 0, "unchanged values produce an empty patch");
const changed = diffIntakePatch(values, { trainingEnvironment: "gym", trainingDaysPerWeek: 4, injuryIds: ["knee"] });
assert(changed.trainingEnvironment === "gym" && changed.trainingDaysPerWeek === 4, "place/days diff");
assert(changed.injuryIds?.join() === "knee", "injuries diff");
assert(patchAffectsProgram(changed), "place/days/injuries require a program refresh");
assert(!patchAffectsProgram({ targetWeightKg: 55 }), "target weight alone does not");
const unanswered = parseClientIntakeValues({ answers: {}, trainingType: null, level: null, allergy: null });
assert(diffIntakePatch(unanswered, { injuryIds: [] }).injuryIds?.join() === "none", "first 'no injuries' answer is saved as none");
assert(intakeErrorAr(new Error("intake_days_invalid")).includes("2 و 5"), "Arabic error for days");

// 4. Activity timeline: human Arabic, no raw codes
const override = describeClientActivity({
  id: "e1",
  actorId: "cafdcff9-0000",
  subjectUserId: "c1",
  eventType: "membership_admin_override",
  metadata: { reason: "تفعيل بعد دفع واتساب", source: "admin_override", after_tier: "premium", after_ends_at: "2027-02-28T06:29:58Z" },
  createdAt: "2026-11-29T10:00:00Z",
});
assert(override.title === "تم تفعيل عضوية PRO", `override title: ${override.title}`);
assert(override.actor === "المدرب", "coach actor");
assert(!`${override.title} ${override.detail}`.includes("admin_override"), "no admin_override code");
assert(!`${override.title} ${override.detail}`.includes("cafdcff9"), "no short ids");
const unknown = describeClientActivity({
  id: "e2",
  actorId: null,
  subjectUserId: "c1",
  eventType: "something_new",
  metadata: {},
  createdAt: "2026-11-29T10:00:00Z",
});
assert(unknown.title !== "حدث تشغيلي مسجّل" && unknown.actor === "النظام", "unknown event fallback");
const intake = describeClientActivity({
  id: "e3",
  actorId: "a",
  subjectUserId: "c1",
  eventType: "client_intake_updated",
  metadata: { after: { trainingEnvironment: "gym", trainingDaysPerWeek: 4, injuryIds: ["knee"] }, reason: "طلب العميلة" },
  createdAt: "2026-11-29T10:00:00Z",
});
assert(intake.detail?.includes("النادي") && intake.detail.includes("الركبة"), "intake event detail");

// 5. Source contracts
const migration = readFileSync(join(root, "supabase/migrations/20261211150000_admin_set_client_intake.sql"), "utf8");
assert(migration.includes("_require_staff_permission('training.manage')"), "RPC checks staff permission");
assert(migration.includes("_write_audit_event"), "RPC writes an audit event");
assert(migration.includes("reason_required"), "RPC requires a reason");
assert(!/gender/i.test(migration.split("$$")[1] ?? ""), "RPC never touches gender");
assert(migration.includes("IN (2, 3, 4, 5)"), "days match STRATEGY_SUPPORTED_DAYS_PER_WEEK");

const membership = readFileSync(join(root, "src/components/admin/ClientMembershipWorkspace.tsx"), "utf8");
assert(!membership.includes('"essential", label'), "PLUS no longer offered");
assert(!membership.includes('"vip", label'), "VIP no longer offered");
assert(!membership.includes("$39"), "no hard-coded old price");
assert(membership.includes('resolvePublicOffer("premium"'), "PRO prices read from admin pricing data");

const page = readFileSync(join(root, "src/routes/admin/clients/$clientId.tsx"), "utf8");
assert(page.includes("إظهار الملاحظات المؤرشفة") && page.includes('role="switch"'), "labelled archived-notes switch");
assert(!page.includes("authorId.slice"), "no short author ids in notes");

const header = readFileSync(join(root, "src/components/admin/Client360Header.tsx"), "utf8");
assert(header.includes("معلومات العميل") && header.includes("<ClientInfoSheet"), "header opens the info sheet");

const refresh = readFileSync(join(root, "src/components/admin/ClientProgramRefreshCard.tsx"), "utf8");
assert(refresh.includes('reason_code === "EXACT_SAFE_MATCH"'), "only an exact match is applied in one press");
assert(refresh.includes("عيّن هذا البرنامج") && refresh.includes("إبقاء الحالي"), "non-exact match asks the coach first");
assert(!refresh.includes("useEffect"), "refresh never runs on its own");

console.log("client-intake.test.ts: all passed");
