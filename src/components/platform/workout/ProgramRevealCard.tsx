import {
  CalendarDays,
  CheckCircle2,
  Dumbbell,
  Flame,
  Home,
  ShieldCheck,
  Target,
  TrendingUp,
} from "lucide-react";
import type { ReactNode } from "react";
import {
  computeBmr,
  computeTargetCalories,
  computeTdee,
  type ActivityLevel,
  type CaloriePreviewGoal,
} from "@/lib/platform/calorie-calculator";
import { cn } from "@/lib/utils";

const INJURY_LABEL: Record<string, string> = {
  knee: "الركبة",
  shoulder: "الكتف",
  lower_back: "أسفل الظهر",
  ankle: "الكاحل",
  elbow: "المرفق",
};

const LEVEL_LABEL: Record<string, string> = {
  beginner: "مبتدئ",
  intermediate: "متوسط",
  advanced: "متقدم",
};

function mapActivity(id: string | null | undefined): ActivityLevel {
  if (id === "high") return "active";
  if (id === "veryhigh" || id === "athlete") return "very_active";
  if (id === "sedentary" || id === "light" || id === "moderate") return id;
  return "light";
}

function mapGoal(goalId: string | null | undefined): CaloriePreviewGoal {
  if (goalId === "fat" || goalId === "waist") return "cut";
  if (goalId === "muscle" || goalId === "gain" || goalId === "glutes") return "bulk";
  return "maintain";
}

function daysPhrase(d: number): string {
  if (d === 1) return "يوم واحد";
  if (d === 2) return "يومان";
  return `${d} أيام`;
}

function exercisesPhrase(n: number): string {
  if (n === 1) return "تمرين واحد";
  if (n === 2) return "تمرينان";
  if (n >= 3 && n <= 10) return `${n} تمارين`;
  return `${n} تمريناً`;
}

export type ProgramRevealAnswers = {
  gender?: "male" | "female" | null;
  goalId?: string | null;
  age?: number | null;
  heightCm?: number | null;
  weightKg?: number | null;
  activityLevel?: string | null;
  injuryIds?: string[] | null;
  trainingEnvironment?: string | null;
  trainingDaysPerWeek?: number | null;
  trainingLevel?: string | null;
};

type ProgramRevealCardProps = {
  goalLabel: string;
  answers: ProgramRevealAnswers | null | undefined;
  /** Training days in the assigned week. */
  trainingDays: number;
  /** Exercises across the assigned week. */
  weekExercises: number;
  durationWeeks: number | null;
  /** Exercises swapped for a safe alternative by the server. */
  safetyAdjusted: number;
  onSeeIncluded: () => void;
  className?: string;
};

/**
 * Free-tier "your program is ready" reveal: real, data-backed proof that the program was built
 * for this client (goal, days, place, level, injuries, calories). Replaces the old promo video.
 */
export function ProgramRevealCard({
  goalLabel,
  answers,
  trainingDays,
  weekExercises,
  durationWeeks,
  safetyAdjusted,
  onSeeIncluded,
  className,
}: ProgramRevealCardProps) {
  const a = answers ?? {};
  // Show the program's real days; mention the client's choice only when it differs.
  const chosenDays =
    a.trainingDaysPerWeek && a.trainingDaysPerWeek >= 2 ? a.trainingDaysPerWeek : null;
  const days = trainingDays > 0 ? trainingDays : (chosenDays ?? 0);
  const daysNote = chosenDays && chosenDays !== days ? `اخترت ${daysPhrase(chosenDays)}` : null;
  const home = a.trainingEnvironment === "home";
  const level = LEVEL_LABEL[a.trainingLevel ?? ""] ?? null;
  const injuries = (a.injuryIds ?? [])
    .filter((id) => INJURY_LABEL[id])
    .map((id) => INJURY_LABEL[id]);

  const kcal =
    a.gender && a.age && a.heightCm && a.weightKg
      ? Math.round(
          computeTargetCalories(
            computeTdee(
              computeBmr({
                gender: a.gender,
                age: a.age,
                heightCm: a.heightCm,
                weightKg: a.weightKg,
              }),
              mapActivity(a.activityLevel),
            ),
            mapGoal(a.goalId),
          ) / 50,
        ) * 50
      : null;

  const chips: Array<{ icon: ReactNode; label: string; value: string; note?: string | null }> = [
    { icon: <Target className="h-3.5 w-3.5" />, label: "الهدف", value: goalLabel },
    {
      icon: <CalendarDays className="h-3.5 w-3.5" />,
      label: "الأيام",
      value: `${daysPhrase(days)} أسبوعياً`,
      note: daysNote,
    },
    {
      icon: home ? <Home className="h-3.5 w-3.5" /> : <Dumbbell className="h-3.5 w-3.5" />,
      label: "المكان",
      value: home ? "المنزل" : "النادي",
    },
  ];
  if (level) {
    chips.push({ icon: <TrendingUp className="h-3.5 w-3.5" />, label: "المستوى", value: level });
  }

  const proofs: Array<{ icon: ReactNode; text: string }> = [];
  if (injuries.length) {
    const where = injuries.join(" و");
    proofs.push({
      icon: <ShieldCheck className="h-4 w-4 text-emerald-600" />,
      text:
        safetyAdjusted > 0
          ? `استبدلت ${exercisesPhrase(safetyAdjusted)} ببدائل آمنة بسبب إصابة ${where}`
          : `برنامجك يتجنّب التمارين التي تضغط على ${where}`,
    });
  } else if (home && safetyAdjusted > 0) {
    proofs.push({
      icon: <ShieldCheck className="h-4 w-4 text-emerald-600" />,
      text: `استبدلت ${exercisesPhrase(safetyAdjusted)} تحتاج أجهزة ببدائل تناسب المنزل`,
    });
  }
  if (kcal) {
    proofs.push({
      icon: <Flame className="h-4 w-4 text-primary" />,
      text: `${kcal.toLocaleString("en-US")} سعرة يومياً محسوبة لجسمك وهدفك`,
    });
  }
  if (weekExercises > 0) {
    proofs.push({
      icon: <CalendarDays className="h-4 w-4 text-primary" />,
      text: `${durationWeeks ? `برنامج ${durationWeeks} أسابيع · ` : ""}${exercisesPhrase(weekExercises)} هذا الأسبوع`,
    });
  }

  return (
    <section className={cn("platform-card space-y-3 rounded-3xl p-4", className)} dir="rtl">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-emerald-500/12 text-emerald-600">
          <CheckCircle2 className="h-5 w-5" strokeWidth={2.4} />
        </span>
        <div className="min-w-0 space-y-0.5">
          <h2 className="text-[16px] font-black text-foreground">برنامجك جاهز ✅</h2>
          <p className="text-[11px] font-semibold text-muted-foreground">
            بنيته على إجاباتك — هذا ما خصّصته لك:
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        {chips.map((chip) => (
          <div key={chip.label} className="rounded-2xl bg-muted/60 px-3 py-2">
            <span className="flex items-center gap-1 text-[10px] font-bold text-muted-foreground">
              {chip.icon}
              {chip.label}
            </span>
            <span className="mt-0.5 block truncate text-[13px] font-black text-foreground">
              {chip.value}
            </span>
            {chip.note ? (
              <span className="block text-[10px] font-semibold text-muted-foreground">
                {chip.note}
              </span>
            ) : null}
          </div>
        ))}
      </div>

      {proofs.length ? (
        <ul className="space-y-2 border-t border-border/45 pt-3">
          {proofs.map((proof) => (
            <li
              key={proof.text}
              className="flex items-start gap-2 text-[12px] font-bold leading-relaxed text-foreground"
            >
              <span className="mt-0.5 shrink-0">{proof.icon}</span>
              <span>{proof.text}</span>
            </li>
          ))}
        </ul>
      ) : null}

      <button
        type="button"
        onClick={onSeeIncluded}
        className="text-[11px] font-black text-primary underline-offset-2 hover:underline"
      >
        ماذا يتضمن تفعيل برنامجك؟
      </button>
    </section>
  );
}
