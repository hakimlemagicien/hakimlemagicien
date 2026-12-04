import { createFileRoute } from "@tanstack/react-router";
import { productionCanonicalUrl } from "@/lib/env/assert-environment";
import { QuizPage } from "@/components/quiz/QuizPage";

export const Route = createFileRoute("/quiz")({
  validateSearch: (search: Record<string, unknown>) => ({
    step: typeof search.step === "string" ? search.step : undefined,
  }),
  head: () => ({
    meta: [
      { title: "ابدأ تقييمك المجاني — MAAKFIT" },
      { name: "description", content: "ابدأ تحليلك الشخصي المجاني للحصول على خطتك المخصصة." },
    ],
    links: [{ rel: "canonical", href: productionCanonicalUrl("/quiz") }],
  }),
  component: QuizPage,
});
