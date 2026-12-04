import { createFileRoute } from "@tanstack/react-router";
import { AdminShell } from "@/components/admin/AdminShell";
import { requireAdminRouteAccess } from "@/lib/admin/admin-access";
// Admin styles live in their own sheet, linked only under /admin, so member pages never download them
// (perf, 2026-12-04). React applies the stylesheet before showing the admin screen.
import adminCss from "../../styles-admin.css?url";
// Admin previews render member-app components, so the member sheet is linked here too.
import appCss from "../../styles-app.css?url";

export const Route = createFileRoute("/admin")({
  ssr: false,
  preload: false,
  beforeLoad: ({ location }) => requireAdminRouteAccess({ location }),
  head: () => ({
    meta: [{ title: "مركز التشغيل | MAAKFIT" }],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "stylesheet", href: adminCss },
    ],
  }),
  component: AdminShell,
});
