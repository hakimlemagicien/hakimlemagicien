import { createFileRoute } from "@tanstack/react-router";
import { MealLibraryV2 } from "@/components/admin/libraries/MealLibraryV2";

export const Route = createFileRoute("/admin/nutrition/")({
  ssr: false,
  head: () => ({ meta: [{ title: "التغذية | مركز التشغيل" }] }),
  component: MealLibraryV2,
});
