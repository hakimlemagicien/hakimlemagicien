import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, LoaderCircle } from "lucide-react";
import {
  fetchSessionSets,
  fetchWorkoutHistory,
  groupSetsByExercise,
  type HistorySession,
} from "@/lib/platform/workout-history-api";
import { formatClock } from "@/lib/platform/workout-runtime/timed-exercise";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_platform/app/program/workout/history")({
  head: () => ({ meta: [{ title: "سجل الحصص | MAAKFIT" }] }),
  component: WorkoutHistoryPage,
});

const STATUS_LABEL: Record<string, string> = {
  COMPLETED: "مكتملة",
  PARTIALLY_COMPLETED: "جزئية",
  IN_PROGRESS: "جارية",
};

function formatDate(iso: string) {
  try {
    return new Intl.DateTimeFormat("ar", { weekday: "long", day: "numeric", month: "long" }).format(
      new Date(`${iso}T12:00:00`),
    );
  } catch {
    return iso;
  }
}

function minutesBetween(start: string | null, end: string | null) {
  if (!start || !end) return null;
  const minutes = Math.round((Date.parse(end) - Date.parse(start)) / 60000);
  return minutes > 0 && minutes < 600 ? minutes : null;
}

function SessionSets({ session }: { session: HistorySession }) {
  const query = useQuery({
    queryKey: ["workout-history-sets", session.id],
    queryFn: () => fetchSessionSets(session),
    staleTime: 5 * 60_000,
  });
  if (query.isLoading) {
    return (
      <div className="grid place-items-center py-4">
        <LoaderCircle className="h-5 w-5 animate-spin text-primary" />
      </div>
    );
  }
  const groups = groupSetsByExercise(query.data ?? []);
  if (groups.length === 0) {
    return (
      <p className="py-3 text-center text-[12px] text-muted-foreground">لا توجد جولات مسجلة</p>
    );
  }
  return (
    <div className="space-y-2 pt-2">
      {groups.map((group) => (
        <div key={group.id} className="rounded-xl bg-muted/50 p-2.5">
          <p className="text-[12px] font-black text-foreground">{group.name}</p>
          <ul className="mt-1.5 space-y-1">
            {group.sets.map((set) => (
              <li
                key={set.setNumber}
                className="flex flex-wrap items-center gap-x-2 text-[11px] text-foreground/85"
              >
                <span className="font-black text-primary">الجولة {set.setNumber}</span>
                {set.skipped ? (
                  <span className="text-muted-foreground">لم تُسجَّل</span>
                ) : (
                  <>
                    {set.load ? <span>{set.load} كغ</span> : null}
                    {set.reps != null ? <span>{set.reps} تكرار</span> : null}
                    {set.durationSeconds != null ? (
                      <span>{formatClock(set.durationSeconds)}</span>
                    ) : null}
                    {set.effort ? (
                      <span className="text-muted-foreground">· {set.effort}</span>
                    ) : null}
                    {set.restSeconds ? (
                      <span className="text-muted-foreground">· راحة {set.restSeconds} ث</span>
                    ) : null}
                  </>
                )}
                {set.notes ? (
                  <span className="w-full text-muted-foreground">«{set.notes}»</span>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

/** Workout history (Training V2 phase 10): every session and every logged set by date. */
function WorkoutHistoryPage() {
  const [openId, setOpenId] = useState<string | null>(null);
  const query = useQuery({
    queryKey: ["workout-history"],
    queryFn: () => fetchWorkoutHistory(),
    staleTime: 60_000,
  });

  return (
    <div className="space-y-3 pb-24 pt-1" dir="rtl">
      <header className="flex items-center gap-2">
        <Link
          to="/app/program/workout"
          aria-label="رجوع"
          className="grid h-9 w-9 place-items-center rounded-2xl border border-border/70 bg-card"
        >
          <ChevronRight className="h-5 w-5" />
        </Link>
        <div>
          <h1 className="text-[17px] font-black">سجل الحصص</h1>
          <p className="text-[11px] text-muted-foreground">كل جولة سجلتها، بتاريخها</p>
        </div>
      </header>

      {query.isLoading ? (
        <div className="grid min-h-[30vh] place-items-center">
          <LoaderCircle className="h-7 w-7 animate-spin text-primary" />
        </div>
      ) : (query.data ?? []).length === 0 ? (
        <p className="rounded-2xl border border-border/60 bg-card p-6 text-center text-[13px] text-muted-foreground">
          لا توجد حصص مسجلة بعد. أول حصة تكملها ستظهر هنا.
        </p>
      ) : (
        <ul className="space-y-2">
          {(query.data ?? []).map((session) => {
            const open = openId === session.id;
            const minutes = minutesBetween(session.startedAt, session.completedAt);
            return (
              <li key={session.id} className="rounded-2xl border border-border/60 bg-card p-3">
                <button
                  type="button"
                  onClick={() => setOpenId(open ? null : session.id)}
                  className="flex w-full items-center justify-between gap-2 text-right"
                  aria-expanded={open}
                >
                  <span>
                    <span className="block text-[13px] font-black">
                      {formatDate(session.sessionDate)}
                    </span>
                    <span className="block text-[11px] text-muted-foreground">
                      {[
                        minutes ? `${minutes} دقيقة` : null,
                        session.completedWorkingSets != null
                          ? `${session.completedWorkingSets} جولة عمل`
                          : null,
                        session.completedExerciseCount != null && session.prescribedExerciseCount
                          ? `${session.completedExerciseCount}/${session.prescribedExerciseCount} تمارين`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(" · ") || "—"}
                    </span>
                  </span>
                  <span className="flex items-center gap-2">
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[10px] font-black",
                        session.status === "COMPLETED"
                          ? "bg-primary/15 text-primary"
                          : "bg-muted text-muted-foreground",
                      )}
                    >
                      {STATUS_LABEL[session.status] ?? session.status}
                    </span>
                    <ChevronDown
                      className={cn("h-4 w-4 transition-transform", open && "rotate-180")}
                    />
                  </span>
                </button>
                {open ? <SessionSets session={session} /> : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
