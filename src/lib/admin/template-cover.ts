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
 * program at a glance. Reuses the quiz-goal hero images clients already see: each template strategy
 * maps to the goal picture that best represents it. Imported directly (not via the content index)
 * so these images are bundled with the admin chunk only.
 */
const STRATEGY_COVER: Record<string, string> = {
  FAT_LOSS: femaleFat,
  MUSCLE_GAIN: maleMuscle,
  GLUTE_FOCUS: femaleGlutes,
  BODY_RECOMPOSITION: femaleBody,
  GENERAL_FITNESS: maleFitness,
  ATHLETIC_PERFORMANCE: maleAthletic,
  STRENGTH: maleShape,
  ENDURANCE: femaleFit,
  HEALTHY_AGING_ACTIVE_LIFE: maleGain,
  MOBILITY_FUNCTIONAL: femaleWaist,
};

export function templateCoverSrc(strategy: string | null | undefined): string | null {
  return STRATEGY_COVER[String(strategy ?? "").toUpperCase()] ?? null;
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
