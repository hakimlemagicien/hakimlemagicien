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
  hasOwnLoggedSetsForSession,
  listOwnRecentWorkoutSessions,
  updateWorkoutSessionStatus,
} from "@/lib/platform/training-v2-api";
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

  useEffect(() => {
    const nextStatus = decision?.recommended_session_status;
    if (nextStatus !== "INTERRUPTED" && nextStatus !== "PARTIALLY_COMPLETED") return;
    const staleRow = (sessionsQuery.data ?? []).find((item) => item.status === "IN_PROGRESS");
    if (staleRow) void updateWorkoutSessionStatus(staleRow.id, nextStatus);
  }, [decision?.recommended_session_status, sessionsQuery.data]);

  const resumeCandidate =
    decision?.action === "RESUME_SESSION" && decision.resume_session_id
      ? ((sessionsQuery.data ?? []).find((item) => item.id === decision.resume_session_id) ?? null)
      : null;
  // A stale open row is not "unfinished" when that day's session was already completed.
  const completedSameDay = resumeCandidate
    ? (sessionsQuery.data ?? []).some(
        (item) =>
          item.id !== resumeCandidate.id &&
          item.status === "COMPLETED" &&
          item.sessionDate === resumeCandidate.sessionDate &&
          item.assignmentId === resumeCandidate.assignmentId,
      )
    : false;
  // Only today's own session can be resumed: an unfinished Monday stays "unfinished" on Monday and is
  // never offered again on Tuesday (owner report 2026-12-08 — same muscles two days in a row).
  const resumeIsToday = resumeCandidate?.sessionDate === getLocalDateKey();
  const resumeSession = completedSameDay || !resumeIsToday ? null : resumeCandidate;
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

  return {
    decision,
    resumeHasProgress,
    assignedPlans,
    todayId,
    todayKey: getLocalDateKey(),
    sessionsLoading: sessionsQuery.isLoading,
    strategyLoading: trainingQuery.isLoading,
  };
}

export type ContinuityAssignedPlans = Record<WeekdayId, WeekdayWorkoutPlan> | null;
