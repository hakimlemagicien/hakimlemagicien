import type { WeekdayId, WeekdayWorkoutPlan } from "./weekly-workout-schedule";

export const TRAINING_WEEK_DAYS = [
  { id: "sun", letter: "ح", name: "الأحد" },
  { id: "mon", letter: "ن", name: "الإثنين" },
  { id: "tue", letter: "ث", name: "الثلاثاء" },
  { id: "wed", letter: "ر", name: "الأربعاء" },
  { id: "thu", letter: "خ", name: "الخميس" },
  { id: "fri", letter: "ج", name: "الجمعة" },
  { id: "sat", letter: "س", name: "السبت" },
] as const;

export type TrainingWeekSession = {
  id: string;
  date: string;
  status: string;
  assignmentId: string | null;
};
export type TrainingWeekState =
  | "unknown"
  | "rest"
  | "upcoming"
  | "today"
  | "in-progress"
  | "completed"
  | "missed";
export type TrainingWeekDay = {
  id: WeekdayId;
  letter: string;
  name: string;
  date: string;
  isToday: boolean;
  state: TrainingWeekState;
  description: string;
  status: string;
};

/** Calendar arithmetic on date-only values avoids UTC shifts and DST-length days. */
export function trainingWeekDates(today: string): string[] {
  const reference = new Date(`${today}T12:00:00Z`);
  if (!Number.isFinite(reference.getTime())) return [];
  reference.setUTCDate(reference.getUTCDate() - reference.getUTCDay());
  return TRAINING_WEEK_DAYS.map((_, index) => {
    const date = new Date(reference);
    date.setUTCDate(reference.getUTCDate() + index);
    return date.toISOString().slice(0, 10);
  });
}

export function buildHomeTrainingWeek(input: {
  today: string;
  plans: Record<WeekdayId, WeekdayWorkoutPlan> | null;
  sessions: TrainingWeekSession[];
  assignmentId?: string | null;
  startsOn?: string | null;
  preview?: boolean;
  historyReady?: boolean;
}) {
  const dates = trainingWeekDates(input.today);
  let total = 0;
  let completed = 0;
  const days: TrainingWeekDay[] = TRAINING_WEEK_DAYS.map((day, index) => {
    const date = dates[index]!;
    const isToday = date === input.today;
    const plan = input.plans?.[day.id];
    const available = Boolean(plan && (!input.startsOn || date >= input.startsOn));
    const workout = available && !plan!.isRestDay;
    if (workout) total += 1;
    const sessions = input.sessions.filter(
      (session) =>
        session.date === date &&
        date <= input.today &&
        (!input.assignmentId || session.assignmentId === input.assignmentId),
    );
    const done =
      input.historyReady !== false && sessions.some((session) => session.status === "COMPLETED");
    const active = sessions.some((session) => session.status === "IN_PROGRESS");
    const partial = sessions.some(
      (session) => session.status === "PARTIALLY_COMPLETED" || session.status === "INTERRUPTED",
    );
    let state: TrainingWeekState;
    let status: string;
    if (!available) {
      state = "unknown";
      status =
        plan && input.startsOn && date < input.startsOn
          ? "قبل بداية البرنامج"
          : "بانتظار تخصيص البرنامج";
    } else if (done) {
      state = "completed";
      status = "تم الإنجاز";
      completed += 1;
    } else if (!workout) {
      state = "rest";
      status = "استمتع براحتك";
    } else if (input.historyReady === false) {
      state = isToday ? "today" : "upcoming";
      status = "جارٍ تحديث السجل…";
    } else if (input.preview) {
      state = isToday ? "today" : "upcoming";
      status = "معاينة البرنامج";
    } else if (date < input.today) {
      state = "missed";
      status = partial ? "حصة غير مكتملة" : "حصة فائتة";
    } else if (isToday) {
      state = active ? "in-progress" : "today";
      status = active ? "الحصة جارية" : partial ? "يمكنك استكمالها" : "جاهز للبدء";
    } else {
      state = "upcoming";
      status = "حصة قادمة";
    }
    const kind = state === "unknown" ? "البرنامج" : workout || done ? "حصة تدريبية" : "يوم راحة";
    return {
      ...day,
      date,
      isToday,
      state,
      status,
      description: `${isToday ? "اليوم" : day.name} · ${kind}`,
    };
  });
  return { days, total: input.plans ? total : null, completed };
}
