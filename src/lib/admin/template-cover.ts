import maleFat from "@/assets/content/home-goal-hero/ذكور/خسارة-الدهون/hero.webp";
import maleMuscle from "@/assets/content/home-goal-hero/ذكور/بناء-العضلات/hero.webp";
import maleFitness from "@/assets/content/home-goal-hero/ذكور/تحسين-اللياقة-والطاقة/hero.webp";
import maleAthletic from "@/assets/content/home-goal-hero/ذكور/جسم-رياضي-ومتناسق/hero.webp";
import maleShape from "@/assets/content/home-goal-hero/ذكور/تغيير-شكل-الجسم/hero.webp";
import maleGain from "@/assets/content/home-goal-hero/ذكور/زيادة-وزن-صحي/hero.webp";
import femaleFat from "@/assets/content/home-goal-hero/بنات/خسارة-الدهون/heroloss.png";
import femaleGlutes from "@/assets/content/home-goal-hero/بنات/تكبير-المؤخرة/01-glute-enlargement.png";
import femaleWaist from "@/assets/content/home-goal-hero/بنات/خصر-أنحف-ومشدود/lkhaser.png";
import femaleBody from "@/assets/content/home-goal-hero/بنات/جسم-متناسق-وأنثوي/jismmotanasq.png";
import femaleFit from "@/assets/content/home-goal-hero/بنات/جسم-صحي-ورياضي/jismriyadi.png";
import femaleTone from "@/assets/content/home-goal-hero/بنات/تحسين-شكل-الصدر/saderwadaher.png";

/**
 * Cover image for a training template (admin library + assignment picker), so the coach recognises a
 * program at a glance. Reuses the quiz-goal hero images clients already see.
 *
 * Gender rule (owner, 2026-12-06): a men's template shows ONLY men's pictures and a women's template ONLY
 * women's pictures. A template with no known gender gets no picture. Never fall back across genders.
 */
const MALE_STRATEGY_COVER: Record<string, string> = {
  FAT_LOSS: maleFat,
  MUSCLE_GAIN: maleMuscle,
  GENERAL_FITNESS: maleFitness,
  ATHLETIC_PERFORMANCE: maleAthletic,
  BODY_RECOMPOSITION: maleShape,
  STRENGTH: maleShape,
  ENDURANCE: maleFitness,
  HEALTHY_AGING_ACTIVE_LIFE: maleGain,
  MOBILITY_FUNCTIONAL: maleFitness,
};
const FEMALE_STRATEGY_COVER: Record<string, string> = {
  FAT_LOSS: femaleFat,
  GLUTE_FOCUS: femaleGlutes,
  BODY_RECOMPOSITION: femaleBody,
  MUSCLE_GAIN: femaleBody,
  STRENGTH: femaleBody,
  GENERAL_FITNESS: femaleFit,
  ATHLETIC_PERFORMANCE: femaleFit,
  ENDURANCE: femaleFit,
  HEALTHY_AGING_ACTIVE_LIFE: femaleFit,
  MOBILITY_FUNCTIONAL: femaleWaist,
};

export function templateCoverSrc(
  strategy: string | null | undefined,
  gender: string | null | undefined,
): string | null {
  const key = String(strategy ?? "").toUpperCase();
  const g = String(gender ?? "").toLowerCase();
  if (g === "male") return MALE_STRATEGY_COVER[key] ?? maleFitness;
  if (g === "female") return FEMALE_STRATEGY_COVER[key] ?? femaleFit;
  return null;
}

/** Reads the gender from a list row (projection column or metadata). */
export function templateRowGender(row: {
  gender?: string | null;
  program_gender?: string | null;
  metadata?: Record<string, unknown> | null;
}): string | null {
  return (
    row.gender ??
    row.program_gender ??
    (row.metadata?.program_gender as string | undefined) ??
    (row.metadata?.target_gender as string | undefined) ??
    null
  );
}

/** Reads the strategy from a list row (projection column, contract, or legacy metadata). */
export function templateRowStrategy(row: {
  primary_strategy?: string | null;
  template_contract?: Record<string, unknown> | null;
  metadata?: Record<string, unknown> | null;
}): string | null {
  const contract = (row.template_contract ??
    (row.metadata?.template_contract as Record<string, unknown> | undefined)) as
    | { primary_strategy?: string }
    | undefined;
  return (
    row.primary_strategy ??
    contract?.primary_strategy ??
    (row.metadata?.primary_strategy as string | undefined) ??
    null
  );
}

/** Quiz goal picture (same images the client saw in the quiz). */
const GOAL_COVER: Record<string, string> = {
  "male:fat": maleFat,
  "male:muscle": maleMuscle,
  "male:fitness": maleFitness,
  "male:athletic": maleAthletic,
  "male:shape": maleShape,
  "male:gain": maleGain,
  "female:fat": femaleFat,
  "female:glutes": femaleGlutes,
  "female:waist": femaleWaist,
  "female:body": femaleBody,
  "female:fit": femaleFit,
  "female:tone": femaleTone,
};

export function goalCoverSrc(gender: string, goalId: string): string | null {
  return GOAL_COVER[`${gender}:${goalId}`] ?? null;
}
