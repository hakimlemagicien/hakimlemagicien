---
paths:
  - "src/routes/{index,quiz,coaching,pricing}.tsx"
  - "src/components/*.tsx"
  - "src/components/quiz/**"
  - "src/hooks/use-quiz-*"
  - "src/lib/quiz-*"
  - "src/assets/quiz/**"
  - "src/routes/admin/**"
  - "src/components/admin/**"
  - "src/lib/admin/**"
  - "supabase/functions/admin-*/**"
---

# Protected area — Landing / Quiz / Admin

- Do not modify without the owner's explicit approval for this change (AGENTS.md, APP_ARCHITECTURE §8). The pre-edit hook asks; approval of one change does not cover the next.
- Reading is fine. If the task only needs to read, do not edit.
- Quiz: `/` and `/quiz` share `QuizPage`; onboarding runs inside Quiz; keep `/quiz` for deep links and OTP. Keep the quiz photos (owner). Test the funnel after any change.
- Landing: marketing only, CTAs go to `/`. `PricingTransparency.tsx` hard-codes PRO prices (contract `pro-prices`).
- Admin: client guard `requireAdminRouteAccess` is UX; the real gate is SQL `has_role` / `admin_*` RPC checks and `verify-admin.ts`. Some client training code imports `src/lib/admin/**` — an admin edit can change client behaviour (check `Used by`).
