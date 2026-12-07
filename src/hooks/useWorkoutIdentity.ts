import { useQuery } from "@tanstack/react-query";
import { PROFILE_TRAINING_KEY } from "@/hooks/useProfileExperience";
import { useMembership } from "@/hooks/useMembership";
import { fetchMyTrainingProfile } from "@/lib/platform/profile-api";
import { readQuizProgress } from "@/lib/quiz-progress-storage";
import { normalizeQuizGoalId } from "@/lib/platform/discover-audience";

/** Name, gender and quiz goal used by coach Hakim's messages during a session. */
export function useWorkoutIdentity() {
  const { displayName } = useMembership();
  const trainingQuery = useQuery({
    queryKey: PROFILE_TRAINING_KEY,
    queryFn: fetchMyTrainingProfile,
    staleTime: 60_000,
  });
  const answers = trainingQuery.data?.answers;
  const quizName = readQuizProgress()?.userName?.trim() ?? "";
  const name = (quizName || displayName || "").trim().split(/\s+/)[0] || null;
  const gender = answers?.gender === "male" || answers?.gender === "female" ? answers.gender : null;
  return {
    name,
    gender,
    // Stored as canonical ids (MUSCLE_GROWTH…); messages and cards use quiz ids (muscle…).
    goalId: normalizeQuizGoalId(answers?.goalId ?? trainingQuery.data?.goal ?? null),
    ready: !trainingQuery.isPending,
  };
}
