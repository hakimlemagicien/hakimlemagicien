import assert from "node:assert/strict";
import { canRecordMealSwap, mealSwapAllowanceLabel, normalizeEntitlements } from "./entitlements";

// VIP from Production (2026-12-07): daily_swap_limit null + swaps_remaining_today 0 = unlimited.
const vip = normalizeEntitlements({
  tier: "vip",
  nutrition: { full_day: true, daily_swap_limit: null, swaps_used_today: 0, swaps_remaining_today: 0, multiple_alternatives: true },
});
assert.equal(vip.nutrition.dailySwapLimit, null);
assert.equal(canRecordMealSwap(vip), true);
assert.equal(mealSwapAllowanceLabel(vip), "تغييرات مرنة");

const premium = normalizeEntitlements({ tier: "premium", nutrition: { full_day: true, daily_swap_limit: null } });
assert.equal(canRecordMealSwap(premium), true);

const essential = normalizeEntitlements({
  tier: "essential",
  nutrition: { full_day: true, daily_swap_limit: 1, swaps_remaining_today: 0 },
});
assert.equal(canRecordMealSwap(essential), false);

const free = normalizeEntitlements({ tier: "free", nutrition: { full_day: false, daily_swap_limit: null } });
assert.equal(canRecordMealSwap(free), false);
console.log("entitlements-swap.test.ts: PASS");
