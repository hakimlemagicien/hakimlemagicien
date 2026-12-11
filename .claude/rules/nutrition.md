---
paths:
  - "src/lib/platform/nutrition-strategy/**"
  - "src/lib/platform/*{nutrition,meal}*"
  - "src/hooks/use{NutritionPlan,NutritionAutoAssign,NutritionPreferences,AssignedNutritionRuntime,FreeNutritionPreviewOptions}.ts"
  - "src/components/platform/nutrition/**"
  - "src/routes/_platform/app/nutrition/**"
---

# Nutrition

- One nutrition library + per-client gram scaling (`portion-scaling.ts`, `swap-scaling`); no per-goal nutrition templates (owner, 2026-12-07). Old per-goal nutrition is archived.
- Paid clients get nutrition automatically by goal (no coach gate).
- FREE: one real breakfast by goal; other meals locked (FREE_MEMBERSHIP_V1.md). Swap limits come from the entitlements snapshot (`get_my_entitlements`), not from constants in components.
- The code's meal table is `meals` (older docs say `meal_library`).
- Tests: `nutrition-strategy/*.test.ts`, `src/lib/platform/meal-library.test.ts`; pretest runs the template catalog and macro quality tests.
- Detailed content rules: `docs/NUTRITION_LIBRARY_V2_EMPLOYEE_RULES.md` (read the section you need).
