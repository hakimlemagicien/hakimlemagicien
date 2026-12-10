/**
 * Personal "your journey" card for the paywall (owner request 2026-12-10): the client's own
 * body type from the quiz → the body that matches their goal, same illustrations as the quiz.
 * Always labelled as an illustration — never presented as a real client's result.
 */
import maleVeryThin from "@/assets/quiz/اي شكل آقرب لجسمك الحالي/01-very-thin.webp";
import maleLean from "@/assets/quiz/اي شكل آقرب لجسمك الحالي/02-lean-athletic.webp";
import maleSkinnyFat from "@/assets/quiz/اي شكل آقرب لجسمك الحالي/03-skinny-fat-slight-belly.webp";
import maleAverage from "@/assets/quiz/اي شكل آقرب لجسمك الحالي/04-average-body.webp";
import maleOverweight from "@/assets/quiz/اي شكل آقرب لجسمك الحالي/05-overweight-full.webp";
import maleMuscular from "@/assets/quiz/اي شكل آقرب لجسمك الحالي/06-muscular.webp";
import femaleNeedsToning from "@/assets/content/quiz-female-body-types-v2/needs-toning.png";
import femaleLightBelly from "@/assets/content/quiz-female-body-types-v2/light-belly.png";
import femaleSlim from "@/assets/content/quiz-female-body-types-v2/slim.png";
import femaleOverweight from "@/assets/content/quiz-female-body-types-v2/full-body-fat.png";
import femaleAthletic from "@/assets/content/quiz-female-body-types-v2/athletic.png";
import femaleShaping from "@/assets/content/quiz-female-body-types-v2/lower-body-balance.png";

const MALE_BODY: Record<string, string> = {
  very_skinny: maleVeryThin,
  lean: maleLean,
  skinny_fat: maleSkinnyFat,
  average: maleAverage,
  overweight: maleOverweight,
  muscular: maleMuscular,
};

const FEMALE_BODY: Record<string, string> = {
  needs_toning: femaleNeedsToning,
  belly_fat_light: femaleLightBelly,
  slim: femaleSlim,
  overweight: femaleOverweight,
  athletic: femaleAthletic,
  body_shaping: femaleShaping,
};

export const GOAL_LABEL_AR: Record<string, string> = {
  fat: "خسارة الدهون",
  muscle: "بناء العضلات",
  gain: "زيادة الوزن الصحية",
  athletic: "جسم رياضي",
  shape: "إعادة تشكيل الجسم",
  fitness: "اللياقة والطاقة",
  glutes: "تكبير الأرداف",
  waist: "خصر نحيف ومشدود",
  tone: "شد الذراعين والجزء العلوي",
  body: "جسم متناسق وأنثوي",
};

export type JourneyCard = {
  beforeSrc: string;
  afterSrc: string;
  goalLabel: string | null;
  fromKg: number | null;
  toKg: number | null;
};

export function buildJourneyCard(input: {
  gender: "male" | "female" | null;
  goalId: string | null;
  bodyType: string | null;
  weightKg: number | null;
  targetWeightKg: number | null;
}): JourneyCard | null {
  const goal = input.goalId ?? "";
  if (input.gender === "female") {
    const before = FEMALE_BODY[input.bodyType ?? ""] ?? femaleNeedsToning;
    const after = goal === "glutes" || goal === "body" ? femaleShaping : femaleAthletic;
    return {
      beforeSrc: before,
      afterSrc: after === before ? femaleAthletic : after,
      goalLabel: GOAL_LABEL_AR[goal] ?? null,
      fromKg: input.weightKg,
      toKg: input.targetWeightKg,
    };
  }
  const before =
    MALE_BODY[input.bodyType ?? ""] ??
    (goal === "muscle" || goal === "gain" ? maleVeryThin : maleOverweight);
  const after = goal === "muscle" || goal === "gain" ? maleMuscular : maleLean;
  return {
    beforeSrc: before,
    afterSrc: after === before ? maleMuscular : after,
    goalLabel: GOAL_LABEL_AR[goal] ?? null,
    fromKg: input.weightKg,
    toKg: input.targetWeightKg,
  };
}
