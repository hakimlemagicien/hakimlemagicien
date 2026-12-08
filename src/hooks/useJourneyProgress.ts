import { useCallback, useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getBodyMeasurementEntries, PROGRESS_CHANGE_EVENT } from "@/lib/platform/progress-storage";
import {
  getRecordedWeightHistory,
  PLATFORM_ACTIVITY_CHANGE_EVENT,
} from "@/lib/platform/platform-activity";
import { fetchJourneyStrength } from "@/lib/platform/journey/journey-api";
import {
  measurementSeries,
  preferredMeasurement,
  strengthSeries,
  weightSeries,
  type CircumferenceKey,
  type JourneyKind,
  type JourneySeries,
} from "@/lib/platform/journey/journey-model";

type View = { kind: JourneyKind; measurement: CircumferenceKey | null; strengthId: string | null };
const emptyStrength: JourneySeries = {
  id: "strength-empty",
  title: "قوتك",
  unit: "",
  detail: "الأداء المسجّل في التمارين القابلة للمقارنة",
  points: [],
};

export function useJourneyProgress(input: {
  userId: string;
  baselineWeight: number | null;
  baselineDate: string | null;
  goalId: string | null;
}) {
  const { userId } = input;
  const [version, setVersion] = useState(0);
  const [view, setView] = useState<View>({ kind: "weight", measurement: null, strengthId: null });
  useEffect(() => {
    setView({ kind: "weight", measurement: null, strengthId: null });
    if (!userId || userId === "guest") return;
    try {
      const saved = JSON.parse(sessionStorage.getItem(`maakfit:journey-view:${userId}`) ?? "null");
      if (saved && ["weight", "strength", "measurements"].includes(saved.kind))
        setView({
          kind: saved.kind,
          measurement: ["waist", "chest", "arm", "hips", "thigh"].includes(saved.measurement)
            ? saved.measurement
            : null,
          strengthId: typeof saved.strengthId === "string" ? saved.strengthId : null,
        });
    } catch {
      /* presentation state is optional */
    }
  }, [userId]);
  const choose = useCallback(
    (next: Partial<View>) => {
      setView((previous) => {
        const value = { ...previous, ...next };
        try {
          sessionStorage.setItem(`maakfit:journey-view:${userId}`, JSON.stringify(value));
        } catch {
          /* optional */
        }
        return value;
      });
    },
    [userId],
  );
  useEffect(() => {
    const update = () => setVersion((v) => v + 1);
    const storage = (event: StorageEvent) => {
      if (!event.key || event.key.endsWith(`:${userId}`)) update();
    };
    window.addEventListener(PROGRESS_CHANGE_EVENT, update);
    window.addEventListener(PLATFORM_ACTIVITY_CHANGE_EVENT, update);
    window.addEventListener("storage", storage);
    return () => {
      window.removeEventListener(PROGRESS_CHANGE_EVENT, update);
      window.removeEventListener(PLATFORM_ACTIVITY_CHANGE_EVENT, update);
      window.removeEventListener("storage", storage);
    };
  }, [userId]);
  const entries = useMemo(
    () => (userId && userId !== "guest" ? getBodyMeasurementEntries(userId) : []),
    [userId, version],
  );
  const weight = useMemo(
    () =>
      weightSeries({
        baseline: input.baselineWeight,
        baselineDate: input.baselineDate,
        measurements: entries,
        daily: userId && userId !== "guest" ? getRecordedWeightHistory(userId) : [],
      }),
    [entries, input.baselineDate, input.baselineWeight, userId, version],
  );
  const measurement = view.measurement ?? preferredMeasurement(input.goalId, entries);
  const measure = useMemo(() => measurementSeries(entries, measurement), [entries, measurement]);
  const strength = useQuery({
    queryKey: ["journey-strength", userId],
    queryFn: ({ signal }) => fetchJourneyStrength(userId, signal),
    enabled: view.kind === "strength" && Boolean(userId && userId !== "guest"),
    staleTime: 60_000,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
    retry: 1,
  });
  const strengthOptions = useMemo(() => strengthSeries(strength.data ?? []), [strength.data]);
  const chosenStrength =
    strengthOptions.find((option) => option.id === view.strengthId) ??
    strengthOptions[0] ??
    emptyStrength;
  return {
    kind: view.kind,
    choose,
    measurement,
    strengthOptions,
    entries,
    series:
      view.kind === "weight" ? weight : view.kind === "measurements" ? measure : chosenStrength,
    loading: view.kind === "strength" && strength.isPending && !strength.data,
    error: view.kind === "strength" && strength.isError,
    retry: () => {
      void strength.refetch();
    },
  };
}
