import {
  ATTENTION_SIGNAL_CONTRACTS,
  CLIENT_360_SECTIONS,
  CLIENT_APP_PREFIX,
  COMMAND_CENTER_DOMAIN,
  COMMAND_CENTER_PRODUCT,
  CONTENT_PUBLISHING_STATES,
  NOTIFICATION_CHANNELS,
  NUTRITION_BOUNDARIES,
  PROGRAM_BOUNDARIES,
  ADMIN_CHANGE_CLASSES,
  isAdminAppPath,
  isClientAppPath,
} from "./admin-architecture";
import { CURRENT_STAFF_ROLE, PLANNED_STAFF_ROLES, isCurrentStaffRole } from "./admin-access";
import { ADMIN_NAV_GROUPS, ADMIN_NAV_PRIMARY, listAdminNavHrefs } from "./admin-nav";
import { ADMIN_CLIENT_MIN_QUERY, ADMIN_CLIENT_PAGE_SIZE } from "./admin-clients-api";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

assert(COMMAND_CENTER_PRODUCT === "MAAKFIT", "product identity is MAAKFIT");
assert(COMMAND_CENTER_DOMAIN === "maakfit.com", "command center uses canonical product domain");
assert(CLIENT_APP_PREFIX === "/app", "client prefix");
assert(isClientAppPath("/app"), "/app is client");
assert(isClientAppPath("/app/nutrition"), "/app child is client");
assert(!isClientAppPath("/admin"), "admin is not client");
assert(isAdminAppPath("/admin"), "/admin is admin");
assert(isAdminAppPath("/admin/payments"), "payments is admin");
assert(!isAdminAppPath("/app"), "client is not admin");

const hrefs = listAdminNavHrefs();
assert(
  hrefs.every((href) => href.startsWith("/admin")),
  "nav stays inside /admin",
);
assert(!hrefs.some((href) => href.startsWith("/app")), "nav never points at client app");
assert(hrefs.includes("/admin/messages"), "coaching inbox is in nav");
assert(hrefs.includes("/admin/payments"), "payments is in nav");
assert(hrefs.includes("/admin/clients"), "clients foundation is in nav");
assert(ADMIN_NAV_GROUPS.length === 6, "six daily-ops groups");

const liveItems = [ADMIN_NAV_PRIMARY, ...ADMIN_NAV_GROUPS.flatMap((group) => group.items)].filter(
  (item) => item.status === "live",
);
assert(
  liveItems.every((item) =>
    [
      "/admin",
      "/admin/clients",
      "/admin/messages",
      "/admin/progress",
      "/admin/programs",
      "/admin/automation",
      "/admin/exercises",
      "/admin/nutrition",
      "/admin/nutrition/goals",
      "/admin/nutrition/templates",
      "/admin/nutrition/operations",
      "/admin/payments",
      "/admin/memberships",
      "/admin/commercial",
      "/admin/audit",
      "/admin/alerts",
      "/admin/notifications",
      "/admin/analytics",
      "/admin/product-settings",
      "/admin/support",
      "/admin/content",
      "/admin/studio",
      "/admin/coach-messages",
      "/admin/settings",
      "/admin/videos",
      "/admin/templates",
      "/admin/template-library",
    ].includes(item.to),
  ),
  "live nav is operational surfaces only",
);
assert(
  liveItems.some((item) => item.to === "/admin/clients"),
  "clients table is live",
);
assert(
  liveItems.some((item) => item.to === "/admin/audit"),
  "audit is an operational route",
);
assert(
  !liveItems.some((item) => item.to === "/admin/support"),
  "support lives under team hub, not sidebar",
);
assert(
  liveItems.some((item) => item.to === "/admin/settings"),
  "team hub settings is live",
);

assert(PROGRAM_BOUNDARIES.template !== PROGRAM_BOUNDARIES.assigned, "template ≠ assigned program");
assert(
  ADMIN_CHANGE_CLASSES.contentPublish.includes("NO_CODE_DEPLOY"),
  "content changes must not require code deploy",
);
assert(
  ADMIN_CHANGE_CLASSES.softwareDeploy.includes("CODE_DEPLOY_REQUIRED"),
  "software changes require deploy",
);
assert(
  NUTRITION_BOUNDARIES.library !== NUTRITION_BOUNDARIES.assigned,
  "meal library ≠ client assigned meal",
);
assert(NUTRITION_BOUNDARIES.plan !== NUTRITION_BOUNDARIES.library, "nutrition plan ≠ meal library");
assert(
  CONTENT_PUBLISHING_STATES.join(",") === "draft,review,published,archived",
  "publishing states",
);
assert(
  NOTIFICATION_CHANNELS.admin !== NOTIFICATION_CHANNELS.client,
  "admin vs client notifications",
);
assert(CLIENT_360_SECTIONS.includes("overview"), "client 360 has overview");
assert(CLIENT_360_SECTIONS.includes("activity"), "client 360 has activity");
assert(CLIENT_360_SECTIONS.includes("membership"), "client 360 has membership");
assert(CLIENT_360_SECTIONS.length === 7, "client 360 has seven tabs");
assert(
  ATTENTION_SIGNAL_CONTRACTS.some((item) => item.status === "LIVE"),
  "live signals exist",
);
assert(
  ATTENTION_SIGNAL_CONTRACTS.some((item) => item.status === "DOMAIN_RULE_REQUIRED"),
  "domain rules deferred",
);

assert(CURRENT_STAFF_ROLE === "admin", "current role remains admin");
assert(isCurrentStaffRole("admin"), "admin is staff");
assert(!isCurrentStaffRole("user"), "member role is not staff");
assert(PLANNED_STAFF_ROLES.includes("coach"), "coach role in staff model");
assert(PLANNED_STAFF_ROLES.includes("super_admin"), "super_admin role in staff model");
assert(ADMIN_CLIENT_MIN_QUERY >= 2, "client search is not load-all");
assert(ADMIN_CLIENT_PAGE_SIZE <= 25, "client search is paginated");

console.log("admin-foundation tests passed");
