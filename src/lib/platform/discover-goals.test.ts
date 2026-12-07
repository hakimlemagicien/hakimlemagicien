import assert from "node:assert/strict";
import {
  contentVisibleToAudience,
  contentVisibleToGoal,
  normalizeQuizGoalId,
  parseDiscoverGoals,
} from "./discover-audience";

// Empty goal list = every goal.
assert.equal(contentVisibleToGoal([], "muscle"), true);
assert.equal(contentVisibleToGoal(undefined, null), true);
// Targeted post: only matching goals.
assert.equal(contentVisibleToGoal(["glutes"], "glutes"), true);
assert.equal(contentVisibleToGoal(["glutes"], "muscle"), false);
assert.equal(contentVisibleToGoal(["glutes"], null), false, "unknown goal sees only general posts");
// Canonical goal ids (MUSCLE_GROWTH, …) match quiz ids.
assert.equal(normalizeQuizGoalId("MUSCLE_GROWTH"), "muscle");
assert.equal(contentVisibleToGoal(["muscle"], "MUSCLE_GROWTH"), true);
assert.deepEqual(parseDiscoverGoals(["GLUTE_GROWTH", "glutes", 3, ""]), ["glutes"]);
// Gender and goal together: a women-only glutes post never reaches a man.
assert.equal(
  contentVisibleToAudience("female", "male") && contentVisibleToGoal(["glutes"], "muscle"),
  false,
);
console.log("discover-goals.test.ts: PASS");
