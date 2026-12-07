import { createFileRoute } from "@tanstack/react-router";
import { CoachMessagesStudio } from "@/components/admin/content/CoachMessagesStudio";

export const Route = createFileRoute("/admin/coach-messages")({
  ssr: false,
  head: () => ({ meta: [{ title: "رسائل الكوتش | مركز التشغيل" }] }),
  component: CoachMessagesStudio,
});
