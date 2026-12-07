import { createFileRoute } from "@tanstack/react-router";
import { ContentStudio } from "@/components/admin/content/ContentStudio";

export const Route = createFileRoute("/admin/content")({
  ssr: false,
  head: () => ({ meta: [{ title: "المحتوى | مركز التشغيل" }] }),
  component: ContentStudio,
});
