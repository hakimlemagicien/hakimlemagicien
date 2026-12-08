import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, Dumbbell, Minus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { fetchMyTrainingPreview, previewToWeekdayPlans } from "@/lib/platform/assigned-program-api";
import { getLocalDateKey } from "@/lib/platform/readiness";
import { buildHomeTrainingWeek, trainingWeekDates } from "@/lib/platform/home-training-week";
import { fetchTrainingWeekSessions } from "@/lib/platform/home-training-week-api";
import { WORKOUT_SESSION_CHANGE_EVENT } from "@/lib/platform/workout-session-events";
import type { WeekdayId, WeekdayWorkoutPlan } from "@/lib/platform/weekly-workout-schedule";
import "./home-training-week.css";

type Props = {
  userId: string;
  hasWorkoutProgram: boolean;
  plans: Record<WeekdayId, WeekdayWorkoutPlan> | null;
  assignmentId: string | null;
  startsOn: string | null;
  loading: boolean;
  error: boolean;
  onRetry: () => void;
};

function useTrainingCalendarDay() {
  const [today, setToday] = useState(() => getLocalDateKey());
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const update = () => {
      setToday(getLocalDateKey());
      clearTimeout(timer);
      const midnight = new Date();
      midnight.setHours(24, 0, 1, 0);
      timer = setTimeout(update, midnight.getTime() - Date.now());
    };
    const visible = () => {
      if (document.visibilityState === "visible") update();
    };
    update();
    document.addEventListener("visibilitychange", visible);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", visible);
    };
  }, []);
  return today;
}

export function HomeTrainingWeek(props: Props) {
  const today = useTrainingCalendarDay();
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  useEffect(() => setSelectedDate(null), [today, props.userId]);
  const signedIn = Boolean(props.userId && props.userId !== "guest");
  const preview = useQuery({
    queryKey: ["home-training-week-preview", props.userId],
    queryFn: fetchMyTrainingPreview,
    enabled: signedIn && !props.hasWorkoutProgram,
    staleTime: 60_000,
    retry: 1,
  });
  const previewPlans = useMemo(
    () => (preview.data ? previewToWeekdayPlans(preview.data) : null),
    [preview.data],
  );
  const plans = props.hasWorkoutProgram ? props.plans : previewPlans;
  const hasPlans = Boolean(plans);
  const dates = trainingWeekDates(today);
  const start = dates[0]!;
  const end = dates[6]!;
  const sessions = useQuery({
    queryKey: ["home-training-week-sessions", props.userId, start, end],
    queryFn: ({ signal }) => fetchTrainingWeekSessions(props.userId, start, end, signal),
    enabled: signedIn && hasPlans,
    staleTime: 30_000,
    refetchOnMount: "always",
    refetchOnWindowFocus: "always",
    retry: 1,
  });
  const refetchSessions = sessions.refetch;
  useEffect(() => {
    if (!signedIn || !hasPlans) return;
    const update = () => {
      void refetchSessions();
    };
    const online = () => update();
    window.addEventListener(WORKOUT_SESSION_CHANGE_EVENT, update);
    window.addEventListener("online", online);
    const channel = supabase
      .channel(`home-training-week:${props.userId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "workout_sessions",
          filter: `user_id=eq.${props.userId}`,
        },
        update,
      )
      .subscribe();
    return () => {
      window.removeEventListener(WORKOUT_SESSION_CHANGE_EVENT, update);
      window.removeEventListener("online", online);
      void supabase.removeChannel(channel);
    };
  }, [signedIn, hasPlans, props.userId, refetchSessions]);
  const planLoading = props.hasWorkoutProgram ? props.loading : preview.isLoading;
  const planError = props.hasWorkoutProgram ? props.error : preview.isError;
  const loading = planLoading || Boolean(plans && sessions.isPending);
  const error = planError || Boolean(plans && sessions.isError);
  const week = buildHomeTrainingWeek({
    today,
    plans,
    sessions: sessions.data ?? [],
    assignmentId: props.hasWorkoutProgram ? props.assignmentId : null,
    startsOn: props.hasWorkoutProgram ? props.startsOn : null,
    preview: !props.hasWorkoutProgram,
    historyReady: !loading && !error,
  });
  const selected = week.days.find((day) => day.date === (selectedDate ?? today)) ?? week.days[0]!;
  const retry = () => {
    if (props.hasWorkoutProgram) props.onRetry();
    else void preview.refetch();
    if (plans) void sessions.refetch();
  };
  return (
    <section className="home-training-week" aria-labelledby="home-training-week-title">
      <div className="platform-home-section-head">
        <h2 id="home-training-week-title" className="platform-home-section-head__title">
          أسبوعك التدريبي
        </h2>
        <span
          className="training-week-count"
          aria-label={
            week.total == null || loading || error
              ? "عدد حصص الأسبوع غير متاح بعد"
              : `${week.completed} من ${week.total} حصص مكتملة`
          }
        >
          <b dir="ltr">
            {loading || error || week.total == null ? "—" : week.completed}/{week.total ?? "—"}
          </b>{" "}
          حصص
        </span>
      </div>
      <div className="training-week-card" aria-busy={loading}>
        <div
          className="training-week-days"
          role="group"
          aria-label="أيام الأسبوع من الأحد إلى السبت"
        >
          {week.days.map((day) => {
            const neutral = planLoading || planError;
            const state = neutral ? "unknown" : day.state;
            const Icon =
              state === "completed"
                ? Check
                : ["rest", "unknown"].includes(state)
                  ? Minus
                  : Dumbbell;
            return (
              <button
                key={day.date}
                type="button"
                className={`training-week-day is-${state}${day.isToday ? " is-current" : ""}${selected.date === day.date ? " is-selected" : ""}`}
                aria-label={`${day.name}، ${day.date}، ${neutral ? "جارٍ تحميل البرنامج" : `${day.description}، ${day.status}`}`}
                aria-pressed={selected.date === day.date}
                aria-current={day.isToday ? "date" : undefined}
                onClick={() => setSelectedDate(day.date)}
              >
                <span className="training-week-letter">{day.letter}</span>
                <span className="training-week-circle">
                  <Icon aria-hidden="true" strokeWidth={state === "completed" ? 2.5 : 1.8} />
                </span>
              </button>
            );
          })}
        </div>
        <div className="training-week-footer" aria-live="polite">
          <span>
            {loading ? "جارٍ تحميل أسبوعك…" : error ? "تعذّر تحديث أسبوعك" : selected.description}
          </span>
          {error ? (
            <button type="button" onClick={retry}>
              إعادة المحاولة
            </button>
          ) : (
            <strong
              className={
                ["completed", "today", "in-progress"].includes(selected.state)
                  ? "is-active"
                  : undefined
              }
            >
              {loading ? "—" : selected.status}
            </strong>
          )}
        </div>
      </div>
    </section>
  );
}
