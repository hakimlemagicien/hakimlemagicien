import { createFileRoute } from "@tanstack/react-router";
import { TemplateLibraryPage } from "@/components/admin/templates-library/TemplateLibraryPage";

export const Route = createFileRoute("/admin/template-library")({
  ssr: false,
  head: () => ({ meta: [{ title: "مكتبة القوالب | مركز التشغيل" }] }),
  component: TemplateLibraryPage,
});
