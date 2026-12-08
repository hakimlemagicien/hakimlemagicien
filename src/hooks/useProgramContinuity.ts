import { useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { PROFILE_TRAINING_KEY } from "@/hooks/useProfileExperience";
import type { ClientTrainingRuntime } from "@/lib/platform/assigned-program-api";
import {
  factsFromSessionRecords,
  enforceUniqueWeeklySessions,
  getProgramContinuityDecision,
  overlayTodayPlan,
  programDaysFromRuntime,
  type ContinuityDecision,
} from "@/lib/platform/continuity";
import { fetchMyTrainingProfile } from "@/lib/platform/profile-api";
import { getLocalDateKey, getUserTimeZone } from "@/lib/platform/readiness";
import {
  resolveTrainingStrategy,
  trainingStrategyInputFromProfileRow,
} from "@/lib/platform/strategy-matrix";
import { buildWeekdayPlansForAssignedRuntime } from "@/lib/platform/strategy-matrix/calendar-runtime";
import {
  countOwnCompletedWorkingSets,
  hasOwnLoggedSetsForSession,
  listOwnRecentWorkoutSessions,
  updateWorkoutSessionStatus,
} from "@/lib/platform/training-v2-api";
import {
  isResumableToday,
  pickPreviousOpenSession,
  previousSessionVerdict,
  sessionCompletionRatio,
  type PreviousSessionVerdict,
} from "@/lib/platform/continuity/session-completion";
import { readPendingQueue } from "@/lib/platform/workout-runtime/pending-sync";
import {
  getWeekdayIdFromDate,
  type WeekdayId,
  type WeekdayWorkoutPlan,
} from "@/lib/platform/weekly-workout-schedule";

export function useProgramContinuity(runtime: ClientTrainingRuntime | undefined, enabled: boolean) {
  const trainingQuery = useQuery({
    queryKey: PROFILE_TRAINING_KEY,
    queryFn: fetchMyTrainingProfile,
    enabled,
    staleTime: 60_000,
    retry: 1,
  });

  const resolvedStrategy = useMemo(() => {
    const training = trainingQuery.data;
    if (!training) return null;
    const input = trainingStrategyInputFromProfileRow({
      userId: "client",
      goal: training.goal,
      trainingType: training.trainingType,
      answers: training.answers as Record<string, unknown>,
    });
    const resolved = resolveTrainingStrategy(input);
    return resolved.ok ? resolved.strategy : null;
  }, [trainingQuery.data]);

  const sessionsQuery = useQuery({
    queryKey: ["workout-sessions-recent", runtime?.assignment?.id ?? "none"],
    queryFn: () => listOwnRecentWorkoutSessions(24),
    enabled,
    staleTime: 60 * 1000,
    retry: 1,
  });

  const decision = useMemo<ContinuityDecision | null>(() => {
    if (!enabled || !runtime || runtime.reason !== "ok" || !runtime.assignment) return null;
    const pending = typeof window !== "undefined" && readPendingQueue().length > 0;
    return getProgramContinuityDecision({
      assignmentId: runtime.assignment.id,
      assignmentStatus: runtime.reason === "ok" ? runtime.assignment.status : runtime.reason,
      timezone: getUserTimeZone(),
      now: new Date(),
      days: programDaysFromRuntime(runtime),
      sessions: factsFromSessionRecords(sessionsQuery.data ?? []),
      daysPerWeek: runtime.assignment.days_per_week,
      pendingSync: pending,
    });
  }, [enabled, runtime, sessionsQuery.data]);

  const todayKey = getLocalDateKey();
  const todayId = getWeekdayIdFromDate();
  const assignedPlans = useMemo(() => {
    if (!runtime || runtime.reason !== "ok") return null;
    const base = enforceUniqueWeeklySessions(
      buildWeekdayPlansForAssignedRuntime(runtime, resolvedStrategy),
    );
    if (!decision) return base;
    return enforceUniqueWeeklySessions(
      overlayTodayPlan({ assignedPlans: base, todayId, runtime, decision }),
    );
  }, [runtime, decision, todayId, resolvedStrategy]);
  const todayPlan = assignedPlans?.[todayId] ?? null;
  const todayProgramDayId =
    todayPlan && !todayPlan.isRestDay ? (todayPlan.programDayId ?? null) : null;
  const sessions = sessionsQuery.data ?? [];

  // Close stale open rows from EARLIER days only — never today's own session.
  useEffect(() => {
    const nextStatus = decision?.recommended_session_status;
    if (nextStatus !== "INTERRUPTED" && nextStatus !== "PARTIALLY_COMPLETED") return;
    const staleRow = sessions.find(
      (item) => item.status === "IN_PROGRESS" && item.sessionDate < todayKey,
    );
    if (staleRow) void updateWorkoutSessionStatus(staleRow.id, nextStatus);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [decision?.recommended_session_status, sessionsQuery.data, todayKey]);

  // A row dated today that belongs to ANOTHER program day (opened while an older build showed the wrong
  // session) is closed, so it can never be resumed or counted as today's training.
  useEffect(() => {
    if (!todayProgramDayId) return;
    const wrongDay = sessions.filter(
      (item) =>
        item.sessionDate === todayKey &&
        (item.status === "IN_PROGRESS" || item.status === "READY") &&
        item.assignmentDayId &&
        item.assignmentDayId !== todayProgramDayId,
    );
    wrongDay.forEach((item) => void updateWorkoutSessionStatus(item.id, "CANCELLED"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionsQuery.data, todayProgramDayId, todayKey]);

  const resumeCandidate =
    decision?.action === "RESUME_SESSION" && decision.resume_session_id
      ? (sessions.find((item) => item.id === decision.resume_session_id) ?? null)
      : // Today's own open session (the engine may point elsewhere after the strict weekly rule).
        (sessions.find(
          (item) =>
            item.status === "IN_PROGRESS" &&
            isResumableToday(item, { todayKey, todayProgramDayId }),
        ) ?? null);
  // A stale open row is not "unfinished" when that day's session was already completed.
  const completedSameDay = resumeCandidate
    ? sessions.some(
        (item) =>
          item.id !== resumeCandidate.id &&
          item.status === "COMPLETED" &&
          item.sessionDate === resumeCandidate.sessionDate &&
          item.assignmentId === resumeCandidate.assignmentId,
      )
    : false;
  // Only today's own planned session can be resumed (owner rule 2026-12-08): never yesterday's, and
  // never a row of another program day — the client must not train two sessions back to back.
  const resumeSession =
    completedSameDay || !isResumableToday(resumeCandidate, { todayKey, todayProgramDayId })
      ? null
      : resumeCandidate;
  const resumeProgressQuery = useQuery({
    queryKey: ["workout-session-has-sets", resumeSession?.id ?? "none"],
    queryFn: () =>
      hasOwnLoggedSetsForSession({
        sessionDate: resumeSession!.sessionDate,
        assignmentId: resumeSession!.assignmentId,
      }),
    enabled: Boolean(resumeSession),
    staleTime: 60 * 1000,
    retry: 1,
  });
  /** Show "resume" UI only when the client actually logged sets — opening the player is not progress. */
  const resumeHasProgress = Boolean(resumeSession) && resumeProgressQuery.data === true;

  // Previous session left open: ≥75% → count it as completed; <50% → short note; otherwise quiet.
  const previousOpen = pickPreviousOpenSession(sessions, {
    todayKey,
    assignmentId: runtime?.reason === "ok" ? runtime.assignment?.id : null,
  });
  const previousDoneQuery = useQuery({
    queryKey: ["workout-previous-working-sets", previousOpen?.id ?? "none"],
    queryFn: () =>
      countOwnCompletedWorkingSets({
        sessionDate: previousOpen!.sessionDate,
        assignmentId: previousOpen!.assignmentId,
      }),
    enabled: Boolean(previousOpen),
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });
  const previousVerdict: PreviousSessionVerdict =
    previousOpen && previousDoneQuery.data != null
      ? previousSessionVerdict(
          sessionCompletionRatio(
            previousDoneQuery.data,
            previousOpen.prescribedWorkingSets ?? null,
          ),
        )
      : "quiet";
  useEffect(() => {
    if (previousVerdict === "auto_complete" && previousOpen) {
      void updateWorkoutSessionStatus(previousOpen.id, "COMPLETED");
    }
  }, [previousVerdict, previousOpen?.id]);
  const previousUnfinished =
    previousVerdict === "remind" && previousOpen
      ? {
          sessionDate: previousOpen.sessionDate,
          title:
            runtime?.reason === "ok"
              ? (runtime.days.find((day) => day.day_id === previousOpen.assignmentDayId)
                  ?.title_ar ?? null)
              : null,
        }
      : null;

  return {
    decision,
    resumeHasProgress,
    assignedPlans,
    todayId,
    todayKey,
    /** Informative only (<50% done yesterday). Never changes today's session. */
    previousUnfinished,
    sessionsLoading: sessionsQuery.isLoading,
    strategyLoading: trainingQuery.isLoading,
  };
}

export type ContinuityAssignedPlans = Record<WeekdayId, WeekdayWorkoutPlan> | null;
