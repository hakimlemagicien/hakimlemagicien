/**
 * Guided "add exercise" (owner request 2026-12-01): the owner answers plain Arabic questions and the
 * technical fields the program engine relies on are derived here, so a new exercise is always recognised
 * correctly (home vs gym, bodyweight, timed vs reps, substitution group…) and can never silently break it.
 *
 * Conventions mirror the existing 316 APPROVED exercises (checked on Production 2026-12-01).
 * Owner rule for home: no equipment, mat, dumbbells and resistance bands are fine at home;
 * barbell, machine, cable, etc. are gym only.
 */

export type MovementPreset = {
  key: string;
  label_ar: string;
  canonical: string;
  role: string;
  mechanics: "COMPOUND" | "ISOLATION" | "NOT_APPLICABLE";
  substitution: string;
};

const P = (
  key: string,
  label_ar: string,
  canonical: string,
  role: string,
  mechanics: MovementPreset["mechanics"],
  substitution: string,
): MovementPreset => ({ key, label_ar, canonical, role, mechanics, substitution });

/** Movement choices per muscle group code (the library's 13 groups). The first one is the default. */
export const MOVEMENT_PRESETS: Record<string, MovementPreset[]> = {
  warm_up: [
    P("warmup", "إحماء عام", "FULL_BODY", "WARMUP", "NOT_APPLICABLE", "WARMUP"),
    P("locomotion", "حركة متنقلة (مشي، قفز خفيف)", "FULL_BODY", "LOCOMOTION", "NOT_APPLICABLE", "WARMUP"),
    P("scapular", "تفعيل الكتف والظهر", "UPPER_BACK", "SCAPULAR_CONTROL", "NOT_APPLICABLE", "WARMUP"),
  ],
  glutes: [
    P("hip_ext", "دفع الورك / جسر", "GLUTES", "HIP_EXTENSION", "COMPOUND", "GLUTE_HIP_EXTENSION"),
    P("abduction", "فتح الورك للجانب", "GLUTEUS_MEDIUS", "HIP_ABDUCTION", "ISOLATION", "HIP_ABDUCTION"),
    P("kickback", "ركلة للخلف (عزل)", "GLUTES", "HIP_EXTENSION", "ISOLATION", "GLUTE_HIP_EXTENSION"),
    P("hinge", "انحناء الورك (ديدلفت)", "GLUTES", "HINGE", "COMPOUND", "HINGE_POSTERIOR_CHAIN"),
    P("squat", "سكوات", "GLUTES", "SQUAT", "COMPOUND", "SQUAT_PATTERN"),
  ],
  legs: [
    P("squat", "سكوات", "QUADRICEPS", "SQUAT", "COMPOUND", "SQUAT_PATTERN"),
    P("lunge", "اندفاع / سبليت", "QUADRICEPS", "SQUAT", "COMPOUND", "LUNGE_SPLIT"),
    P("knee_flex", "ثني الركبة (خلفية الفخذ)", "HAMSTRINGS", "KNEE_FLEXION", "ISOLATION", "HAMSTRING_KNEE_FLEXION"),
    P("knee_ext", "مد الركبة (أمامية الفخذ)", "QUADRICEPS", "KNEE_EXTENSION", "ISOLATION", "QUAD_KNEE_EXTENSION"),
    P("adduction", "ضم الفخذ", "ADDUCTORS", "HIP_ADDUCTION", "ISOLATION", "HIP_ADDUCTION"),
  ],
  back: [
    P("row", "سحب أفقي (روو)", "UPPER_BACK", "HORIZONTAL_PULL", "COMPOUND", "HORIZONTAL_ROW"),
    P("vertical", "سحب عمودي (عقلة، سحب علوي)", "LATS", "VERTICAL_PULL", "COMPOUND", "VERTICAL_PULL"),
    P("hinge", "انحناء الورك (ديدلفت)", "HAMSTRINGS", "HINGE", "COMPOUND", "HINGE_POSTERIOR_CHAIN"),
    P("shrug", "رفع الكتفين (ترابيس)", "TRAPEZIUS", "VERTICAL_PULL", "ISOLATION", "TRAP_ELEVATION"),
  ],
  chest: [
    P("press", "ضغط صدر", "CHEST", "HORIZONTAL_PUSH", "COMPOUND", "HORIZONTAL_CHEST_PRESS"),
    P("fly", "تفتيح صدر (عزل)", "CHEST", "HORIZONTAL_PUSH", "ISOLATION", "HORIZONTAL_CHEST_PRESS"),
  ],
  shoulders: [
    P("press", "ضغط كتف للأعلى", "SHOULDERS", "VERTICAL_PUSH", "COMPOUND", "VERTICAL_PRESS"),
    P("lateral", "رفرفة جانبية", "LATERAL_DELTOID", "SHOULDER_ABDUCTION", "ISOLATION", "LATERAL_DELTOID_RAISE"),
    P("front", "رفرفة أمامية", "ANTERIOR_DELTOID", "SHOULDER_FLEXION", "ISOLATION", "ANTERIOR_DELTOID_RAISE"),
    P("rear", "كتف خلفي", "POSTERIOR_DELTOID", "HORIZONTAL_PULL", "ISOLATION", "POSTERIOR_SHOULDER"),
  ],
  biceps: [P("curl", "ثني الذراع (بايسبس)", "BICEPS", "ELBOW_FLEXION", "ISOLATION", "BICEPS_CURL")],
  triceps: [
    P("extension", "مد الذراع (عزل)", "TRICEPS", "ELBOW_EXTENSION", "ISOLATION", "TRICEPS_EXTENSION"),
    P("press", "ضغط مركب (ديبس، ضغط ضيق)", "TRICEPS", "ELBOW_EXTENSION", "COMPOUND", "TRICEPS_EXTENSION"),
  ],
  abs: [
    P("flexion", "طي البطن (كرانش)", "RECTUS_ABDOMINIS", "TRUNK_FLEXION", "ISOLATION", "CORE_FLEXION"),
    P("anti_ext", "ثبات (بلانك، ديد باغ)", "RECTUS_ABDOMINIS", "ANTI_EXTENSION", "ISOLATION", "CORE_ANTI_EXTENSION"),
    P("anti_rot", "مقاومة الدوران", "OBLIQUES", "ANTI_ROTATION", "ISOLATION", "CORE_ANTI_ROTATION"),
    P("lateral", "جانبي (الخواصر)", "OBLIQUES", "LATERAL_STABILITY", "ISOLATION", "CORE_LATERAL"),
  ],
  calves: [P("raise", "رفع السمانة", "CALVES", "CALF_RAISE", "ISOLATION", "CALF_RAISE")],
  forearms: [
    P("grip", "قبضة / ساعد", "FOREARMS", "ELBOW_FLEXION", "ISOLATION", "FOREARM_GRIP"),
    P("carry", "حمل ومشي", "FOREARMS", "LOADED_CARRY", "COMPOUND", "LOADED_CARRY"),
  ],
  cardio: [
    P("steady", "كارديو ثابت", "FULL_BODY", "STEADY_CARDIO", "NOT_APPLICABLE", "CONDITIONING"),
    P("interval", "فترات عالية الشدة", "FULL_BODY", "INTERVAL_CONDITIONING", "NOT_APPLICABLE", "CONDITIONING"),
    P("locomotion", "مشي / جري / قفز", "FULL_BODY", "LOCOMOTION", "NOT_APPLICABLE", "CONDITIONING"),
  ],
  mobility: [
    P("full", "مرونة عامة", "FULL_BODY", "MOBILITY", "NOT_APPLICABLE", "MOBILITY"),
    P("shoulders", "مرونة الكتف", "SHOULDERS", "MOBILITY", "NOT_APPLICABLE", "MOBILITY"),
    P("hips", "مرونة الورك", "HIP_FLEXORS", "MOBILITY", "NOT_APPLICABLE", "MOBILITY"),
    P("hamstrings", "مرونة خلفية الفخذ", "HAMSTRINGS", "MOBILITY", "NOT_APPLICABLE", "MOBILITY"),
  ],
};

export function movementPresetsFor(muscleCode: string): MovementPreset[] {
  return MOVEMENT_PRESETS[muscleCode] ?? [P("general", "عام", "FULL_BODY", "WARMUP", "NOT_APPLICABLE", "WARMUP")];
}

/** Type that fits a muscle group by default (still changeable by the owner). */
export function defaultTypeForMuscle(muscleCode: string): "warmup" | "strength" | "cardio" | "mobility" {
  if (muscleCode === "warm_up") return "warmup";
  if (muscleCode === "cardio") return "cardio";
  if (muscleCode === "mobility") return "mobility";
  return "strength";
}

/** Equipment the wizard offers first (the rest sit behind "أخرى"). */
export const MAIN_EQUIPMENT = [
  "NO_EQUIPMENT", "DUMBBELLS", "RESISTANCE_BAND", "MAT", "BARBELL", "MACHINE", "CABLE_STATION", "KETTLEBELL",
] as const;

export const OTHER_EQUIPMENT = [
  "PULL_UP_BAR", "BENCH", "SMITH_MACHINE", "WEIGHT_PLATE", "PARALLEL_BARS", "ASSISTED_PULL_UP_MACHINE",
  "TREADMILL", "BIKE", "ELLIPTICAL", "ROWER", "SKI_ERG", "STAIR_CLIMBER", "JUMP_ROPE", "BATTLE_ROPES",
  "SLED", "AB_WHEEL", "FOAM_ROLLER", "GRIP_IMPLEMENT", "WEIGHTED_VEST",
] as const;

/** Equipment allowed in home programs (owner rule 2026-11-30). */
export const HOME_EQUIPMENT = new Set(["NO_EQUIPMENT", "MAT", "DUMBBELLS", "RESISTANCE_BAND"]);
const BODYWEIGHT_EQUIPMENT = new Set(["NO_EQUIPMENT", "MAT", "PULL_UP_BAR", "PARALLEL_BARS"]);
const CARDIO_MACHINES = new Set(["TREADMILL", "BIKE", "ELLIPTICAL", "ROWER", "SKI_ERG", "STAIR_CLIMBER", "VERSA_CLIMBER"]);

export function loadingTypeFor(equipment: string): string {
  if (equipment === "NO_EQUIPMENT" || equipment === "MAT") return "BODYWEIGHT";
  if (equipment === "PULL_UP_BAR" || equipment === "PARALLEL_BARS") return "BODYWEIGHT";
  if (equipment === "DUMBBELLS") return "DUMBBELL";
  if (equipment === "BARBELL") return "BARBELL";
  if (equipment === "RESISTANCE_BAND") return "BAND";
  if (equipment === "KETTLEBELL") return "KETTLEBELL";
  if (equipment === "CABLE_STATION") return "CABLE";
  if (equipment === "MACHINE" || equipment === "ASSISTED_PULL_UP_MACHINE") return "SELECTORIZED_MACHINE";
  if (equipment === "SMITH_MACHINE") return "SMITH_MACHINE";
  if (CARDIO_MACHINES.has(equipment)) return "CARDIO_MACHINE";
  return "OTHER";
}

/** Where the exercise can appear — the program engine reads exactly this. */
export function locationFor(equipment: string[]): string[] {
  const items = equipment.length ? equipment : ["NO_EQUIPMENT"];
  if (items.every((e) => e === "NO_EQUIPMENT" || e === "MAT")) return ["GYM", "HOME", "NO_EQUIPMENT"];
  if (items.every((e) => HOME_EQUIPMENT.has(e))) return ["GYM", "HOME"];
  return ["GYM"];
}

export type AuthoringAnswers = {
  name_ar: string;
  name_en: string;
  muscle_group_id: string;
  muscle_code: string;
  exercise_type: string;
  movement_key: string;
  /** Main equipment first; extras (e.g. BENCH) after it. Empty or NO_EQUIPMENT = bodyweight. */
  equipment: string[];
  measure: "reps" | "time";
  duration_seconds: number;
  sides: "BILATERAL" | "ALTERNATING" | "LEFT_RIGHT_SEPARATE";
  difficulty: "beginner" | "intermediate" | "advanced";
  coach_notes: string;
};

export function emptyAuthoringAnswers(): AuthoringAnswers {
  return {
    name_ar: "",
    name_en: "",
    muscle_group_id: "",
    muscle_code: "",
    exercise_type: "strength",
    movement_key: "",
    equipment: ["NO_EQUIPMENT"],
    measure: "reps",
    duration_seconds: 30,
    sides: "BILATERAL",
    difficulty: "beginner",
    coach_notes: "",
  };
}

/** Fields that follow from the equipment (used by the wizard and when editing an existing exercise). */
export function equipmentPatch(equipmentChoice: string[]) {
  const equipment = equipmentChoice.filter(Boolean);
  const main = equipment[0] ?? "NO_EQUIPMENT";
  const required = equipment.filter((e) => e !== "NO_EQUIPMENT");
  const noEquipment = required.length === 0 || required.every((e) => e === "MAT");
  return {
    equipment: main,
    required_equipment: noEquipment ? [] : required,
    equipment_state: noEquipment ? "NO_EQUIPMENT" : "HAS_EQUIPMENT",
    location_compatibility: locationFor(equipment),
    is_bodyweight: required.every((e) => BODYWEIGHT_EQUIPMENT.has(e)),
    loading_type: loadingTypeFor(main),
  };
}

/** Fields that follow from the movement choice. */
export function movementPatch(preset: MovementPreset, exerciseType: string) {
  return {
    primary_muscle_canonical: preset.canonical,
    primary_movement_role: preset.role,
    mechanics: exerciseType === "strength" ? preset.mechanics : ("NOT_APPLICABLE" as const),
    substitution_group: preset.substitution,
  };
}

/** Fields that follow from "reps or time" + sides. Warm-ups and mobility are always timed. */
export function measurePatch(
  measure: "reps" | "time",
  seconds: number,
  sides: AuthoringAnswers["sides"],
  exerciseType: string,
) {
  const timed = measure === "time" || exerciseType === "warmup" || exerciseType === "mobility";
  return {
    prescription_mode: timed ? "DURATION" : "REPS",
    supports_timed_prescription: timed || exerciseType === "cardio",
    duration_seconds: Math.max(1, Math.round(seconds || 30)),
    is_unilateral: sides !== "BILATERAL",
    execution_sides: sides,
  };
}

/** Equipment list of an existing exercise, main first (for the chips). */
export function currentEquipment(draft: { equipment: string | null; required_equipment: string[] }): string[] {
  const main = draft.equipment || "NO_EQUIPMENT";
  return [main, ...draft.required_equipment.filter((e) => e !== main)];
}

/** Which movement chip matches an existing exercise (null when it was set by hand to something else). */
export function currentMovementKey(
  draft: { primary_muscle_canonical: string | null; primary_movement_role: string | null; substitution_group: string | null; mechanics: string | null },
  muscleCode: string,
): string | null {
  const presets = movementPresetsFor(muscleCode);
  const exact = presets.find(
    (p) =>
      p.canonical === draft.primary_muscle_canonical &&
      p.role === draft.primary_movement_role &&
      p.substitution === draft.substitution_group &&
      (draft.mechanics === "NOT_APPLICABLE" || p.mechanics === draft.mechanics),
  );
  if (exact) return exact.key;
  const loose = presets.find(
    (p) => p.role === draft.primary_movement_role && p.substitution === draft.substitution_group,
  );
  return loose?.key ?? null;
}

/** The technical fields saved with a new exercise, all derived from the answers. */
export function deriveExerciseFields(a: AuthoringAnswers) {
  const presets = movementPresetsFor(a.muscle_code);
  const preset = presets.find((p) => p.key === a.movement_key) ?? presets[0]!;
  const eq = equipmentPatch(a.equipment);
  const cardio = a.exercise_type === "cardio";
  return {
    exercise_type: a.exercise_type,
    difficulty: a.difficulty,
    ...eq,
    ...movementPatch(preset, a.exercise_type),
    ...measurePatch(a.measure, a.duration_seconds, a.sides, a.exercise_type),
    conditioning_class: cardio
      ? preset.role === "INTERVAL_CONDITIONING"
        ? "INTERVAL_CAPABLE"
        : CARDIO_MACHINES.has(eq.equipment)
          ? "CYCLICAL_CONDITIONING"
          : "STEADY_CARDIO"
      : null,
    complexity:
      a.exercise_type === "warmup" || a.exercise_type === "mobility"
        ? "LOW"
        : a.difficulty === "advanced"
          ? "HIGH"
          : "MODERATE",
    beginner_eligible: a.difficulty !== "advanced",
    v2_metadata_status: "APPROVED",
    secondary_muscles_canonical: [] as string[],
    secondary_movement_roles: [] as string[],
  };
}

/** Plain-Arabic summary the owner sees before saving ("how the app will understand this exercise"). */
export function describeDerived(a: AuthoringAnswers): string[] {
  const d = deriveExerciseFields(a);
  const lines: string[] = [];
  lines.push(
    d.location_compatibility.includes("HOME")
      ? "يظهر في برامج المنزل والصالة."
      : "يظهر في برامج الصالة فقط (لا يدخل برامج المنزل).",
  );
  lines.push(d.prescription_mode === "DURATION" ? `يُنفّذ بالوقت (${d.duration_seconds} ثانية).` : "يُنفّذ بالتكرارات.");
  if (d.is_unilateral) lines.push(a.sides === "ALTERNATING" ? "تبديل بين الجانبين." : "كل جانب على حدة.");
  lines.push(d.beginner_eligible ? "مناسب للمبتدئين." : "لا يُعطى للمبتدئين.");
  return lines;
}

/** Errors in Arabic per step; an empty object means the step is complete. */
export function validateAuthoringStep(step: 1 | 2 | 3 | 4, a: AuthoringAnswers): Record<string, string> {
  const e: Record<string, string> = {};
  if (step === 1) {
    if (!a.name_ar.trim()) e.name_ar = "اكتب اسم التمرين بالعربية.";
    if (!a.name_en.trim()) e.name_en = "اكتب الاسم بالإنجليزية (يُستخدم في البحث والتقارير).";
    if (!a.muscle_group_id) e.muscle_group_id = "اختر العضلة.";
  }
  if (step === 2 && !a.equipment.length) e.equipment = "اختر ما يحتاجه التمرين، أو «بدون معدات».";
  if (step === 3 && a.measure === "time" && !(a.duration_seconds >= 5)) e.duration_seconds = "المدة 5 ثوانٍ على الأقل.";
  return e;
}
