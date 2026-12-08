import { userScopedStorageKey } from "@/lib/platform/storage-owner";
import { isWarmUpActivityRole } from "@/lib/platform/training-templates/activity-roles";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  EFFORT_LABELS,
  getSetProgression,
  type EffortLevel,
  type WorkoutSessionExercise,
  type WorkoutSessionMeta,
} from "@/lib/platform/workout-session";
import { markWorkoutCompleted } from "@/lib/platform/platform-activity";
import { supabase } from "@/integrations/supabase/client";
import {
  clearWorkoutSession,
  getTodayWorkoutSessionKey,
  loadWorkoutSession,
  saveWorkoutProgress,
  type StoredExerciseProgress,
  type StoredSetLog,
} from "@/lib/platform/workout-progress-storage";
import {
  flushPendingWorkoutSetLogs,
  insertSafetySignal,
  listOwnSetLogsForDate,
  upsertWorkoutSetLog,
} from "@/lib/platform/workout-set-logs-api";
import {
  ensureExerciseExperience,
  ensureTrainingLevel,
  ensureWorkoutSession,
  getActiveWorkoutSession,
  listExerciseSetHistory,
  updateWorkoutSessionStatus,
  type WorkoutSessionRecord,
} from "@/lib/platform/training-v2-api";
import { getCoreExercisePrescription, getCalibrationAdjustment } from "@/lib/platform/prescription";
import { getNextSessionProgression, excludeCurrentSession } from "@/lib/platform/progression";
import type { RecoveryHoldState } from "@/lib/platform/progression/types";
import {
  parseProgressionStrategy,
  progressionForRuntime,
  type ProgressionStrategy,
} from "@/lib/platform/progression-strategy";
import type { CoreExercisePrescription } from "@/lib/platform/prescription";
import type { CalibrationAction } from "@/lib/platform/prescription/types";
import { fetchExercisesV2ByExternalIds } from "@/lib/platform/exercise-library-v2-api";
import type { ExerciseV2Metadata } from "@/lib/platform/exercise-library-v2";
import type {
  ExerciseSetHistoryItem,
  PrescriptionState,
  TrainingV2Effort,
} from "@/lib/platform/training-v2-contracts";
import {
  createWallClockRest,
  extendWallClockRest,
  remainingRestSeconds,
  restElapsedSeconds,
  type WallClockRest,
} from "@/lib/platform/workout-runtime/wall-clock-rest";
import { V2_EFFORT_LABELS_AR, effortV2ToLegacy } from "@/lib/platform/workout-runtime/effort";
import {
  nextLoadAfterCalibration,
  DEFAULT_LOADED_INCREMENT_KG,
} from "@/lib/platform/workout-runtime/calibration-runtime";
import { loadForPersistence, validateSetWrite } from "@/lib/platform/workout-runtime/set-result";
import { parseRepsLabel } from "@/lib/platform/workout-runtime/parse-reps";
import { primeWorkoutAudio } from "@/lib/platform/workout-runtime/audio";
import { parseTimedVolume, timedTargetSeconds } from "@/lib/platform/workout-runtime/timed-exercise";
import { resolveExerciseKind } from "@/lib/platform/workout-runtime/exercise-kind";
import { trackTrainingEvent } from "@/lib/platform/training-progress/analytics";
import { runClientLoopAfterSession } from "@/lib/platform/client-loop";
import { nextOpenIndex, rowBelongsToSlot } from "@/lib/platform/workout-runtime/session-tools";

/** Exercises swapped inside today's session (slot index → replacement), per account. */
function swapsStorageKey(sessionKey: string) {
  return userScopedStorageKey(`hakim:workout-swaps:v1:${sessionKey}`);
}

function readSwaps(sessionKey: string): Record<number, WorkoutSessionExercise> {
  if (typeof window === "undefined") return {};
  try {
    const value = JSON.parse(window.localStorage.getItem(swapsStorageKey(sessionKey)) ?? "{}");
    return value && typeof value === "object" ? (value as Record<number, WorkoutSessionExercise>) : {};
  } catch {
    return {};
  }
}

export type ExerciseRunStatus = "active" | "done" | "pending";
/** "go" = short 3-2-1 countdown before the next set (Training V2). */
export type PlayerPhase = "exercise" | "set-sheet" | "rest" | "go" | "complete";
export type WorkoutRuntimeMode = "v2" | "legacy_free";

export type ExerciseRunState = {
  completedSets: number;
  status: ExerciseRunStatus;
  /** Skipped by the client: closed for the flow, never counted as completed. */
  skipped?: boolean;
};

export type SetLogDraft = {
  weightKg: number;
  reps: number;
  durationSeconds: number;
  effort: EffortLevel;
  effortV2: TrainingV2Effort;
  notes: string;
  safetyFlag: boolean;
};

export type WorkoutPlayerOptions = {
  runtimeMode?: WorkoutRuntimeMode;
  goalId?: string | null;
  assignmentId?: string | null;
  /** Phase 7 recovery/deload gate. Phase 6 consumes this; the player does not recompute weekly volume. */
  recoveryHold?: RecoveryHoldState;
  /** Phase 8 continuity → Phase 4 prescription_state. Does not change training_level. */
  prescriptionState?: PrescriptionState | null;
  progressionStrategy?: ProgressionStrategy | string | null;
};

function createInitialProgress(
  exercises: WorkoutSessionExercise[],
  initialExerciseIndex: number,
  sessionKey: string,
): {
  progress: ExerciseRunState[];
  exerciseIndex: number;
  setLogs: StoredSetLog[];
  rest: WallClockRest | null;
  sessionId: string | null;
  startedAt: string | null;
  hydrationLastShownAt: string | null;
} {
  const stored = loadWorkoutSession(sessionKey, exercises.length);
  if (stored) {
    const allDone = stored.progress.every((item) => item.status === "done");
    return {
      progress: stored.progress.map((item) => ({
        completedSets: item.completedSets,
        status: item.status,
        ...(item.skipped ? { skipped: true } : {}),
      })),
      exerciseIndex: stored.exerciseIndex,
      setLogs: stored.setLogs,
      rest: allDone ? null : (stored.rest ?? null),
      sessionId: stored.sessionId ?? null,
      startedAt: stored.startedAt ?? null,
      hydrationLastShownAt: stored.hydrationLastShownAt ?? null,
    };
  }

  return {
    progress: exercises.map((_, index) => ({
      completedSets: 0,
      status:
        index === initialExerciseIndex
          ? "active"
          : index < initialExerciseIndex
            ? "done"
            : "pending",
    })),
    exerciseIndex: initialExerciseIndex,
    setLogs: [],
    rest: null,
    sessionId: null,
    startedAt: null,
    hydrationLastShownAt: null,
  };
}

export function useWorkoutPlayer(
  baseExercises: WorkoutSessionExercise[],
  meta: WorkoutSessionMeta,
  initialExerciseIndex = 0,
  options: WorkoutPlayerOptions = {},
) {
  const runtimeMode: WorkoutRuntimeMode = options.runtimeMode ?? "v2";
  const isV2 = runtimeMode === "v2";
  // The session key stays on the program's own slots, so a swap never starts a new session.
  const sessionKey = useMemo(
    () =>
      getTodayWorkoutSessionKey(
        baseExercises.map((item) => item.assignmentExerciseId ?? item.external_id),
      ),
    [baseExercises],
  );
  const [swaps, setSwaps] = useState<Record<number, WorkoutSessionExercise>>({});
  useEffect(() => {
    setSwaps(readSwaps(sessionKey));
  }, [sessionKey]);
  /** Today's exercises with in-session swaps applied (the program itself is untouched). */
  const exercises = useMemo(
    () => baseExercises.map((item, index) => swaps[index] ?? item),
    [baseExercises, swaps],
  );
  const initialState = useMemo(
    () => createInitialProgress(exercises, initialExerciseIndex, sessionKey),
    [exercises, initialExerciseIndex, sessionKey],
  );

  const [exerciseIndex, setExerciseIndex] = useState(initialState.exerciseIndex);
  const [progress, setProgress] = useState<ExerciseRunState[]>(initialState.progress);
  const [setLogs, setSetLogs] = useState<StoredSetLog[]>(initialState.setLogs);
  const [phase, setPhase] = useState<PlayerPhase>(() => {
    const allDone = initialState.progress.every((item) => item.status === "done");
    if (allDone && exercises.length > 0) return "complete";
    if (initialState.rest) return "rest";
    return "exercise";
  });
  const [setInProgress, setSetInProgress] = useState(false);
  const setInProgressRef = useRef(false);
  setInProgressRef.current = setInProgress;
  const [currentSetNumber, setCurrentSetNumber] = useState(1);
  const [restClock, setRestClock] = useState<WallClockRest | null>(initialState.rest);
  /** Rest that started when the client tapped «أنهيت الجولة» (runs while the report is open). */
  const [reportRestClock, setReportRestClock] = useState<WallClockRest | null>(null);
  const [restSecondsLeft, setRestSecondsLeft] = useState(
    initialState.rest ? remainingRestSeconds(initialState.rest) : 90,
  );
  const [restTotalSeconds, setRestTotalSeconds] = useState(
    initialState.rest?.prescribed_rest_seconds ?? 90,
  );
  const [videoOpen, setVideoOpen] = useState(false);
  const [videoAutoPlay, setVideoAutoPlay] = useState(false);
  const [heroKey, setHeroKey] = useState(0);
  const [dbSession, setDbSession] = useState<WorkoutSessionRecord | null>(null);
  const [v2ById, setV2ById] = useState<Record<string, ExerciseV2Metadata>>({});
  const [historyById, setHistoryById] = useState<Record<string, ExerciseSetHistoryItem[]>>({});
  const [trainingLevel, setTrainingLevel] = useState<"UNASSESSED" | "BEGINNER" | "INTERMEDIATE">(
    "UNASSESSED",
  );
  const [experienceById, setExperienceById] = useState<
    Record<string, "NEW" | "CALIBRATING" | "FAMILIAR" | "ESTABLISHED">
  >({});
  const [calibrationAction, setCalibrationAction] = useState<CalibrationAction | null>(null);
  const [syncStatus, setSyncStatus] = useState<"SAVED" | "PENDING_SYNC" | null>(null);
  const [hydrationVisible, setHydrationVisible] = useState(false);
  const [hydrationLastShownAt, setHydrationLastShownAt] = useState<string | null>(
    initialState.hydrationLastShownAt,
  );
  const [sessionStartedAt, setSessionStartedAt] = useState<string | null>(initialState.startedAt);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [editingSet, setEditingSet] = useState(false);
  const savingRef = useRef(false);
  const ensuringRef = useRef(false);
  const startedTrackedRef = useRef(false);
  const setStartedAtRef = useRef<string | null>(null);
  const sessionIdRef = useRef<string | null>(initialState.sessionId);

  // Pages usually create the player before the session's exercises have loaded, so the
  // state above starts from an empty list. Once the exercises arrive, hydrate from the
  // stored session; otherwise per-exercise progress stays empty and the round counter
  // never advances (seen in legacy_free mode, which has no DB sync to repair it).
  useEffect(() => {
    if (exercises.length === 0 || progress.length === exercises.length) return;
    const allDone = initialState.progress.every((item) => item.status === "done");
    setExerciseIndex(initialState.exerciseIndex);
    setProgress(initialState.progress);
    setSetLogs(initialState.setLogs);
    setRestClock(initialState.rest);
    if (initialState.rest) {
      setRestTotalSeconds(initialState.rest.prescribed_rest_seconds);
      setRestSecondsLeft(remainingRestSeconds(initialState.rest));
    }
    setPhase(allDone ? "complete" : initialState.rest ? "rest" : "exercise");
    sessionIdRef.current = sessionIdRef.current ?? initialState.sessionId;
    setSessionStartedAt((value) => value ?? initialState.startedAt);
    setHydrationLastShownAt((value) => value ?? initialState.hydrationLastShownAt);
  }, [exercises.length, initialState, progress.length]);

  // Phase 10: an open set report (and the rest that started with it) survives a refresh,
  // a closed app or a locked phone — the client finds the report as they left it.
  // Per account: two clients on one phone must never get each other's open report.
  const reportDraftKey = userScopedStorageKey(`hakim:workout-report-draft:v1:${sessionKey}`);
  const reportRestoredRef = useRef(false);
  /** Set when a saved draft is restored, so the "new set" defaults don't overwrite it. */
  const keepRestoredDraftRef = useRef(false);

  const currentExercise = exercises[exerciseIndex];
  const currentProgress = progress[exerciseIndex] ?? {
    completedSets: 0,
    status: "pending" as const,
  };
  const currentMeta = currentExercise ? v2ById[currentExercise.external_id] : undefined;
  // Programs keep time in the reps label ("5 min", "30-45 sec"); read it so the treadmill
  // and warm-ups are timed even when the catalog row has no prescription_mode.
  const timedVolume = parseTimedVolume(currentExercise?.reps);
  // Training V2 phase 3: the kind (from the library's own fields) decides load / reps / time.
  const exerciseKind = resolveExerciseKind({
    exerciseType: currentExercise?.exerciseType ?? null,
    activityRole: currentExercise?.activityRole ?? null,
    prescriptionMode: currentMeta?.prescription_mode ?? null,
    isBodyweight: currentMeta?.is_bodyweight ?? null,
    loadingType: currentMeta?.loading_type ?? null,
    conditioningClass: currentMeta?.conditioning_class ?? null,
    reps: currentExercise?.reps ?? null,
    durationSeconds: currentExercise?.durationSeconds ?? null,
  });
  const isTimed = exerciseKind.measure === "time";
  /** No load is asked or stored when the kind does not use one. */
  const isBodyweight = currentMeta?.is_bodyweight === true || !exerciseKind.requiresLoad;

  const prescription: CoreExercisePrescription | null = useMemo(() => {
    if (!isV2 || !currentExercise || !currentMeta) return null;
    try {
      const parsed = parseRepsLabel(currentExercise.reps);
      const priorHistory = excludeCurrentSession(
        historyById[currentExercise.external_id] ?? [],
        dbSession?.id ?? sessionIdRef.current,
      );
      const rawProgression = getNextSessionProgression({
        externalId: currentExercise.external_id,
        exercise: currentMeta,
        history: priorHistory,
        trainingLevel,
        exerciseExperience: experienceById[currentExercise.external_id] ?? "NEW",
        requiredWorkingSets: currentExercise.sets,
        repMin: parsed?.min ?? 8,
        repMax: parsed?.max ?? 12,
        durationMin:
          parseTimedVolume(currentExercise.reps)?.minSeconds ??
          (currentExercise.durationSeconds ? Math.max(20, currentExercise.durationSeconds - 10) : 20),
        durationMax:
          parseTimedVolume(currentExercise.reps)?.maxSeconds ?? currentExercise.durationSeconds ?? 40,
        prescribedLoad: currentExercise.suggestedWeightKg || null,
        recoveryHold: options.recoveryHold ?? "NORMAL",
      });
      const progression = progressionForRuntime(
        parseProgressionStrategy(options.progressionStrategy),
        rawProgression,
      );
      return getCoreExercisePrescription({
        goalId: options.goalId ?? null,
        trainingLevel,
        exerciseExperience: experienceById[currentExercise.external_id] ?? "NEW",
        exercise: currentMeta,
        recentHistory: priorHistory,
        assigned: {
          sets: currentExercise.sets,
          reps: currentExercise.reps,
          rest_seconds: currentExercise.restSeconds,
          suggested_weight_kg: currentExercise.suggestedWeightKg,
          duration_seconds: currentExercise.durationSeconds,
        },
        now: new Date(),
        progression,
        prescriptionState: options.prescriptionState ?? null,
      });
    } catch {
      return null;
    }
  }, [
    currentExercise,
    currentMeta,
    dbSession?.id,
    experienceById,
    historyById,
    isV2,
    options.goalId,
    options.recoveryHold,
    options.prescriptionState,
    options.progressionStrategy,
    trainingLevel,
  ]);

  const [setDraft, setSetDraft] = useState<SetLogDraft>({
    weightKg: currentExercise?.suggestedWeightKg ?? 0,
    reps: 10,
    durationSeconds: currentExercise?.durationSeconds ?? 30,
    effort: "medium",
    effortV2: "IDEAL",
    notes: "",
    safetyFlag: false,
  });

  useEffect(() => {
    if (reportRestoredRef.current) return;
    if (exercises.length === 0 || progress.length !== exercises.length) return;
    reportRestoredRef.current = true;
    if (typeof window === "undefined") return;
    try {
      const raw = window.localStorage.getItem(reportDraftKey);
      if (!raw) return;
      const saved = JSON.parse(raw) as {
        exerciseIndex: number;
        setNumber: number;
        draft: SetLogDraft;
        restClock: WallClockRest | null;
      };
      const done = progress[saved.exerciseIndex]?.completedSets ?? 0;
      if (!exercises[saved.exerciseIndex] || saved.setNumber !== done + 1) {
        window.localStorage.removeItem(reportDraftKey);
        return;
      }
      // Back to the exercise whose report was open, whatever the link pointed at.
      if (saved.exerciseIndex !== exerciseIndex) {
        setExerciseIndex(saved.exerciseIndex);
        setHeroKey((value) => value + 1);
      }
      setCurrentSetNumber(saved.setNumber);
      keepRestoredDraftRef.current = true;
      setSetDraft(saved.draft);
      setReportRestClock(saved.restClock);
      setSetInProgress(true);
      setVideoOpen(true);
      setPhase("set-sheet");
    } catch {
      window.localStorage.removeItem(reportDraftKey);
    }
  }, [exerciseIndex, exercises, progress, reportDraftKey]);

  useEffect(() => {
    if (typeof window === "undefined" || !reportRestoredRef.current) return;
    if (phase === "set-sheet" && !editingSet) {
      window.localStorage.setItem(
        reportDraftKey,
        JSON.stringify({
          exerciseIndex,
          setNumber: currentSetNumber,
          draft: setDraft,
          restClock: reportRestClock,
        }),
      );
    } else {
      window.localStorage.removeItem(reportDraftKey);
    }
  }, [currentSetNumber, editingSet, exerciseIndex, phase, reportDraftKey, reportRestClock, setDraft]);

  const lastLogForCurrent = useMemo(() => {
    if (!currentExercise) return null;
    return (
      [...setLogs]
        .reverse()
        .find((log) => log.exerciseExternalId === currentExercise.external_id && !log.skipped) ??
      null
    );
  }, [currentExercise, setLogs]);

  const v2Targets = useMemo(() => {
    const parsed = parseRepsLabel(currentExercise?.reps);
    const fallbackMin = parsed?.min ?? 8;
    const fallbackMax = parsed?.max ?? 12;
    const loadKnown =
      prescription?.load_source === "RECENT_HISTORY" && prescription.prescribed_load != null;
    let weightKg = loadKnown ? prescription.prescribed_load! : (lastLogForCurrent?.weightKg ?? 0);
    if (
      prescription?.status === "CALIBRATION_REQUIRED" ||
      prescription?.status === "RECALIBRATION_REQUIRED"
    ) {
      weightKg = lastLogForCurrent?.weightKg ?? 0;
    }
    if (calibrationAction && lastLogForCurrent?.weightKg != null) {
      const next = nextLoadAfterCalibration({
        action: calibrationAction,
        currentLoad: lastLogForCurrent.weightKg,
        incrementKg: isBodyweight ? null : DEFAULT_LOADED_INCREMENT_KG,
      });
      if (next.load != null) weightKg = next.load;
    }
    return {
      setNumber: currentSetNumber,
      weightKg,
      loadKnown: loadKnown && prescription?.status !== "CALIBRATION_REQUIRED",
      reps: prescription?.rep_max ?? fallbackMax,
      repsMin: prescription?.rep_min ?? fallbackMin,
      repsMax: prescription?.rep_max ?? fallbackMax,
      // The program's own time label wins over generic progression defaults (20–40 s).
      durationMin:
        timedVolume?.minSeconds ?? prescription?.duration_min ?? currentExercise?.durationSeconds ?? null,
      durationMax:
        timedVolume?.maxSeconds ?? prescription?.duration_max ?? currentExercise?.durationSeconds ?? null,
      restSeconds: prescription?.recommended_rest_seconds ?? currentExercise?.restSeconds ?? 90,
      setType: isWarmUpActivityRole(currentExercise?.activityRole)
        ? ("WARMUP" as const)
        : ("WORKING" as const),
    };
  }, [
    calibrationAction,
    currentExercise,
    currentSetNumber,
    isBodyweight,
    lastLogForCurrent,
    prescription,
    timedVolume?.minSeconds,
    timedVolume?.maxSeconds,
  ]);

  const currentSetTargets = useMemo(() => {
    if (!isV2) {
      if (!currentExercise) return getSetProgression({ setNumber: 1, baseWeightKg: 0 });
      return getSetProgression({
        setNumber: currentSetNumber,
        baseWeightKg: currentExercise.suggestedWeightKg,
        lastWeightKg: currentSetNumber > 1 ? (lastLogForCurrent?.weightKg ?? null) : null,
      });
    }
    return {
      setNumber: v2Targets.setNumber,
      weightKg: v2Targets.weightKg,
      reps: v2Targets.reps,
      repsMin: v2Targets.repsMin,
      repsMax: v2Targets.repsMax,
    };
  }, [currentExercise, currentSetNumber, isV2, lastLogForCurrent, v2Targets]);

  useEffect(() => {
    if (!currentExercise) return;
    if (keepRestoredDraftRef.current) {
      keepRestoredDraftRef.current = false;
      return;
    }
    if (phase === "rest" || phase === "set-sheet") return;
    const nextSetNumber = Math.min(
      Math.max(currentProgress.completedSets + 1, 1),
      Math.max(currentExercise.sets, 1),
    );
    setCurrentSetNumber(nextSetNumber);
    if (isV2) {
      setSetDraft({
        weightKg: v2Targets.weightKg,
        reps: v2Targets.repsMax,
        durationSeconds: v2Targets.durationMax ?? currentExercise.durationSeconds ?? 30,
        effort: "medium",
        effortV2: lastLogForCurrent?.effortV2 ?? "IDEAL",
        notes: "",
        safetyFlag: false,
      });
      return;
    }
    const targets = getSetProgression({
      setNumber: nextSetNumber,
      baseWeightKg: currentExercise.suggestedWeightKg,
      lastWeightKg: nextSetNumber > 1 ? (lastLogForCurrent?.weightKg ?? null) : null,
    });
    setSetDraft({
      weightKg: targets.weightKg,
      reps: targets.reps,
      durationSeconds: currentExercise.durationSeconds ?? 30,
      effort: lastLogForCurrent?.effort ?? "medium",
      effortV2: "IDEAL",
      notes: "",
      safetyFlag: false,
    });
  }, [
    currentExercise,
    currentProgress.completedSets,
    exerciseIndex,
    isV2,
    lastLogForCurrent,
    phase,
    v2Targets.durationMax,
    v2Targets.repsMax,
    v2Targets.weightKg,
  ]);

  useEffect(() => {
    if (exercises.length === 0) return;
    saveWorkoutProgress(sessionKey, exerciseIndex, progress as StoredExerciseProgress[], setLogs, {
      sessionId: sessionIdRef.current,
      rest: phase === "rest" ? restClock : null,
      hydrationLastShownAt,
      startedAt: sessionStartedAt,
    });
  }, [
    exerciseIndex,
    exercises.length,
    hydrationLastShownAt,
    phase,
    progress,
    restClock,
    sessionKey,
    sessionStartedAt,
    setLogs,
  ]);

  useEffect(() => {
    if (!isV2 || exercises.length === 0) return;
    let cancelled = false;
    void fetchExercisesV2ByExternalIds(exercises.map((item) => item.external_id)).then((rows) => {
      if (cancelled) return;
      const map: Record<string, ExerciseV2Metadata> = {};
      rows.forEach((row) => {
        map[row.external_id] = row;
      });
      setV2ById(map);
    });
    return () => {
      cancelled = true;
    };
  }, [exercises, isV2]);

  useEffect(() => {
    let cancelled = false;
    void getActiveWorkoutSession().then((active) => {
      if (cancelled || !active) return;
      if (active.sessionKey === sessionKey) {
        sessionIdRef.current = active.id;
        setDbSession(active);
        setSessionStartedAt((value) => value ?? active.startedAt);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [sessionKey]);

  useEffect(() => {
    if (!isV2 || exercises.length === 0) return;
    const date = new Date().toISOString().slice(0, 10);
    let cancelled = false;
    void listOwnSetLogsForDate(date).then((rows) => {
      if (cancelled || !rows.length) return;
      const relevant = rows.filter((row) => exercises.some((item) => rowBelongsToSlot(row, item)));
      if (!relevant.length) return;
      setSetLogs((prev) => {
        const pendingIds = new Set(
          prev
            .filter((item) => item.syncStatus === "PENDING_SYNC")
            .map((item) => `${item.exerciseExternalId}:${item.setNumber}`),
        );
        const fromDb: StoredSetLog[] = relevant.map((row) => ({
          exerciseExternalId: row.exercise_external_id,
          exerciseId:
            row.exercise_id ??
            exercises.find((item) => item.external_id === row.exercise_external_id)?.id ??
            "",
          setNumber: row.set_number,
          weightKg: row.actual_load ?? row.weight_kg,
          reps: row.actual_reps ?? row.reps,
          durationSeconds: row.actual_duration_seconds,
          effort: row.effort as EffortLevel | null,
          effortV2: (row.effort_v2 as TrainingV2Effort | null) ?? null,
          notes: row.notes ?? "",
          skipped: Boolean(row.skipped),
          setCompleted: row.set_completed ?? !row.skipped,
          setType: (row.set_type as StoredSetLog["setType"]) ?? "WORKING",
          prescribedLoad: row.prescribed_load,
          prescribedRepsMin: row.prescribed_reps_min,
          prescribedRepsMax: row.prescribed_reps_max,
          prescribedRestSeconds: row.prescribed_rest_seconds,
          actualRestSeconds: row.actual_rest_seconds,
          startedAt: row.started_at,
          completedAt: row.completed_at,
          syncStatus: "SAVED",
          loggedAt: row.updated_at ?? row.completed_at ?? new Date().toISOString(),
        }));
        const keptPending = prev.filter((item) =>
          pendingIds.has(`${item.exerciseExternalId}:${item.setNumber}`),
        );
        const withoutPending = fromDb.filter(
          (item) => !pendingIds.has(`${item.exerciseExternalId}:${item.setNumber}`),
        );
        return [...withoutPending, ...keptPending];
      });
      // Resume (2026-12-07): «استكمل التمرين» used to open the first exercise even when it was
      // already done on the server; move to the first exercise that still has sets to do.
      // Counted per slot (2026-12-09): the same exercise twice in a session (treadmill warm-up
      // and cool-down) used to colour the last exercise of the progress bar before it started.
      const slotRows = (exercise: WorkoutSessionExercise) =>
        relevant.filter((row) => rowBelongsToSlot(row, exercise));
      const loggedCount = (exercise: WorkoutSessionExercise) => slotRows(exercise).length;
      if (!setInProgressRef.current) {
        setExerciseIndex((current) => {
          const currentExercise = exercises[current];
          if (!currentExercise || loggedCount(currentExercise) < currentExercise.sets) {
            return current;
          }
          const next = exercises.findIndex((exercise) => loggedCount(exercise) < exercise.sets);
          return next >= 0 ? next : current;
        });
      }
      setProgress((prev) =>
        exercises.map((exercise, index) => {
          const own = slotRows(exercise);
          const skipped = Boolean(prev[index]?.skipped) || own.some((row) => row.skipped);
          const completedSets = Math.max(
            prev[index]?.completedSets ?? 0,
            Math.min(own.filter((row) => !row.skipped).length, exercise.sets),
          );
          return {
            completedSets,
            status:
              skipped || completedSets >= exercise.sets
                ? "done"
                : completedSets > 0 || index === 0
                  ? "active"
                  : "pending",
            ...(skipped ? { skipped: true } : {}),
          };
        }),
      );
    });
    return () => {
      cancelled = true;
    };
  }, [exercises, isV2, sessionKey]);

  useEffect(() => {
    const onOnline = () => {
      void flushPendingWorkoutSetLogs().then((count) => {
        if (count > 0) setSyncStatus("SAVED");
      });
    };
    const onVisible = () => {
      if (document.visibilityState === "visible" && navigator.onLine) onOnline();
    };
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisible);
    // Sets queued in an earlier visit (offline, closed app) are sent as soon as we are back.
    if (typeof navigator === "undefined" || navigator.onLine) onOnline();
    return () => {
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  const persistSession = useCallback(async () => {
    if (!isV2 || ensuringRef.current) return sessionIdRef.current;
    ensuringRef.current = true;
    try {
      const record = await ensureWorkoutSession({
        sessionKey,
        assignmentId: options.assignmentId ?? currentExercise?.assignmentId ?? null,
        assignmentDayId: currentExercise?.assignmentDayId ?? null,
        prescribedExerciseCount: exercises.length,
        prescribedWorkingSets: exercises.reduce((sum, item) => sum + item.sets, 0),
      });
      if (record) {
        sessionIdRef.current = record.id;
        setDbSession(record);
        setSessionStartedAt((value) => value ?? record.startedAt ?? new Date().toISOString());
        if (!startedTrackedRef.current) {
          startedTrackedRef.current = true;
          trackTrainingEvent(
            record.status === "IN_PROGRESS" ? "workout_resumed" : "workout_started",
            {
              runtime: "v2",
            },
          );
        }
        const level = await ensureTrainingLevel();
        if (level) setTrainingLevel(level.trainingLevel);
      }
      return record?.id ?? sessionIdRef.current;
    } finally {
      ensuringRef.current = false;
    }
  }, [currentExercise?.assignmentId, exercises, isV2, options.assignmentId, sessionKey]);

  const sessionProgressPct = useMemo(() => {
    const totalSets = exercises.reduce((sum, exercise) => sum + exercise.sets, 0);
    if (totalSets === 0) return 0;
    const doneSets = progress.reduce((sum, item) => sum + item.completedSets, 0);
    return Math.min(Math.round((doneSets / totalSets) * 100), 100);
  }, [exercises, progress]);

  const completedWorkingSets = useMemo(() => {
    // Warm-up exercises never count as working sets, whatever set_type an older/stale log carries.
    const warmUpIds = new Set(
      exercises
        .filter((exercise) => isWarmUpActivityRole(exercise.activityRole))
        .map((exercise) => exercise.id),
    );
    return setLogs.filter(
      (log) => !log.skipped && log.setType !== "WARMUP" && !warmUpIds.has(log.exerciseId),
    ).length;
  }, [setLogs, exercises]);

  const sessionSets = useMemo(() => exercises.map((item) => item.sets), [exercises]);
  /** Next exercise still to do (skips done / skipped ones, wraps to one jumped over). */
  const nextOpen = useMemo(() => {
    const projected = progress.map((item, index) =>
      index === exerciseIndex ? { ...item, status: "done" as const } : item,
    );
    return nextOpenIndex(projected, sessionSets, exerciseIndex);
  }, [exerciseIndex, progress, sessionSets]);
  const nextExercise = nextOpen >= 0 ? (exercises[nextOpen] ?? null) : null;

  const restUpcoming = useMemo(() => {
    if (!currentExercise) return null;
    const exerciseDone = currentProgress.completedSets >= currentExercise.sets;
    if (exerciseDone) {
      if (!nextExercise) return null;
      return { kind: "exercise" as const, exercise: nextExercise };
    }
    const nextSetNumber = currentProgress.completedSets + 1;
    if (isV2) {
      return {
        kind: "set" as const,
        exercise: currentExercise,
        setNumber: nextSetNumber,
        totalSets: currentExercise.sets,
        from: {
          weightKg: lastLogForCurrent?.weightKg ?? v2Targets.weightKg,
          repsMin: v2Targets.repsMin,
          repsMax: v2Targets.repsMax,
        },
        to: {
          weightKg: v2Targets.weightKg,
          repsMin: v2Targets.repsMin,
          repsMax: v2Targets.repsMax,
        },
      };
    }
    const fromProgression = getSetProgression({
      setNumber: Math.max(1, nextSetNumber - 1),
      baseWeightKg: currentExercise.suggestedWeightKg,
    });
    const to = getSetProgression({
      setNumber: nextSetNumber,
      baseWeightKg: currentExercise.suggestedWeightKg,
      lastWeightKg: lastLogForCurrent?.weightKg ?? null,
    });
    return {
      kind: "set" as const,
      exercise: currentExercise,
      setNumber: nextSetNumber,
      totalSets: currentExercise.sets,
      from: {
        ...fromProgression,
        weightKg: lastLogForCurrent?.weightKg ?? fromProgression.weightKg,
      },
      to,
    };
  }, [
    currentExercise,
    currentProgress.completedSets,
    isV2,
    lastLogForCurrent,
    nextExercise,
    v2Targets,
  ]);

  const beginSet = useCallback(() => {
    primeWorkoutAudio();
    setVideoAutoPlay(true);
    setVideoOpen(true);
    setSetInProgress(true);
    setStartedAtRef.current = new Date().toISOString();
    void persistSession();
    if (isV2 && currentExercise) {
      void listExerciseSetHistory(currentExercise.external_id, 12).then((rows) => {
        setHistoryById((prev) => ({ ...prev, [currentExercise.external_id]: rows }));
      });
      void ensureExerciseExperience(currentExercise.external_id).then((row) => {
        if (row) setExperienceById((prev) => ({ ...prev, [row.externalId]: row.state }));
      });
    }
  }, [currentExercise, isV2, persistSession]);

  const restSecondsForCurrent = isV2 ? v2Targets.restSeconds : (currentExercise?.restSeconds ?? 0);
  const isFinalSetOfSession =
    Boolean(currentExercise) &&
    nextOpen < 0 &&
    currentProgress.completedSets + 1 >= (currentExercise?.sets ?? 0);

  const openSetSheet = useCallback(() => {
    setVideoAutoPlay(false);
    // Training V2: the rest timer starts now, while the client fills the report.
    setReportRestClock(
      !isFinalSetOfSession && restSecondsForCurrent > 0
        ? createWallClockRest(restSecondsForCurrent)
        : null,
    );
    setPhase("set-sheet");
  }, [isFinalSetOfSession, restSecondsForCurrent]);

  const closeSetSheet = useCallback(() => {
    setPhase("exercise");
    setEditingSet(false);
    setReportRestClock(null);
    setVideoAutoPlay(true);
  }, []);

  const startRest = useCallback((seconds: number) => {
    const clock = createWallClockRest(seconds);
    setRestClock(clock);
    setRestTotalSeconds(seconds);
    setRestSecondsLeft(seconds);
    setPhase("rest");
    setSetInProgress(false);
    setVideoAutoPlay(false);
  }, []);

  const advanceAfterSet = useCallback(() => {
    const exercise = exercises[exerciseIndex];
    if (!exercise) return;
    const nextCompletedSets = currentProgress.completedSets + 1;
    const isExerciseDone = nextCompletedSets >= exercise.sets;
    setProgress((prev) =>
      prev.map((item, index) => {
        if (index === exerciseIndex) {
          return { completedSets: nextCompletedSets, status: isExerciseDone ? "done" : "active" };
        }
        if (isExerciseDone && index === nextOpen) return { ...item, status: "active" };
        return item;
      }),
    );
    if (!isExerciseDone || nextOpen >= 0) {
      const clock = reportRestClock;
      setReportRestClock(null);
      if (clock && remainingRestSeconds(clock) > 0) {
        setRestClock(clock);
        setRestTotalSeconds(clock.prescribed_rest_seconds);
        setRestSecondsLeft(remainingRestSeconds(clock));
        setPhase("rest");
        setSetInProgress(false);
        setVideoAutoPlay(false);
        return;
      }
      const restSeconds = isV2 ? v2Targets.restSeconds : exercise.restSeconds;
      if (!clock && restSeconds > 0) {
        startRest(restSeconds);
        return;
      }
      // No rest (warm-ups) or the rest ran out while the report was open: straight to 3-2-1.
      setRestClock(null);
      setSetInProgress(false);
      setVideoAutoPlay(false);
      setPhase("go");
      return;
    }
    setReportRestClock(null);
    setPhase("complete");
    setSetInProgress(false);
    setVideoOpen(false);
    setVideoAutoPlay(false);
    const anySkipped = progress.some((item) => item.skipped);
    void persistSession().then((id) => {
      if (id) void updateWorkoutSessionStatus(id, anySkipped ? "PARTIALLY_COMPLETED" : "COMPLETED");
      const runtime = isV2 ? "v2" : "legacy_free";
      if (anySkipped) trackTrainingEvent("workout_partial", { runtime });
      else trackTrainingEvent("workout_completed", { runtime });
      void runClientLoopAfterSession(isV2);
    });
    void supabase.auth.getUser().then(({ data }) => {
      markWorkoutCompleted(data.user?.id ?? "guest");
    });
  }, [
    currentProgress.completedSets,
    exerciseIndex,
    exercises,
    isV2,
    nextOpen,
    persistSession,
    progress,
    reportRestClock,
    startRest,
    v2Targets.restSeconds,
  ]);

  const saveSet = useCallback(
    (skipped = false) => {
      const exercise = exercises[exerciseIndex];
      if (!exercise || savingRef.current) return;
      savingRef.current = true;
      const effortRequired = isV2 && !skipped;
      const actualLoad = loadForPersistence({
        isBodyweight,
        actualLoad:
          isTimed || isBodyweight
            ? setDraft.weightKg > 0
              ? setDraft.weightKg
              : null
            : setDraft.weightKg,
      });
      const check = isV2
        ? validateSetWrite({
            actualLoad,
            actualReps: isTimed ? null : setDraft.reps,
            actualDurationSeconds: isTimed ? setDraft.durationSeconds : null,
            effortV2: setDraft.effortV2,
            skipped,
            setType: isWarmUpActivityRole(exercise.activityRole) ? "WARMUP" : "WORKING",
            // What the client really logs (program label wins over the catalog mode).
            prescriptionMode: isTimed ? "DURATION" : "REPS",
            isBodyweight,
            requireEffort: effortRequired,
          })
        : { ok: true as const };
      if (!check.ok) {
        savingRef.current = false;
        setSaveError("أكمل بيانات المجموعة قبل الحفظ");
        return;
      }
      setSaveError(null);
      const completedAt = new Date().toISOString();
      const logEntry: StoredSetLog = {
        exerciseExternalId: exercise.external_id,
        exerciseId: exercise.id,
        setNumber: currentSetNumber,
        weightKg: skipped ? null : actualLoad,
        reps: skipped || isTimed ? null : setDraft.reps,
        durationSeconds: skipped || !isTimed ? null : setDraft.durationSeconds,
        effort: isV2 ? effortV2ToLegacy(setDraft.effortV2) : setDraft.effort,
        effortV2: skipped || !isV2 ? null : setDraft.effortV2,
        notes: setDraft.notes.trim(),
        skipped,
        setCompleted: !skipped,
        setType: isWarmUpActivityRole(exercise.activityRole) ? "WARMUP" : "WORKING",
        prescribedLoad: prescription?.prescribed_load ?? null,
        prescribedRepsMin: v2Targets.repsMin,
        prescribedRepsMax: v2Targets.repsMax,
        prescribedDurationSeconds: v2Targets.durationMin,
        prescribedRestSeconds: v2Targets.restSeconds,
        startedAt: setStartedAtRef.current,
        completedAt: skipped ? null : completedAt,
        syncStatus: "PENDING_SYNC",
        loggedAt: completedAt,
      };
      setSetLogs((prev) => {
        const withoutCurrent = prev.filter(
          (item) =>
            !(
              item.exerciseExternalId === logEntry.exerciseExternalId &&
              item.setNumber === logEntry.setNumber
            ),
        );
        return [...withoutCurrent, logEntry];
      });
      if (isV2 && !skipped && prescription?.status === "CALIBRATION_REQUIRED" && currentMeta) {
        const action = getCalibrationAdjustment({
          exercise: currentMeta!,
          trainingLevel,
          targetMin: isTimed ? (v2Targets.durationMin ?? 0) : v2Targets.repsMin,
          targetMax: isTimed ? (v2Targets.durationMax ?? 0) : v2Targets.repsMax,
          actualValue: isTimed ? setDraft.durationSeconds : setDraft.reps,
          actualLoad,
          effort: setDraft.effortV2,
          safetyReview: setDraft.safetyFlag,
          equipmentIncrementKg: isBodyweight ? null : DEFAULT_LOADED_INCREMENT_KG,
          prescriptionMode: isTimed ? "DURATION" : "REPS",
        });
        setCalibrationAction(action.action);
      } else if (isV2) {
        setCalibrationAction(setDraft.safetyFlag ? "SAFETY_REVIEW" : "KEEP");
      }
      if (setDraft.safetyFlag) {
        void insertSafetySignal({
          signal: "pain",
          exerciseExternalId: exercise.external_id,
          workoutSessionId: sessionIdRef.current,
        });
      }
      void (async () => {
        const sessionId = (await persistSession()) ?? sessionIdRef.current;
        const result = await upsertWorkoutSetLog({
          exerciseId: exercise.id,
          exerciseExternalId: exercise.external_id,
          setNumber: currentSetNumber,
          weightKg: logEntry.weightKg,
          reps: logEntry.reps,
          effort: logEntry.effort,
          notes: logEntry.notes,
          skipped,
          assignmentId: exercise.assignmentId ?? null,
          assignmentExerciseId: exercise.assignmentExerciseId ?? null,
          workoutSessionId: sessionId,
          setType: logEntry.setType ?? "WORKING",
          prescribedLoad: logEntry.prescribedLoad ?? null,
          actualLoad: logEntry.weightKg,
          prescribedRepsMin: logEntry.prescribedRepsMin ?? null,
          prescribedRepsMax: logEntry.prescribedRepsMax ?? null,
          actualReps: logEntry.reps,
          prescribedDurationSeconds: logEntry.prescribedDurationSeconds ?? null,
          actualDurationSeconds: logEntry.durationSeconds ?? null,
          prescribedRestSeconds: logEntry.prescribedRestSeconds ?? null,
          effortV2: logEntry.effortV2 ?? null,
          setCompleted: !skipped,
          startedAt: logEntry.startedAt ?? null,
          completedAt: logEntry.completedAt ?? null,
        });
        setSyncStatus(result.status);
        if (result.status === "PENDING_SYNC")
          trackTrainingEvent("set_sync_failed", { runtime: "v2" });
        setSetLogs((prev) =>
          prev.map((item) =>
            item.exerciseExternalId === logEntry.exerciseExternalId &&
            item.setNumber === logEntry.setNumber
              ? { ...item, syncStatus: result.status }
              : item,
          ),
        );
      })();
      if (!editingSet) advanceAfterSet();
      else {
        setPhase("exercise");
        setEditingSet(false);
      }
      window.setTimeout(() => {
        savingRef.current = false;
      }, 400);
    },
    [
      advanceAfterSet,
      currentMeta,
      currentSetNumber,
      editingSet,
      exerciseIndex,
      exercises,
      isBodyweight,
      isTimed,
      isV2,
      persistSession,
      prescription,
      setDraft,
      trainingLevel,
      v2Targets,
    ],
  );

  const applyActualRestToLastSet = useCallback(
    (actualSeconds: number, restCompletedAt: string) => {
      const last = [...setLogs].reverse().find((item) => !item.skipped);
      if (!last) return;
      setSetLogs((prev) =>
        prev.map((item) =>
          item.exerciseExternalId === last.exerciseExternalId && item.setNumber === last.setNumber
            ? { ...item, actualRestSeconds: actualSeconds }
            : item,
        ),
      );
      const exercise = exercises.find((item) => item.external_id === last.exerciseExternalId);
      if (!exercise) return;
      void upsertWorkoutSetLog({
        exerciseId: exercise.id,
        exerciseExternalId: last.exerciseExternalId,
        setNumber: last.setNumber,
        weightKg: last.weightKg,
        reps: last.reps,
        effort: last.effort,
        notes: last.notes,
        skipped: last.skipped,
        assignmentId: exercise.assignmentId ?? null,
        assignmentExerciseId: exercise.assignmentExerciseId ?? null,
        workoutSessionId: sessionIdRef.current,
        actualRestSeconds: actualSeconds,
        restStartedAt: restClock?.rest_started_at ?? null,
        restCompletedAt,
        prescribedRestSeconds:
          last.prescribedRestSeconds ?? restClock?.prescribed_rest_seconds ?? null,
        actualLoad: last.weightKg,
        actualReps: last.reps,
        effortV2: last.effortV2 ?? null,
        setCompleted: last.setCompleted ?? !last.skipped,
      });
    },
    [exercises, restClock, setLogs],
  );

  /** «ابدأ مبكراً»: log the real rest, then the short 3-2-1 countdown. */
  const finishRest = useCallback(() => {
    const now = Date.now();
    if (restClock) {
      applyActualRestToLastSet(restElapsedSeconds(restClock, now), new Date(now).toISOString());
    }
    setRestClock(null);
    setPhase("go");
  }, [applyActualRestToLastSet, restClock]);

  /** After «انطلق»: move to the next set or the next exercise. */
  const startAfterGo = useCallback(() => {
    const exercise = exercises[exerciseIndex];
    const completed = progress[exerciseIndex]?.completedSets ?? 0;
    const isExerciseDone = Boolean(exercise && (completed >= exercise.sets || progress[exerciseIndex]?.skipped));
    if (isExerciseDone && nextOpen >= 0) {
      const nextIndex = nextOpen;
      setExerciseIndex(nextIndex);
      setCurrentSetNumber(Math.max(1, (progress[nextIndex]?.completedSets ?? 0) + 1));
      setHeroKey((value) => value + 1);
      setCalibrationAction(null);
    }
    setPhase("exercise");
    setSetInProgress(true);
    setVideoOpen(true);
    setVideoAutoPlay(true);
    setStartedAtRef.current = new Date().toISOString();
  }, [exerciseIndex, exercises, nextOpen, progress]);

  const skipRest = useCallback(() => finishRest(), [finishRest]);

  /**
   * Rest ran out (phase 06): the 3-2-1-Go was already spoken during the last seconds of
   * the rest, so the next set opens directly without a second countdown.
   */
  const restEndedNaturally = useCallback(() => {
    const now = Date.now();
    if (restClock) {
      applyActualRestToLastSet(restElapsedSeconds(restClock, now), new Date(now).toISOString());
    }
    setRestClock(null);
    startAfterGo();
  }, [applyActualRestToLastSet, restClock, startAfterGo]);

  const addRestTime = useCallback(() => {
    setRestClock((clock) => (clock ? extendWallClockRest(clock, 30) : clock));
    setRestTotalSeconds((value) => value + 30);
  }, []);

  const dismissHydration = useCallback(() => {
    setHydrationVisible(false);
    setHydrationLastShownAt(new Date().toISOString());
  }, []);

  const finishWorkoutEarly = useCallback(() => {
    const remaining = progress.some(
      (item, index) => item.completedSets < (exercises[index]?.sets ?? 0),
    );
    setPhase("complete");
    setRestClock(null);
    setSetInProgress(false);
    setVideoOpen(false);
    setVideoAutoPlay(false);
    void persistSession().then((id) => {
      if (id) void updateWorkoutSessionStatus(id, remaining ? "PARTIALLY_COMPLETED" : "COMPLETED");
      trackTrainingEvent(remaining ? "workout_partial" : "workout_completed", {
        runtime: isV2 ? "v2" : "legacy_free",
      });
      void runClientLoopAfterSession(isV2);
    });
  }, [exercises, isV2, persistSession, progress]);

  const editLastSet = useCallback(() => {
    if (!lastLogForCurrent) return;
    setCurrentSetNumber(lastLogForCurrent.setNumber);
    setSetDraft({
      weightKg: lastLogForCurrent.weightKg ?? 0,
      reps: lastLogForCurrent.reps ?? v2Targets.repsMax,
      durationSeconds: lastLogForCurrent.durationSeconds ?? v2Targets.durationMax ?? 30,
      effort: lastLogForCurrent.effort ?? "medium",
      effortV2: lastLogForCurrent.effortV2 ?? "IDEAL",
      notes: lastLogForCurrent.notes,
      safetyFlag: false,
    });
    setEditingSet(true);
    setVideoAutoPlay(false);
    setPhase("set-sheet");
  }, [lastLogForCurrent, v2Targets.durationMax, v2Targets.repsMax]);

  /**
   * «تخطي هذا التمرين» (2026-12-09): the sets already done stay; the rest are logged as
   * skipped (never completed) and the client goes straight to the next exercise.
   */
  const skipExercise = useCallback((reasonNote = "", painReported = false) => {
    const exercise = exercises[exerciseIndex];
    if (!exercise || phase === "complete") return;
    const done = progress[exerciseIndex]?.completedSets ?? 0;
    const skippedAt = new Date().toISOString();
    const skippedLogs: StoredSetLog[] = [];
    for (let setNumber = done + 1; setNumber <= exercise.sets; setNumber += 1) {
      skippedLogs.push({
        exerciseExternalId: exercise.external_id,
        exerciseId: exercise.id,
        setNumber,
        weightKg: null,
        reps: null,
        durationSeconds: null,
        effort: null,
        effortV2: null,
        notes: reasonNote,
        skipped: true,
        setCompleted: false,
        setType: isWarmUpActivityRole(exercise.activityRole) ? "WARMUP" : "WORKING",
        syncStatus: isV2 ? "PENDING_SYNC" : "SAVED",
        loggedAt: skippedAt,
      });
    }
    setSetLogs((prev) => [
      ...prev.filter(
        (item) =>
          !(item.exerciseExternalId === exercise.external_id && item.setNumber > done && !item.setCompleted),
      ),
      ...skippedLogs,
    ]);
    if (isV2 && skippedLogs.length) {
      void (async () => {
        const sessionId = (await persistSession()) ?? sessionIdRef.current;
        for (const log of skippedLogs) {
          await upsertWorkoutSetLog({
            exerciseId: exercise.id,
            exerciseExternalId: exercise.external_id,
            setNumber: log.setNumber,
            weightKg: null,
            reps: null,
            effort: null,
            notes: reasonNote,
            skipped: true,
            assignmentId: exercise.assignmentId ?? null,
            assignmentExerciseId: exercise.assignmentExerciseId ?? null,
            workoutSessionId: sessionId,
            setType: log.setType ?? "WORKING",
            setCompleted: false,
          });
        }
      })();
    }
    if (painReported && isV2) {
      void insertSafetySignal({
        signal: "pain",
        exerciseExternalId: exercise.external_id,
        workoutSessionId: sessionIdRef.current,
        reason: reasonNote || null,
      });
    }
    trackTrainingEvent("exercise_skipped", { runtime: isV2 ? "v2" : "legacy_free" });
    const nextProgress = progress.map((item, index) =>
      index === exerciseIndex ? { ...item, status: "done" as const, skipped: true } : item,
    );
    const next = nextOpenIndex(nextProgress, sessionSets, exerciseIndex);
    setProgress(
      next >= 0
        ? nextProgress.map((item, index) =>
            index === next && item.status === "pending" ? { ...item, status: "active" as const } : item,
          )
        : nextProgress,
    );
    setReportRestClock(null);
    setRestClock(null);
    setCalibrationAction(null);
    if (next < 0) {
      setPhase("complete");
      setSetInProgress(false);
      setVideoOpen(false);
      setVideoAutoPlay(false);
      void persistSession().then((id) => {
        if (id) void updateWorkoutSessionStatus(id, "PARTIALLY_COMPLETED");
        void runClientLoopAfterSession(isV2);
      });
      return;
    }
    setExerciseIndex(next);
    setCurrentSetNumber(Math.max(1, (nextProgress[next]?.completedSets ?? 0) + 1));
    setHeroKey((value) => value + 1);
    setSetInProgress(false);
    setVideoAutoPlay(false);
    setPhase("go");
  }, [exerciseIndex, exercises, isV2, persistSession, phase, progress, sessionSets]);

  /**
   * «استبدال التمرين» (2026-12-09): today's slot gets another exercise with the same sets,
   * reps and rest. Only this session changes — the program and its template stay as they are.
   */
  const swapExercise = useCallback(
    (replacement: WorkoutSessionExercise) => {
      const slot = baseExercises[exerciseIndex];
      if (!slot) return;
      const next: WorkoutSessionExercise = {
        ...replacement,
        sets: slot.sets,
        reps: slot.reps,
        durationSeconds: slot.durationSeconds ?? replacement.durationSeconds,
        restSeconds: slot.restSeconds,
        restLabel: slot.restLabel,
        // A new exercise starts without a remembered load: the client sets it in the report.
        suggestedWeightKg: 0,
        preferredMediaVariant: slot.preferredMediaVariant,
        assignmentId: slot.assignmentId,
        assignmentExerciseId: slot.assignmentExerciseId,
        assignmentDayId: slot.assignmentDayId,
        activityRole: slot.activityRole,
        activityRoleLabel: slot.activityRoleLabel,
      };
      setSwaps((prev) => {
        const updated = { ...prev };
        if (next.external_id === slot.external_id) delete updated[exerciseIndex];
        else updated[exerciseIndex] = next;
        try {
          window.localStorage.setItem(swapsStorageKey(sessionKey), JSON.stringify(updated));
        } catch {
          /* storage full: the swap still applies for this visit */
        }
        return updated;
      });
      trackTrainingEvent("exercise_swapped", { runtime: isV2 ? "v2" : "legacy_free" });
      setHeroKey((value) => value + 1);
      setCalibrationAction(null);
      setStartedAtRef.current = new Date().toISOString();
      if (isV2) {
        void listExerciseSetHistory(next.external_id, 12).then((rows) => {
          setHistoryById((prev) => ({ ...prev, [next.external_id]: rows }));
        });
        void ensureExerciseExperience(next.external_id).then((row) => {
          if (row) setExperienceById((prev) => ({ ...prev, [row.externalId]: row.state }));
        });
      }
    },
    [baseExercises, exerciseIndex, isV2, sessionKey],
  );

  /** In-session hydration notice shown now (the next one waits at least 10 minutes). */
  const markHydrationNotice = useCallback(() => {
    setHydrationLastShownAt(new Date().toISOString());
  }, []);

  const primaryActionLabel = useMemo(() => {
    const exercise = exercises[exerciseIndex];
    if (!exercise) return "ابدأ الجولة";
    if (!setInProgress) return "ابدأ الجولة";
    const isLastSetOfExercise = currentSetNumber >= exercise.sets;
    // The button ends the set in progress and opens its log — say exactly that.
    return isLastSetOfExercise ? "أنهيت آخر جولة" : `أنهيت الجولة ${currentSetNumber}`;
  }, [currentSetNumber, exerciseIndex, exercises, setInProgress]);

  const handlePrimaryAction = useCallback(() => {
    if (!setInProgress) {
      beginSet();
      return;
    }
    openSetSheet();
  }, [beginSet, openSetSheet, setInProgress]);

  const openVideo = useCallback(() => {
    setVideoAutoPlay(true);
    setVideoOpen(true);
  }, []);

  const closeVideo = useCallback(() => {
    setVideoOpen(false);
    setVideoAutoPlay(false);
  }, []);

  const jumpToExercise = useCallback(
    (index: number) => {
      if (index < 0 || index >= exercises.length) return;
      setExerciseIndex(index);
      setHeroKey((value) => value + 1);
      setSetInProgress(false);
      setVideoOpen(false);
      setVideoAutoPlay(false);
      setRestClock(null);
      setPhase("exercise");
      setCalibrationAction(null);
    },
    [exercises.length],
  );

  const resetSession = useCallback(() => {
    clearWorkoutSession();
    sessionIdRef.current = null;
    setExerciseIndex(0);
    setProgress(
      exercises.map((_, index) => ({
        completedSets: 0,
        status: index === 0 ? "active" : "pending",
      })),
    );
    setSetLogs([]);
    setPhase("exercise");
    setSetInProgress(false);
    setCurrentSetNumber(1);
    setVideoOpen(false);
    setVideoAutoPlay(false);
    setHeroKey((value) => value + 1);
    setRestClock(null);
    setReportRestClock(null);
    setCalibrationAction(null);
  }, [exercises]);

  const sessionElapsedMin = useMemo(() => {
    if (!sessionStartedAt) return meta.durationMin;
    const end = phase === "complete" ? Date.now() : Date.now();
    return Math.max(1, Math.round((end - Date.parse(sessionStartedAt)) / 60000));
  }, [meta.durationMin, phase, sessionStartedAt]);

  return {
    meta: { ...meta, durationMin: isV2 ? sessionElapsedMin : meta.durationMin },
    exercises,
    exerciseIndex,
    currentExercise,
    currentProgress,
    progress,
    setLogs,
    phase,
    setInProgress,
    currentSetNumber,
    restSecondsLeft,
    restTotalSeconds,
    restClock,
    setRestSecondsLeft,
    videoOpen,
    videoAutoPlay,
    setVideoOpen,
    openVideo,
    closeVideo,
    heroKey,
    sessionProgressPct,
    nextExercise,
    restUpcoming,
    currentSetTargets,
    setDraft,
    setSetDraft,
    effortLabels: isV2 ? V2_EFFORT_LABELS_AR : EFFORT_LABELS,
    beginSet,
    openSetSheet,
    closeSetSheet,
    saveSet,
    skipRest,
    addRestTime,
    finishRest,
    startAfterGo,
    restEndedNaturally,
    reportRestClock,
    sessionStartedAt,
    historyById,
    timedTargetSeconds: timedTargetSeconds({
      reps: currentExercise?.reps ?? null,
      durationSeconds: currentExercise?.durationSeconds ?? null,
      prescribedMax: v2Targets.durationMax,
    }),
    primaryActionLabel,
    handlePrimaryAction,
    jumpToExercise,
    resetSession,
    runtimeMode,
    prescription,
    calibrationAction,
    isTimed,
    isBodyweight,
    exerciseKind,
    hydrationVisible,
    dismissHydration,
    hydrationLastShownAt,
    markHydrationNotice,
    skipExercise,
    swapExercise,
    swappedSlots: swaps,
    syncStatus,
    saveError,
    finishWorkoutEarly,
    editLastSet,
    completedWorkingSets,
    sessionPartial: progress.some(
      (item, index) => item.completedSets < (exercises[index]?.sets ?? 0),
    ),
    v2Targets,
    workoutSessionId: dbSession?.id ?? sessionIdRef.current,
  };
}

export type WorkoutPlayerState = ReturnType<typeof useWorkoutPlayer>;
