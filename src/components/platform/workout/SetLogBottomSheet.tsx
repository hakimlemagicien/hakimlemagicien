import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Minus, Plus } from "lucide-react";
import type { ReactNode } from "react";
import type { WorkoutPlayerState } from "@/hooks/useWorkoutPlayer";
import { ExerciseThumbnail } from "@/components/platform/exercises/ExerciseThumbnail";
import {
  formatExerciseVolume,
  formatRestTime,
  formatSetsCountAr,
  localizeVolumeUnits,
} from "@/lib/platform/workout-session";
import { cn } from "@/lib/utils";
import { WorkoutCoachTipBubble } from "./WorkoutCoachTipBubble";
import { useWorkoutCoachMessage } from "@/hooks/useWorkoutCoachMessage";
import {
  remainingRestSeconds,
  pendingRestCues,
  type RestCueId,
} from "@/lib/platform/workout-runtime/wall-clock-rest";
import { playWorkoutCue, primeWorkoutAudio } from "@/lib/platform/workout-runtime/audio";
import { V2_EFFORTS } from "@/lib/platform/workout-runtime/effort";
import { setWorkoutMode, useWorkoutMode } from "@/lib/platform/workout-runtime/workout-mode";
import { formatClock, formatDurationAr } from "@/lib/platform/workout-runtime/timed-exercise";
import { reportCoachMessage } from "@/lib/platform/workout-runtime/set-report-coach";
import { CountdownRing } from "./CountdownRing";
import {
  countdownHaptic,
  speakCountdown,
  wordForSecond,
} from "@/lib/platform/workout-runtime/workout-voice";
import { ordinalRoundAr, suggestNextSet } from "@/lib/platform/workout-runtime/next-set-suggestion";
import { WaterCupHold } from "./WaterCupHold";
import { useCoachPerformanceLibrary } from "@/hooks/useCoachPerformanceLibrary";
import {
  evaluateSetPerformance,
  fillPerformanceMessage,
  pickPerformanceMessage,
  readPerformanceHistory,
  rememberPerformanceMessage,
} from "@/lib/platform/workout-runtime/performance-feedback";
import type { TrainingV2Effort } from "@/lib/platform/training-v2-contracts";

type SessionIdentity = { name: string | null; gender: "male" | "female" | null };

type SetLogBottomSheetProps = {
  player: WorkoutPlayerState;
  identity: SessionIdentity;
};

function StepperButton({
  label,
  onClick,
  children,
  small = false,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
  /** Compact report (owner pick 2026-12-07, model 4): two fields side by side. */
  small?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className={cn(
        "grid shrink-0 place-items-center rounded-xl border border-border/50 bg-background/50 text-foreground shadow-sm transition-transform duration-[120ms] active:scale-95",
        small ? "h-9 w-9" : "h-11 w-11",
      )}
    >
      {children}
    </button>
  );
}

const WEIGHT_STEP_KG = 2;

function snapEvenWeightKg(value: number) {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.max(0, Math.round(value / WEIGHT_STEP_KG) * WEIGHT_STEP_KG);
}

/** Actual time done (from the timer), editable with ± or typed — less or more than asked. */
function DurationField({
  seconds,
  targetLabel,
  onChange,
}: {
  seconds: number;
  targetLabel: string;
  onChange: (value: number) => void;
}) {
  const step = seconds >= 120 ? 15 : 5;
  const [text, setText] = useState(String(seconds));
  useEffect(() => setText(String(seconds)), [seconds]);
  const commit = () => {
    const parsed = Math.round(Number(text.replace(",", ".")));
    if (!Number.isFinite(parsed) || parsed < 0) {
      setText(String(seconds));
      return;
    }
    onChange(parsed);
  };
  return (
    <div className="rounded-2xl border border-border/50 bg-background/35 p-3">
      <p className="text-center text-xs font-bold text-muted-foreground">المدة الفعلية (ثانية)</p>
      <p className="mt-1 text-center text-[11px] text-muted-foreground">
        المطلوب: {targetLabel} · سجّلت {formatClock(seconds)}
      </p>
      <div className="mt-2 flex items-center justify-center gap-3">
        <StepperButton label="تقليل المدة" onClick={() => onChange(Math.max(0, seconds - step))}>
          <Minus className="h-4 w-4" />
        </StepperButton>
        <input
          type="number"
          inputMode="numeric"
          min={0}
          aria-label="المدة الفعلية بالثواني"
          value={text}
          onChange={(event) => setText(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              commit();
              (event.target as HTMLInputElement).blur();
            }
          }}
          className="min-w-[72px] max-w-[96px] rounded-xl border border-border/50 bg-background/70 px-2 py-1.5 text-center text-2xl font-black tabular-nums text-foreground outline-none ring-primary/30 focus:ring-2"
        />
        <StepperButton label="زيادة المدة" onClick={() => onChange(seconds + step)}>
          <Plus className="h-4 w-4" />
        </StepperButton>
      </div>
    </div>
  );
}

/** Rest already running while the report is open (starts at «أنهيت الجولة»). */
function ReportRestChip({ player }: { player: WorkoutPlayerState }) {
  const clock = player.reportRestClock;
  const [left, setLeft] = useState(() => (clock ? remainingRestSeconds(clock) : 0));
  useEffect(() => {
    if (!clock) return undefined;
    const tick = () => setLeft(remainingRestSeconds(clock));
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [clock]);
  if (!clock) return null;
  const total = clock.prescribed_rest_seconds || 1;
  return (
    <div className="mx-auto flex w-fit items-center gap-2 rounded-full bg-background/60 py-1 pe-3 ps-1">
      <CountdownRing
        progress={(total - left) / total}
        size={34}
        stroke={4}
        trackClassName="text-muted"
        smoothMs={250}
      />
      <p className="text-[12px] font-black tabular-nums text-foreground" aria-live="off">
        {left > 0 ? `الراحة بدأت · ${formatClock(left)}` : "انتهت الراحة — احفظ لتبدأ"}
      </p>
    </div>
  );
}

function ReportForm({ player }: { player: WorkoutPlayerState }) {
  const {
    currentExercise,
    currentSetNumber,
    setDraft,
    setSetDraft,
    effortLabels,
    saveSet,
    currentSetTargets,
    runtimeMode,
    prescription,
    isTimed,
    isBodyweight,
    saveError,
    v2Targets,
    calibrationAction,
  } = player;
  const isV2 = runtimeMode === "v2";
  const hideLoad = isV2 && (isBodyweight || isTimed);
  const calibration = prescription?.status === "CALIBRATION_REQUIRED" || prescription?.status === "RECALIBRATION_REQUIRED";
  const loadKnown = isV2 ? v2Targets.loadKnown && !calibration : currentSetTargets.weightKg > 0;
  const [weightText, setWeightText] = useState(() =>
    setDraft.weightKg > 0 ? String(setDraft.weightKg) : "",
  );
  const [notesOpen, setNotesOpen] = useState(false);

  useEffect(() => {
    setWeightText(setDraft.weightKg > 0 ? String(setDraft.weightKg) : "");
  }, [setDraft.weightKg]);

  const commitWeightText = () => {
    const parsed = Number(weightText.replace(",", "."));
    if (!Number.isFinite(parsed) || parsed < 0) {
      setWeightText(setDraft.weightKg > 0 ? String(setDraft.weightKg) : "");
      return;
    }
    const next = snapEvenWeightKg(parsed);
    setSetDraft((draft) => ({ ...draft, weightKg: next }));
    setWeightText(next > 0 ? String(next) : "");
  };

  return (
    <>
      <ReportRestChip player={player} />
      <div className="text-center">
        <p className="text-xs font-bold text-muted-foreground">تقرير الجولة</p>
        <p className="mt-0.5 text-lg font-black text-foreground">
          {currentSetNumber} من {currentExercise.sets}
        </p>
        <p className="mt-1 text-[10px] font-bold text-primary">
          {v2Targets.setType === "WARMUP" ? "إحماء" : "مجموعة عمل"}
        </p>
        {isV2 && calibration ? (
          <p className="mt-1 text-[10px] font-bold text-muted-foreground">معايرة — أدخل ما استخدمته فعلياً</p>
        ) : null}
        {!isV2 && currentSetNumber > 1 ? (
          <p className="mt-1 text-[10px] font-bold text-muted-foreground">سجّل الوزن والتكرارات التي استخدمتها فعلياً</p>
        ) : null}
        {isV2 && calibrationAction === "KEEP" ? (
          <p className="mt-1 text-[10px] font-bold text-muted-foreground">الإبقاء على نفس الحمل</p>
        ) : null}
        {isV2 && calibrationAction === "SMALL_INCREASE" ? (
          <p className="mt-1 text-[10px] font-bold text-muted-foreground">يمكن زيادة خفيفة للحمل التالي</p>
        ) : null}
        {isV2 && calibrationAction === "REDUCE" ? (
          <p className="mt-1 text-[10px] font-bold text-muted-foreground">خفّف الحمل في المجموعة التالية</p>
        ) : null}
        {isV2 && calibrationAction === "SAFETY_REVIEW" ? (
          <p className="mt-1 text-[10px] font-bold text-muted-foreground">توقف عن زيادة الحمل — راعِ سلامتك</p>
        ) : null}
      </div>

      {/* Compact report (owner pick 2026-12-07, model 4): load and reps side by side,
          effort on one row, notes behind a link — fits a phone screen without scrolling. */}
      {(() => {
        const loadField = !hideLoad ? (
          <div className="rounded-2xl border border-border/50 bg-background/35 p-2.5">
            <p className="text-center text-xs font-bold text-muted-foreground">الحمل (كغ)</p>
            <div className="mt-2 flex items-center justify-center gap-1.5">
              <StepperButton
                small
                label="تقليل الوزن"
                onClick={() =>
                  setSetDraft((draft) => ({
                    ...draft,
                    weightKg: Math.max(0, snapEvenWeightKg(draft.weightKg) - WEIGHT_STEP_KG),
                  }))
                }
              >
                <Minus className="h-4 w-4" />
              </StepperButton>
              <input
                type="number"
                inputMode="decimal"
                step={WEIGHT_STEP_KG}
                min={0}
                aria-label="الحمل المستخدم بالكيلوغرام"
                value={isV2 && !loadKnown && setDraft.weightKg <= 0 && weightText === "" ? "" : weightText}
                placeholder="—"
                onChange={(event) => setWeightText(event.target.value)}
                onBlur={commitWeightText}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    commitWeightText();
                    (event.target as HTMLInputElement).blur();
                  }
                }}
                className="w-[52px] rounded-xl border border-border/50 bg-background/70 px-1 py-1 text-center text-xl font-black tabular-nums text-foreground outline-none ring-primary/30 placeholder:text-muted-foreground focus:ring-2"
              />
              <StepperButton
                small
                label="زيادة الوزن"
                onClick={() =>
                  setSetDraft((draft) => ({
                    ...draft,
                    weightKg: snapEvenWeightKg(draft.weightKg) + WEIGHT_STEP_KG,
                  }))
                }
              >
                <Plus className="h-4 w-4" />
              </StepperButton>
            </div>
          </div>
        ) : null;

        if (isTimed) {
          return (
            <>
              {loadField}
              <DurationField
                seconds={setDraft.durationSeconds}
                targetLabel={formatDurationAr(
                  v2Targets.durationMin ?? currentExercise.durationSeconds ?? setDraft.durationSeconds,
                  v2Targets.durationMax ?? currentExercise.durationSeconds ?? setDraft.durationSeconds,
                )}
                onChange={(value) => setSetDraft((draft) => ({ ...draft, durationSeconds: value }))}
              />
            </>
          );
        }

        const repsField = (
          <div className="rounded-2xl border border-border/50 bg-background/35 p-2.5">
            <p className="text-center text-xs font-bold text-muted-foreground">
              التكرارات{" "}
              <span className="font-medium">
                · {formatTargetRange(currentSetTargets.repsMin, currentSetTargets.repsMax)}
              </span>
            </p>
            <div className="mt-2 flex items-center justify-center gap-1.5">
              <StepperButton
                small
                label="تقليل التكرارات"
                onClick={() => setSetDraft((draft) => ({ ...draft, reps: Math.max(0, draft.reps - 1) }))}
              >
                <Minus className="h-4 w-4" />
              </StepperButton>
              <p className="w-[52px] text-center text-xl font-black tabular-nums text-foreground">{setDraft.reps}</p>
              <StepperButton
                small
                label="زيادة التكرارات"
                onClick={() => setSetDraft((draft) => ({ ...draft, reps: draft.reps + 1 }))}
              >
                <Plus className="h-4 w-4" />
              </StepperButton>
            </div>
          </div>
        );

        return loadField ? (
          <div className="grid grid-cols-2 gap-2">
            {loadField}
            {repsField}
          </div>
        ) : (
          repsField
        );
      })()}

      <div>
        <p className="mb-2 text-center text-xs font-bold text-muted-foreground">مستوى الجهد</p>
        {isV2 ? (
          <div className="grid grid-cols-4 gap-1.5">
            {V2_EFFORTS.map((level) => (
              <button
                key={level}
                type="button"
                onClick={() => setSetDraft((draft) => ({ ...draft, effortV2: level }))}
                className={cn(
                  "min-h-12 rounded-xl border px-1 py-1.5 text-[10px] font-bold leading-tight transition-colors duration-150",
                  setDraft.effortV2 === level
                    ? "border-primary bg-primary/15 text-primary"
                    : "border-border/50 bg-background/40 text-muted-foreground",
                )}
              >
                {effortLabels[level as TrainingV2Effort]}
              </button>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {(Object.keys(effortLabels) as Array<keyof typeof effortLabels>).map((level) => (
              <button
                key={String(level)}
                type="button"
                onClick={() =>
                  setSetDraft((draft) => ({
                    ...draft,
                    effort: level as typeof draft.effort,
                  }))
                }
                className={cn(
                  "rounded-xl border px-2 py-2 text-[11px] font-bold transition-colors duration-150",
                  setDraft.effort === level
                    ? "border-primary bg-primary/15 text-primary"
                    : "border-border/50 bg-background/40 text-muted-foreground",
                )}
              >
                {effortLabels[level]}
              </button>
            ))}
          </div>
        )}
      </div>

      {isV2 ? (
        <label className="flex min-h-10 items-center gap-2 rounded-2xl border border-border/50 bg-background/35 px-3 text-xs font-bold text-muted-foreground">
          <input
            type="checkbox"
            checked={setDraft.safetyFlag}
            onChange={(event) => setSetDraft((draft) => ({ ...draft, safetyFlag: event.target.checked }))}
            className="h-4 w-4 accent-primary"
          />
          شعرت بألم أو تنفيذ غير آمن
        </label>
      ) : null}

      {notesOpen || setDraft.notes ? (
        <div>
          <label htmlFor="set-notes" className="mb-2 block text-center text-xs font-bold text-muted-foreground">
            ملاحظات (اختياري)
          </label>
          <textarea
            id="set-notes"
            value={setDraft.notes}
            onChange={(event) => setSetDraft((draft) => ({ ...draft, notes: event.target.value }))}
            rows={2}
            autoFocus={notesOpen && !setDraft.notes}
            placeholder="أضف ملاحظة عن الأداء..."
            className="w-full resize-none rounded-2xl border border-border/50 bg-background/40 px-3 py-2 text-sm text-foreground outline-none ring-primary/30 placeholder:text-muted-foreground focus:ring-2"
          />
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setNotesOpen(true)}
          className="w-full text-center text-[12px] font-bold text-muted-foreground"
        >
          + إضافة ملاحظة (اختياري)
        </button>
      )}

      {saveError ? <p className="text-center text-[11px] font-bold text-destructive">{saveError}</p> : null}

      <div className="space-y-2 pt-1">
        <button
          type="button"
          onClick={() => saveSet(false)}
          className="flex h-12 w-full items-center justify-center rounded-2xl bg-primary text-sm font-black text-primary-foreground transition-transform duration-[120ms] active:scale-[0.97]"
        >
          حفظ المجموعة
        </button>
        <button
          type="button"
          onClick={() => saveSet(true)}
          className="flex h-11 w-full items-center justify-center rounded-2xl border border-border/50 bg-background/40 text-sm font-bold text-muted-foreground transition-transform duration-[120ms] active:scale-[0.97]"
        >
          تخطي
        </button>
      </div>
    </>
  );
}

/** Keeps the rest clock ticking (cues, auto-finish) even while the overlay is minimized. */
function useRestTicker(player: WorkoutPlayerState) {
  const { restClock, restEndedNaturally, phase } = player;
  const firedRef = useRef<Set<RestCueId>>(new Set());
  const spokenRef = useRef<Set<number>>(new Set());
  const expiredRef = useRef(false);
  const [left, setLeft] = useState(() => (restClock ? remainingRestSeconds(restClock) : 0));

  useEffect(() => {
    firedRef.current = new Set();
    spokenRef.current = new Set();
    expiredRef.current = false;
    primeWorkoutAudio();
  }, [restClock?.rest_started_at]);

  useEffect(() => {
    if (!restClock || phase !== "rest") return undefined;
    const tick = () => {
      const remaining = remainingRestSeconds(restClock);
      setLeft(remaining);
      // 15-second warning beep, then «Three, Two, One, Go» in the last seconds of the rest.
      const pending = pendingRestCues(restClock, firedRef.current);
      pending.forEach((cue) => {
        firedRef.current.add(cue);
        if (cue === "t15") playWorkoutCue(cue);
      });
      const word = wordForSecond(remaining);
      if (word && !spokenRef.current.has(remaining)) {
        spokenRef.current.add(remaining);
        speakCountdown(word);
        countdownHaptic();
      }
      if (remaining <= 0 && !expiredRef.current) {
        expiredRef.current = true;
        // Only say «Go» when the client was here for the countdown (not after a long absence).
        if (spokenRef.current.size > 0) speakCountdown("go");
        restEndedNaturally();
      }
    };
    tick();
    const id = window.setInterval(tick, 250);
    const onVis = () => tick();
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("focus", onVis);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("focus", onVis);
    };
  }, [phase, restClock, restEndedNaturally]);

  return left;
}

function SuggestionRow({ label, value, note }: { label: string; value: string; note?: string | null }) {
  return (
    <div className="flex items-center justify-between gap-2 text-[12px]">
      <span className="font-medium text-muted-foreground">{label}</span>
      <span className="font-black text-foreground">
        {value}
        {note ? <span className="ms-1.5 text-[10px] font-bold text-primary">{note}</span> : null}
      </span>
    </div>
  );
}

function RestTimer({ player, left }: { player: WorkoutPlayerState; left: number }) {
  const {
    restTotalSeconds,
    restUpcoming,
    skipRest,
    addRestTime,
    hydrationVisible,
    dismissHydration,
    syncStatus,
    setLogs,
    exerciseKind,
    v2Targets,
    timedTargetSeconds,
    setDraft,
  } = player;
  const progress = restTotalSeconds > 0 ? (restTotalSeconds - left) / restTotalSeconds : 0;
  const almostDone = left > 0 && left <= 10;

  // Phase 06: next set of the same exercise — suggestion from the set just logged.
  const last = setLogs.at(-1) ?? null;
  const suggestion =
    restUpcoming?.kind === "set"
      ? suggestNextSet({
          kind: exerciseKind,
          last,
          repsMin: last?.prescribedRepsMin ?? v2Targets.repsMin,
          repsMax: last?.prescribedRepsMax ?? v2Targets.repsMax,
          durationTarget: timedTargetSeconds,
          safetyFlag: setDraft.safetyFlag,
        })
      : null;
  const changeNote =
    suggestion?.weightChange === "up"
      ? "زيادة خفيفة"
      : suggestion?.weightChange === "down"
        ? "خفّف قليلاً"
        : suggestion?.weightChange === "same"
          ? "نفس الوزن"
          : null;

  return (
    <>
      <div className="flex flex-col items-center gap-2">
        <p className="text-xs font-bold text-muted-foreground">راحة بين الجولات</p>
        <CountdownRing progress={progress} size={208} stroke={12} trackClassName="text-muted/40" smoothMs={300}>
          <p className="text-[46px] font-black leading-none tracking-tight text-foreground tabular-nums" aria-live="polite">
            {left > 0 ? formatRestTime(left) : "0:00"}
          </p>
          <p className="mt-1.5 text-[11px] font-bold text-muted-foreground">
            {left > 0 ? "متبقٍ للراحة" : "جاهز للبدء"}
          </p>
        </CountdownRing>
        <AnimatePresence>
          {almostDone ? (
            <motion.p
              key="almost"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="text-[13px] font-black text-primary"
              aria-live="polite"
            >
              استعد! الجولة القادمة بعد لحظات
            </motion.p>
          ) : null}
        </AnimatePresence>
      </div>

      {restUpcoming?.kind === "exercise" ? (
        <p className="rounded-2xl bg-primary/10 px-3 py-2 text-center text-[12px] font-black text-primary">
          استغل وقت راحتك لتجهيز مكان التمرين التالي
        </p>
      ) : null}

      {restUpcoming ? (
        <div className="rounded-2xl border border-border/50 bg-background/35 p-3 text-right">
          {restUpcoming.kind === "set" ? (
            <>
              <p className="text-[11px] font-black text-primary">
                استعد لـ{ordinalRoundAr(restUpcoming.setNumber)} من {restUpcoming.totalSets}
              </p>
              <div className="mt-2 flex items-center gap-2.5">
                <div className="aspect-square size-[64px] shrink-0 overflow-hidden rounded-xl border border-border/50">
                  <ExerciseThumbnail
                    signedUrl={restUpcoming.exercise.thumbnailUrl}
                    status={restUpcoming.exercise.videoStatus}
                    mediaPath={restUpcoming.exercise.videoPath}
                    alt={restUpcoming.exercise.name}
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="truncate text-sm font-black text-foreground">{restUpcoming.exercise.name}</p>
                  {suggestion?.weightKg != null ? (
                    <SuggestionRow label="الوزن المقترح" value={`${suggestion.weightKg} كغ`} note={changeNote} />
                  ) : null}
                  {suggestion?.durationSeconds != null ? (
                    <SuggestionRow label="المدة المقترحة" value={formatDurationAr(suggestion.durationSeconds)} />
                  ) : suggestion?.reps != null ? (
                    <SuggestionRow label="التكرارات المقترحة" value={`${suggestion.reps} تكراراً`} />
                  ) : null}
                </div>
              </div>
              <p className="mt-2 text-[10px] font-medium text-muted-foreground">
                اقتراح من أدائك في الجولة السابقة — القرار لك
              </p>
            </>
          ) : (
            <>
              <p className="text-[11px] font-black text-primary">التمرين القادم</p>
              <div className="mt-2 flex items-center gap-2.5">
                <div className="aspect-square size-[72px] shrink-0 overflow-hidden rounded-xl border border-border/50">
                  <ExerciseThumbnail
                    signedUrl={restUpcoming.exercise.thumbnailUrl}
                    status={restUpcoming.exercise.videoStatus}
                    mediaPath={restUpcoming.exercise.videoPath}
                    alt={restUpcoming.exercise.name}
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="truncate text-sm font-black text-foreground">{restUpcoming.exercise.name}</p>
                  <SuggestionRow
                    label={`${formatSetsCountAr(restUpcoming.exercise.sets)}`}
                    value={localizeVolumeUnits(formatExerciseVolume(restUpcoming.exercise))}
                  />
                  {restUpcoming.exercise.suggestedWeightKg > 0 ? (
                    <SuggestionRow label="الوزن المقترح" value={`${restUpcoming.exercise.suggestedWeightKg} كغ`} />
                  ) : null}
                </div>
              </div>
            </>
          )}
        </div>
      ) : null}

      <WaterCupHold />

      {hydrationVisible ? (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-sky-200 bg-sky-50 px-3 py-2 text-right">
          <p className="text-[11px] font-bold text-sky-800">وقت لشرب بعض الماء 💧</p>
          <button type="button" onClick={dismissHydration} className="text-[10px] font-bold text-sky-700">
            إغلاق
          </button>
        </div>
      ) : null}

      {syncStatus === "PENDING_SYNC" ? (
        <p className="text-center text-[10px] font-bold text-muted-foreground">سيتم حفظ النتيجة عند عودة الاتصال</p>
      ) : null}

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={skipRest}
          className="flex h-11 items-center justify-center rounded-2xl border border-border/50 bg-background/40 text-xs font-bold text-foreground transition-transform duration-[120ms] active:scale-[0.97]"
        >
          ابدأ مبكراً
        </button>
        <button
          type="button"
          onClick={addRestTime}
          className="inline-flex h-11 items-center justify-center gap-1 rounded-2xl bg-primary/15 text-xs font-bold text-primary transition-transform duration-[120ms] active:scale-[0.97]"
        >
          <Plus className="h-3.5 w-3.5" />
          إضافة 30 ثانية
        </button>
      </div>
      <p className="text-center text-[10px] font-medium text-muted-foreground">
        المس خارج البطاقة لتصغير الراحة ومتابعة التطبيق
      </p>
    </>
  );
}

/** "30" when min === max, otherwise "10–12". */
function formatTargetRange(min: number | null | undefined, max: number | null | undefined) {
  if (min == null && max == null) return "—";
  if (min == null || max == null || min === max) return String(min ?? max);
  return `${min}–${max}`;
}

function restNextLabel(player: WorkoutPlayerState): string {
  const upcoming = player.restUpcoming;
  if (!upcoming) return player.currentExercise?.name ?? "";
  if (upcoming.kind === "exercise") return `التمرين القادم · ${upcoming.exercise.name}`;
  return `الجولة ${upcoming.setNumber} من ${upcoming.totalSets} · ${upcoming.exercise.name}`;
}

export function SetLogBottomSheet({ player, identity }: SetLogBottomSheetProps) {
  const { phase, closeSetSheet, setLogs, restClock } = player;
  const mode = useWorkoutMode();
  const restLeft = useRestTicker(player);
  const minimized = phase === "rest" && mode.minimized;
  const open = phase === "set-sheet" || (phase === "rest" && !minimized);
  const coach = useWorkoutCoachMessage(player);
  const nextLabel = restNextLabel(player);

  // Publish the rest so the floating pill can show it on other pages.
  useEffect(() => {
    if (phase === "rest" && restClock) {
      setWorkoutMode({
        rest: {
          endsAt: restClock.rest_target_end_at,
          totalSeconds: restClock.prescribed_rest_seconds,
          nextLabel,
          day: null,
        },
      });
    } else if (phase !== "rest") {
      setWorkoutMode({ rest: null, minimized: false });
    }
  }, [nextLabel, phase, restClock]);

  // Coach bubble on the report: first report explains; later only when there is a reason.
  const reportCoach = (() => {
    if (phase !== "set-sheet") return null;
    return reportCoachMessage({
      name: identity.name,
      gender: identity.gender,
      reportIndex: setLogs.length,
      previousSkipped: Boolean(setLogs.at(-1)?.skipped),
      // Praise/encouragement now comes after saving, from the real numbers (phase 5);
      // the report bubble only explains (first report) or reminds (previous set skipped).
      trend: "same",
    });
  })();

  // Phase 5: during rest Hakim reacts to the set just saved, from the real numbers.
  const perfLibrary = useCoachPerformanceLibrary();
  const restKey = phase === "rest" ? (restClock?.rest_started_at ?? null) : null;
  const performance = useMemo(() => {
    if (!restKey || !perfLibrary.data?.length) return null;
    const last = setLogs.at(-1);
    if (!last || last.skipped) return null;
    const previous =
      [...setLogs.slice(0, -1)]
        .reverse()
        .find((log) => log.exerciseExternalId === last.exerciseExternalId && !log.skipped) ?? null;
    const evaluation = evaluateSetPerformance({
      kind: player.exerciseKind,
      current: last,
      previous,
      repsMin: last.prescribedRepsMin ?? player.v2Targets.repsMin,
      repsMax: last.prescribedRepsMax ?? player.v2Targets.repsMax,
      durationMin: last.prescribedDurationSeconds ?? player.v2Targets.durationMin,
      durationTarget: player.timedTargetSeconds,
      safetyFlag: player.setDraft.safetyFlag,
    });
    const message = pickPerformanceMessage(perfLibrary.data, evaluation, {
      gender: identity.gender,
      requiresLoad: player.exerciseKind.requiresLoad,
      recentIds: readPerformanceHistory(),
    });
    if (!message) return null;
    return {
      id: message.id,
      key: `perf-${restKey}`,
      text: fillPerformanceMessage(message.text, {
        name: identity.name,
        gender: identity.gender,
        reps: last.reps ?? null,
        weightKg: last.weightKg ?? null,
        durationSeconds: last.durationSeconds ?? null,
        requiresLoad: player.exerciseKind.requiresLoad,
        delta: evaluation.delta,
      }),
    };
    // Computed once per rest: later re-renders must not swap the message.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restKey, perfLibrary.data]);
  useEffect(() => {
    if (performance) rememberPerformanceMessage(performance.id);
  }, [performance]);

  const legacyReaction = phase === "rest" && coach && coach.moment.startsWith("rest") ? coach : null;
  const restReaction = performance
    ? { key: performance.key, text: performance.text }
    : legacyReaction;
  const showReportBubble = Boolean(reportCoach && reportCoach.kind !== "none");
  const tipKey = restReaction
    ? restReaction.key
    : phase === "rest"
      ? `rest-${player.currentExercise?.id ?? "x"}-${player.currentSetNumber}`
      : `set-report-${player.currentExercise?.id ?? "x"}-${player.currentSetNumber}-${reportCoach?.kind ?? "none"}`;
  const tipMessage = restReaction
    ? restReaction.text
    : phase === "rest"
      ? "وقت الراحة جزء من التمرين — التزم به لتؤدي المجموعة القادمة بقوة وتقترب أكثر من هدفك."
      : (reportCoach?.text ?? "");

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          key="set-overlay"
          className="fixed inset-0 z-[60] overflow-y-auto overscroll-contain"
          dir="rtl"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
        >
          <button
            type="button"
            aria-label={phase === "rest" ? "تصغير الراحة" : "إغلاق"}
            className="fixed inset-0 bg-foreground/25 backdrop-blur-[8px]"
            onClick={() => {
              if (phase === "set-sheet") closeSetSheet();
              else setWorkoutMode({ minimized: true });
            }}
          />

          {/* Coach message sits in the layout above the card (2026-12-07: it was cut off at the
              top of small phones); the whole overlay scrolls when the content is taller. */}
          <div className="pointer-events-none relative z-10 mx-auto flex min-h-full w-full max-w-[min(26rem,var(--platform-frame-w,100%))] flex-col px-4 justify-center gap-2 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))]">
            {phase === "rest" || showReportBubble ? (
              <WorkoutCoachTipBubble
                tipKey={tipKey}
                message={tipMessage}
                collapsedLabel="رسالة من الكوتش"
                defaultOpen={Boolean(restReaction)}
                delayMs={restReaction ? 900 : phase === "set-sheet" ? 0 : undefined}
                autoOpenAfterMs={phase === "set-sheet" ? 1000 : undefined}
                placement="inline"
              />
            ) : null}

            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.98, y: 10 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              layout
              className="pointer-events-auto overflow-hidden rounded-[28px] border border-white/40 bg-card/70 shadow-[0_24px_60px_-24px_rgba(15,23,42,0.45)] backdrop-blur-xl"
            >
              <div className="space-y-4 px-4 py-4">
                <AnimatePresence mode="wait" initial={false}>
                  {phase === "set-sheet" ? (
                    <motion.div
                      key="report"
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -8 }}
                      transition={{ duration: 0.22 }}
                      className="space-y-3"
                    >
                      <ReportForm player={player} />
                    </motion.div>
                  ) : (
                    <motion.div
                      key="rest"
                      initial={{ opacity: 0, y: 8, scale: 0.97 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -8 }}
                      transition={{ duration: 0.28 }}
                      className="space-y-4"
                    >
                      <RestTimer player={player} left={restLeft} />
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </motion.div>
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
