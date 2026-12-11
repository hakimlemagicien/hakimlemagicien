---
paths:
  - "src/routes/_platform/**"
  - "src/components/platform/**"
  - "src/hooks/**"
  - "src/lib/platform/*.ts"
---

# /app (the product)

- This is the product; normal work happens here (AGENTS.md). Speak as a personal platform: «تماريني», «هدفك», «عضويتك» — no marketing copy (APP_ARCHITECTURE §9).
- Session guard is `src/routes/_platform/route.tsx` (`getSession()`); do not duplicate auth checks in pages.
- Gates read `useMembership` / `entitlements.ts`. Never hard-code a tier list in a component: use the helpers (`isPaidMembershipTier`, `canUseCoachChat`, entitlements snapshot). Coach chat = premium (PRO), vip, admin (contract `coach-chat-access`).
- Free users: real limited value, never a home full of locks; water, weight logging and calorie calculator always open (FREE_MEMBERSHIP_V1.md, `.cursor/rules/home-hub.mdc`).
- Home page order and Daily Motivation Card rules: `.cursor/rules/home-hub.mdc`, `.cursor/rules/daily-motivation-card.mdc` (read them before changing `src/components/platform/home/**` or `home-hub.ts`).
- Water has no route (`/app/water` does not exist); it lives in the shell.
- Shell / nav / header: `PlatformShell.tsx`, `PlatformNav.tsx`, `PlatformHeaderActions.tsx` — shared by every screen (hub; check importers).
- Accent colour is orange `#F97316` (the Handbook's purple is superseded, owner 2026-12-11).
- Client design changes are paused (owner, 2026-12-06): keep the current design unless the task is a design task the owner asked for.
- Performance: `OptimizedImage`, fixed-size skeletons, lazy below-fold, React Query `staleTime` (docs/v1/PERFORMANCE.md).
- `components/admin` renders some of these components in previews: a change here can show in admin.
