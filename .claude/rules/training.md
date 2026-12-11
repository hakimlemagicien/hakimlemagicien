---
paths:
  - "src/lib/platform/{prescription,progression,progression-strategy,volume,continuity,goal-intelligence,strategy-matrix,program-generation,training-templates,workout-runtime,client-loop,coach-override,training-progress,training-assignment-orchestrator,training-auto-assign,training-strategy-hardening,exercise-media-variants,training-v2-release}/**"
  - "src/lib/platform/*{workout,training,exercise,session,program}*"
  - "src/hooks/use{TodayWorkout,WorkoutPlayer,ProgramContinuity,TrainingPreview,TrainingProgressSummary,PaidTrainingAutoAssign,AssignedTrainingRuntime,WorkoutCoachMessage,WorkoutIdentity}.ts"
  - "src/components/platform/workout/**"
  - "src/routes/_platform/app/program/**"
---

# Training engine (V2)

- Owner rules: a session never appears twice in the same week; only today's session can be resumed. Paid clients get their program automatically by goal — never wait on a coach gate. Men's templates never show women's media (video, cover, image) and vice versa — verify before saving.
- Hubs: `strategy-matrix/`, `prescription/`, `program-generation/` are imported by most other training domains. Check `Used by` in `docs/ai/generated/MODULE_GRAPH.md` before changing exports.
- Some training domains import `src/lib/admin/**` (protected); do not change admin code to make a client change work without approval.
- Each engine dir has its own `*.test.ts`; run it plus the tests the post-edit hook lists. `src/lib/platform/training-calendar-muscle-fix.test.ts` and `workout-runtime/*.test.ts` cover the weekly calendar and the player.
- Template references: `docs/TRAINING_TEMPLATE_UNIFIED_CONTRACT.md`, `docs/TRAINING_PROGRAM_TEMPLATE_MASTER_REFERENCE_V1.md` (read only the section you need; the sequence master doc is 150 KB).
- Exercise library uploads only on the owner's word; ask about doubtful clips first.
