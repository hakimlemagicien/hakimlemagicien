import type { AdminPermission } from "@/lib/admin/admin-permissions";

export type AdminNavStatus = "live" | "foundation";

export type AdminNavItem = {
  id: string;
  to: string;
  label: string;
  status: AdminNavStatus;
  requiredPermission?: AdminPermission;
};

export type AdminNavGroup = {
  id: string;
  label: string;
  items: AdminNavItem[];
};

/** Command Center is the daily entry — not nested under a section heading. */
export const ADMIN_NAV_PRIMARY: AdminNavItem = {
  id: "home",
  to: "/admin",
  label: "مركز التشغيل",
  status: "live",
  requiredPermission: "clients.basic_read",
};

/** Daily-ops groups. Section labels are visual only — never routes. */
export const ADMIN_NAV_GROUPS: AdminNavGroup[] = [
  {
    id: "clients",
    label: "العملاء",
    items: [
      {
        id: "clients",
        to: "/admin/clients",
        label: "العملاء",
        status: "live",
        requiredPermission: "clients.read",
      },
      {
        id: "messages",
        to: "/admin/messages",
        label: "الرسائل",
        status: "live",
        requiredPermission: "messages.manage",
      },
      {
        id: "progress",
        to: "/admin/progress",
        label: "التقدم",
        status: "live",
        requiredPermission: "progress.read",
      },
    ],
  },
  {
    id: "training",
    label: "التدريب",
    items: [
      {
        id: "templates-review",
        to: "/admin/templates",
        label: "البرامج التدريبية",
        status: "live",
        requiredPermission: "training.manage",
      },
      // «مكتبة القوالب» (2026-12-01): create / edit / delete templates; programs pick from it with «تغيير».
      {
        id: "template-library",
        to: "/admin/template-library",
        label: "مكتبة القوالب",
        status: "live",
        requiredPermission: "training.manage",
      },
      // «كل القوالب» (/admin/programs) left the menu 2026-11-30: sessions are edited inside
      // «البرامج التدريبية»; the page stays reachable from its «أدوات متقدمة» link.
      // «أتمتة البرامج» hidden 2026-11-30: client programs come only from «البرامج التدريبية»
      // (goal_template_assignments); automation rules are no longer read. Route kept at /admin/automation.
      {
        id: "exercises",
        to: "/admin/exercises",
        label: "مكتبة التمارين",
        status: "live",
        requiredPermission: "exercise.read",
      },
      {
        id: "videos",
        to: "/admin/videos",
        label: "الفيديوهات المطلوبة",
        status: "live",
        requiredPermission: "exercise.read",
      },
    ],
  },
  {
    id: "nutrition",
    label: "التغذية",
    items: [
      {
        id: "nutrition-goals",
        to: "/admin/nutrition/goals",
        label: "البرامج الغذائية",
        status: "live",
        requiredPermission: "nutrition.manage",
      },
      {
        id: "nutrition-templates",
        to: "/admin/nutrition/templates",
        label: "قوالب التغذية",
        status: "live",
        requiredPermission: "nutrition.manage",
      },
      {
        id: "nutrition-operations",
        to: "/admin/nutrition/operations",
        label: "عمليات التغذية",
        status: "live",
        requiredPermission: "nutrition.manage",
      },
      {
        id: "nutrition",
        to: "/admin/nutrition",
        label: "مكتبة الوجبات",
        status: "live",
        requiredPermission: "meal_library.manage",
      },
    ],
  },
  {
    id: "billing",
    label: "الاشتراكات والمدفوعات",
    items: [
      {
        id: "memberships",
        to: "/admin/memberships",
        label: "العضويات",
        status: "live",
        requiredPermission: "membership.read",
      },
      {
        id: "payments",
        to: "/admin/payments",
        label: "المدفوعات",
        status: "live",
        requiredPermission: "payments.read",
      },
      {
        id: "commercial",
        to: "/admin/commercial",
        label: "الأسعار والعروض",
        status: "live",
        requiredPermission: "memberships.manage",
      },
    ],
  },
  {
    id: "content",
    label: "المحتوى",
    items: [
      {
        id: "content",
        to: "/admin/content",
        label: "المحتوى",
        status: "live",
        requiredPermission: "content.manage",
      },
      {
        id: "studio",
        to: "/admin/studio",
        label: "ستوديو التصميم",
        status: "live",
        requiredPermission: "content.manage",
      },
      {
        id: "coach-messages",
        to: "/admin/coach-messages",
        label: "رسائل الكوتش",
        status: "live",
        requiredPermission: "content.manage",
      },
    ],
  },
  {
    id: "system",
    label: "الإدارة والنظام",
    items: [
      {
        id: "staff",
        to: "/admin/settings",
        label: "إدارة الفريق والصلاحيات",
        status: "live",
        requiredPermission: "staff.manage",
      },
      {
        id: "product-settings",
        to: "/admin/product-settings",
        label: "إعدادات المنتج",
        status: "live",
        requiredPermission: "staff.manage",
      },
      {
        id: "alerts",
        to: "/admin/alerts",
        label: "المشاكل والتنبيهات",
        status: "live",
        requiredPermission: "clients.basic_read",
      },
      {
        id: "notifications",
        to: "/admin/notifications",
        label: "الإشعارات",
        status: "live",
        requiredPermission: "support.manage",
      },
      {
        id: "analytics",
        to: "/admin/analytics",
        label: "التحليلات",
        status: "live",
        requiredPermission: "audit.read",
      },
      {
        id: "audit",
        to: "/admin/audit",
        label: "سجل التدقيق",
        status: "live",
        requiredPermission: "audit.read",
      },
    ],
  },
];

export const ADMIN_PLACEHOLDER_MODULES = [
  {
    id: "progress",
    path: "/admin/progress",
    title: "التقدم",
    purpose: "متابعة مراجعات التقدم التي تحتاج إجراء من الكوتش.",
    summary: "قواعد الاستحقاق العلمية غير معتمدة بعد، لذلك لا تُعرض تنبيهات وهمية.",
    later: "طابور مراجعات مستحقة مربوط بملف العميل عند اعتماد القاعدة.",
    source: "لا إشارة تقدّم جاهزة من طبقة البيانات الحالية.",
    contract: "DOMAIN_RULE_REQUIRED",
  },
  {
    id: "notifications",
    path: "/admin/notifications",
    title: "الإشعارات",
    purpose: "تنبيهات الطاقم التشغيلية داخل الإدارة.",
    summary: "تنبيه الأدمن منفصل عن إشعار العميل والحدث النظامي.",
    later: "مركز إشعارات للطاقم مع حالات القراءة.",
    source: "لا قائمة إشعارات إدارية معروضة بعد.",
    contract: "NOTIFICATION_CHANNELS",
  },
  {
    id: "analytics",
    path: "/admin/analytics",
    title: "التحليلات",
    purpose: "ملخصات تشغيلية مبنية على بيانات حقيقية فقط.",
    summary: "لا رسوم وهمية ولا مؤشرات مخترعة في هذه المرحلة.",
    later: "عدادات وقوائم معتمدة على الاستعلامات الحقيقية.",
    source: "ملخص اليوم يظهر في مركز التشغيل من الرسائل والمدفوعات فقط.",
    contract: "NO_FAKE_BI",
  },
] as const;

export function getAdminPlaceholder(moduleId: string) {
  return ADMIN_PLACEHOLDER_MODULES.find((item) => item.id === moduleId) ?? null;
}

export function listAdminNavItems(): AdminNavItem[] {
  return [ADMIN_NAV_PRIMARY, ...ADMIN_NAV_GROUPS.flatMap((group) => group.items)];
}

export function listAdminNavHrefs(): string[] {
  return listAdminNavItems().map((item) => item.to);
}

export function isAdminNavActive(pathname: string, href: string): boolean {
  const path = pathname.replace(/\/+$/, "") || "/";
  const target = href.replace(/\/+$/, "") || "/";

  // Support remains a tab inside the team hub. Audit now has its own route.
  if (target === "/admin/settings") {
    if (
      path === "/admin/settings" ||
      path.startsWith("/admin/settings/") ||
      path === "/admin/support" ||
      path.startsWith("/admin/support/")
    ) {
      return true;
    }
  }

  if (target === "/admin") return path === "/admin";
  if (!(path === target || path.startsWith(`${target}/`))) return false;
  const longerMatch = listAdminNavHrefs().some((other) => {
    const candidate = other.replace(/\/+$/, "") || "/";
    if (candidate === target || candidate === "/admin") return false;
    if (candidate.length <= target.length) return false;
    return path === candidate || path.startsWith(`${candidate}/`);
  });
  return !longerMatch;
}

/** Mobile bottom tabs — today (focus inbox), clients, messages; a raised «+» create button sits in the middle. */
export const ADMIN_MOBILE_BOTTOM_NAV: AdminNavItem[] = [
  {
    id: "home",
    to: "/admin",
    label: "اليوم",
    status: "live",
    requiredPermission: "clients.basic_read",
  },
  {
    id: "clients",
    to: "/admin/clients",
    label: "العملاء",
    status: "live",
    requiredPermission: "clients.read",
  },
  {
    id: "messages",
    to: "/admin/messages",
    label: "الرسائل",
    status: "live",
    requiredPermission: "messages.manage",
  },
];

export type AdminMobileMoreGroup = "templates" | "nutrition" | "billing" | "system";

export const ADMIN_MOBILE_MORE_GROUPS: Array<{ id: AdminMobileMoreGroup; label: string }> = [
  { id: "templates", label: "التدريب والفيديو" },
  { id: "nutrition", label: "التغذية والمحتوى" },
  { id: "billing", label: "الاشتراكات والتحليلات" },
  { id: "system", label: "النظام والتقارير" },
];

/** Items under mobile «المزيد» sheet, grouped. */
export const ADMIN_MOBILE_MORE_LINKS: Array<AdminNavItem & { group: AdminMobileMoreGroup }> = [
  {
    id: "templates-review",
    to: "/admin/templates",
    label: "البرامج التدريبية",
    status: "live",
    requiredPermission: "training.manage",
    group: "templates",
  },
  {
    id: "template-library",
    to: "/admin/template-library",
    label: "مكتبة القوالب",
    status: "live",
    requiredPermission: "training.manage",
    group: "templates",
  },
  {
    id: "videos",
    to: "/admin/videos",
    label: "الفيديوهات المطلوبة",
    status: "live",
    requiredPermission: "exercise.read",
    group: "templates",
  },
  {
    id: "nutrition-goals",
    to: "/admin/nutrition/goals",
    label: "البرامج الغذائية",
    status: "live",
    requiredPermission: "nutrition.manage",
    group: "nutrition",
  },
  {
    id: "nutrition-templates",
    to: "/admin/nutrition/templates",
    label: "قوالب التغذية",
    status: "live",
    requiredPermission: "nutrition.manage",
    group: "nutrition",
  },
  {
    id: "nutrition",
    to: "/admin/nutrition",
    label: "مكتبة الوجبات",
    status: "live",
    requiredPermission: "meal_library.manage",
    group: "nutrition",
  },
  {
    id: "exercises",
    to: "/admin/exercises",
    label: "مكتبة التمارين",
    status: "live",
    requiredPermission: "exercise.read",
    group: "templates",
  },
  {
    id: "memberships",
    to: "/admin/memberships",
    label: "العضويات",
    status: "live",
    requiredPermission: "membership.read",
    group: "billing",
  },
  {
    id: "payments",
    to: "/admin/payments",
    label: "المدفوعات",
    status: "live",
    requiredPermission: "payments.read",
    group: "billing",
  },
  {
    id: "commercial",
    to: "/admin/commercial",
    label: "الأسعار والعروض",
    status: "live",
    requiredPermission: "memberships.manage",
    group: "billing",
  },
  {
    id: "analytics",
    to: "/admin/analytics",
    label: "التحليلات",
    status: "live",
    requiredPermission: "audit.read",
    group: "billing",
  },
  {
    id: "progress",
    to: "/admin/progress",
    label: "التقدم",
    status: "live",
    requiredPermission: "progress.read",
    group: "system",
  },
  {
    id: "content",
    to: "/admin/content",
    label: "المحتوى",
    status: "live",
    requiredPermission: "content.manage",
    group: "nutrition",
  },
  {
    id: "notifications",
    to: "/admin/notifications",
    label: "الإشعارات",
    status: "live",
    requiredPermission: "support.manage",
    group: "nutrition",
  },
  {
    id: "alerts",
    to: "/admin/alerts",
    label: "المشاكل والتنبيهات",
    status: "live",
    requiredPermission: "clients.basic_read",
    group: "system",
  },
  {
    id: "product-settings",
    to: "/admin/product-settings",
    label: "إعدادات المنتج",
    status: "live",
    requiredPermission: "staff.manage",
    group: "system",
  },
  {
    id: "staff",
    to: "/admin/settings",
    label: "الفريق والإعدادات",
    status: "live",
    requiredPermission: "staff.manage",
    group: "system",
  },
  {
    id: "audit",
    to: "/admin/audit",
    label: "سجل التدقيق",
    status: "live",
    requiredPermission: "audit.read",
    group: "system",
  },
];

export function isAdminMobileBottomNavActive(pathname: string, href: string): boolean {
  if (href === "/admin/programs") {
    const path = pathname.replace(/\/+$/, "") || "/";
    return (
      path === "/admin/programs" ||
      path.startsWith("/admin/programs/") ||
      path === "/admin/training" ||
      path.startsWith("/admin/training/") ||
      path === "/admin/exercises" ||
      path.startsWith("/admin/exercises/")
    );
  }
  if (href === "/admin/nutrition") {
    const path = pathname.replace(/\/+$/, "") || "/";
    return path === "/admin/nutrition" || path.startsWith("/admin/nutrition/");
  }
  return isAdminNavActive(pathname, href);
}
