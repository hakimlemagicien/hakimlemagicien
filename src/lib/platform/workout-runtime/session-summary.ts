/**
 * Finish screen + achievement cards (Training V2 phase 09, 2026-12-07). Everything here is
 * computed from what the client really logged — no invented records or milestones.
 */
import type { ExerciseSetHistoryItem } from "@/lib/platform/training-v2-contracts";

export type SummarySetLog = {
  exerciseExternalId: string;
  weightKg: number | null;
  reps: number | null;
  durationSeconds?: number | null;
  skipped: boolean;
};

export type SummaryExercise = { external_id: string; name: string };

export type PersonalRecord = { exerciseName: string; label: string };

type Best = { load: number; reps: number; duration: number };

function bestOf(
  rows: Array<{ load: number | null; reps: number | null; duration: number | null }>,
): Best | null {
  let best: Best | null = null;
  for (const row of rows) {
    const candidate = { load: row.load ?? 0, reps: row.reps ?? 0, duration: row.duration ?? 0 };
    if (candidate.load <= 0 && candidate.reps <= 0 && candidate.duration <= 0) continue;
    if (
      !best ||
      candidate.load > best.load ||
      (candidate.load === best.load && candidate.reps > best.reps) ||
      (candidate.load === best.load &&
        candidate.reps === best.reps &&
        candidate.duration > best.duration)
    ) {
      best = candidate;
    }
  }
  return best;
}

function better(now: Best, before: Best): string | null {
  if (now.load > before.load && before.load > 0) return `${now.load} كغ (كان ${before.load})`;
  if (now.load >= before.load && now.reps > before.reps && before.reps > 0) {
    return now.load > 0 ? `${now.reps} تكرار بـ${now.load} كغ` : `${now.reps} تكرار`;
  }
  if (now.duration > before.duration && before.duration > 0) return `${now.duration} ثانية`;
  return null;
}

export function computeSessionSummary(input: {
  exercises: SummaryExercise[];
  setLogs: SummarySetLog[];
  /** Earlier sets per exercise (any session). */
  historyById: Record<string, ExerciseSetHistoryItem[]>;
  currentSessionId: string | null;
  today: string;
}) {
  const logged = input.setLogs.filter((log) => !log.skipped);
  const records: PersonalRecord[] = [];
  let improvedVsLast = 0;

  for (const exercise of input.exercises) {
    const mine = logged.filter((log) => log.exerciseExternalId === exercise.external_id);
    if (mine.length === 0) continue;
    const now = bestOf(
      mine.map((log) => ({
        load: log.weightKg,
        reps: log.reps,
        duration: log.durationSeconds ?? null,
      })),
    );
    if (!now) continue;
    const earlier = (input.historyById[exercise.external_id] ?? []).filter(
      (row) =>
        !row.skipped &&
        row.sessionDate !== input.today &&
        (!input.currentSessionId || row.workoutSessionId !== input.currentSessionId),
    );
    if (earlier.length === 0) continue;
    const toBest = (rows: ExerciseSetHistoryItem[]) =>
      bestOf(
        rows.map((row) => ({
          load: row.actualLoad,
          reps: row.actualReps,
          duration: row.actualDurationSeconds ?? null,
        })),
      );
    const allTime = toBest(earlier);
    const lastDate = earlier
      .map((row) => row.sessionDate)
      .sort()
      .at(-1);
    const lastSession = toBest(earlier.filter((row) => row.sessionDate === lastDate));
    if (allTime) {
      const label = better(now, allTime);
      if (label) records.push({ exerciseName: exercise.name, label });
    }
    if (lastSession && better(now, lastSession)) improvedVsLast += 1;
  }

  return {
    setsDone: logged.length,
    setsSkipped: input.setLogs.length - logged.length,
    records,
    improvedVsLast,
  };
}

export type MilestoneId =
  | "first_session"
  | "streak_7"
  | "sessions_30"
  | "sessions_100"
  | "personal_record";

export const MILESTONE_CARDS: Record<MilestoneId, { title: string; subtitle: string }> = {
  first_session: { title: "بداية رحلة التغيير", subtitle: "أول حصة مكتملة" },
  streak_7: { title: "قوة الاستمرارية", subtitle: "7 أيام متتالية من الالتزام" },
  sessions_30: { title: "الانضباط يصنع النتائج", subtitle: "30 حصة مكتملة" },
  sessions_100: { title: "MAAKFIT LEGEND", subtitle: "100 حصة مكتملة" },
  personal_record: { title: "أقوى من الأمس", subtitle: "رقم قياسي شخصي جديد" },
};

/**
 * Milestones reached by THIS session only (exact thresholds, so the same milestone is
 * never awarded twice). completedSessions includes this one.
 */
export function milestonesForSession(input: {
  completedSessions: number;
  activityStreak: number;
  recordCount: number;
}): MilestoneId[] {
  const out: MilestoneId[] = [];
  if (input.completedSessions === 1) out.push("first_session");
  if (input.activityStreak === 7) out.push("streak_7");
  if (input.completedSessions === 30) out.push("sessions_30");
  if (input.completedSessions === 100) out.push("sessions_100");
  if (input.recordCount > 0) out.push("personal_record");
  return out;
}

/** Hakim's closing words from the real result. */
export function finishCoachMessage(input: {
  name: string | null;
  female: boolean;
  partial: boolean;
  improvedVsLast: number;
  records: number;
}): string {
  const n = input.name ? ` يا ${input.name}` : "";
  const f = input.female;
  if (input.partial) {
    return f
      ? `أحسنتِ${n}، حفظتُ ما أنجزتِه اليوم. كل حصة ولو جزئية تبقيكِ على الطريق. نكمل في الحصة القادمة.`
      : `أحسنت${n}، حفظتُ ما أنجزته اليوم. كل حصة ولو جزئية تبقيك على الطريق. نكمل في الحصة القادمة.`;
  }
  if (input.records > 0 || input.improvedVsLast > 0) {
    const count = Math.max(input.improvedVsLast, input.records);
    const what = count === 1 ? "تمرين واحد" : count === 2 ? "تمرينين" : `${count} تمارين`;
    return f
      ? `أداء رائع اليوم${n}! تمكنتِ من تحسين أدائكِ في ${what} مقارنة بحصتكِ السابقة. الآن حان وقت الاستشفاء والتغذية الجيدة.`
      : `أداء رائع اليوم${n}! تمكنت من تحسين أدائك في ${what} مقارنة بحصتك السابقة. الآن حان وقت الاستشفاء والتغذية الجيدة.`;
  }
  return f
    ? `أحسنتِ${n}، أنهيتِ حصتكِ اليوم. استمري بهذا الالتزام وسنواصل العمل معاً نحو هدفكِ.`
    : `أحسنت${n}، أنهيت حصتك اليوم. استمر بهذا الالتزام وسنواصل العمل معاً نحو هدفك.`;
}
