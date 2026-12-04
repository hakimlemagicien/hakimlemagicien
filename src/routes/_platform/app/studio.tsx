import { createFileRoute } from "@tanstack/react-router";
import { HakimStudioPage } from "@/components/design-lab/PlatformDesignStudio";

export const Route = createFileRoute("/_platform/app/studio")({
  head: () => ({ meta: [{ title: "Studio | MAAKFIT" }] }),
  component: HakimStudioPage,
});
