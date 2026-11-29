import { createLead } from "@/lib/lead-api";
import { buildLeadInsertFromQuiz, buildQuizAnswersPayload, type QuizAnswersInput } from "@/lib/quiz-answers-builder";
import { createOnboardingDraft, syncOnboardingDisplayName } from "@/lib/quiz-onboarding-api";
import { userHasOAuthIdentity, userNeedsPasswordSetup } from "@/lib/auth-password-gate";
import {
  formatIllustrativeDaily,
  illustrativeDailyAmount,
  PLUS_PLAN_FEATURES,
  PRO_PLAN_FEATURES,
  VIP_PLAN_FEATURES,
} from "@/lib/pricing-presentation";
import { quizMeasureCopy } from "@/lib/quiz-measure-copy";
import { supabase } from "@/integrations/supabase/client";
import { QUIZ_PROGRESS_TOTAL } from "@/lib/quiz-step-progress";
import { QuizProgressHeader, QuizProgressStrip } from "@/components/quiz/QuizProgressHeader";
import { HAPTIC_NAV_DELAY_MS, triggerSelectionHaptic } from "@/lib/haptic";
import { useQuizProgress } from "@/hooks/use-quiz-progress";
import { MotionStepView } from "@/components/motion/MotionStepView";
import { QuizImportantInfoNote } from "@/components/quiz/QuizImportantInfoNote";
import { InjuriesScreen, type InjuryId } from "@/components/quiz/InjuriesScreen";
import {
  CreatePasswordScreen,
  PlatformWelcomeScreen,
  ProfilePhotoScreen,
  VerifyEmailScreen,
} from "@/components/quiz/QuizOnboardingScreens";
import { QuizLoginEntry } from "@/components/quiz/QuizLoginEntry";
import { CheckoutScreen } from "@/components/checkout/CheckoutScreen";
import { createFileRoute } from "@tanstack/react-router";
import { productionCanonicalUrl } from "@/lib/env/assert-environment";
import { useEffect, useRef, useState, type FocusEvent, type ReactElement } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Check,
  Lock,
  Dumbbell,
  Flame,
  PersonStanding,
  Trophy,
  Zap,
  Target,
  Calendar,
  Heart,
  ArrowLeft,
  Sparkles,
  Ruler,
  Scale,
  Lightbulb,
  MessageCircle,
  ShieldCheck,
  BadgeCheck,
  Crown,
  Star,
  Gem,
  Shield,
} from "lucide-react";
import maleImg from "@/assets/ذكر.png";
import femaleImg from "@/assets/quiz-gender-female.png";
import gymBg from "@/assets/quiz-gym-bg.jpg";
import coachImg from "@/assets/coach.png";
import avatar1 from "@/assets/avatar1.jpg";
import avatar2 from "@/assets/avatar2.jpg";
import avatar3 from "@/assets/avatar3.jpg";
import avatar4 from "@/assets/avatar4.jpg";
import goalFatImg from "@/assets/صور الاهداف الاهداف الاساسية/خسارة الدهون.webp";
import goalMuscleImg from "@/assets/صور الاهداف الاهداف الاساسية/بناء العضلات.webp";
import goalFitnessImg from "@/assets/صور الاهداف الاهداف الاساسية/تحسين اللياقة و الطاقة.webp";
import goalAthleticImg from "@/assets/صور الاهداف الاهداف الاساسية/جسم رياضي ومتناسق.webp";
import goalShapeImg from "@/assets/صور الاهداف الاهداف الاساسية/تحسين شكل الجسم.webp";
import goalGainImg from "@/assets/صور الاهداف الاهداف الاساسية/زيادة الوزن صحي.webp";
import challengeMuscleImg from "@/assets/quiz/ما هي اكبر مشكلة تواجهك حاليا/01-muscle-building-difficulty.webp";
import challengeBellyImg from "@/assets/quiz/ما هي اكبر مشكلة تواجهك حاليا/02-abdominal-fat.webp";
import challengeGoalImg from "@/assets/quiz/ما هي اكبر مشكلة تواجهك حاليا/03-unclear-goal.webp";
import challengeEnergyImg from "@/assets/quiz/ما هي اكبر مشكلة تواجهك حاليا/04-low-energy-vitality.webp";
import challengeConfidenceImg from "@/assets/quiz/ما هي اكبر مشكلة تواجهك حاليا/05-low-self-confidence-appearance.webp";
import challengeCommitmentImg from "@/assets/quiz/ما هي اكبر مشكلة تواجهك حاليا/06-commitment-consistency.webp";
import femaleChallengeBellyImg from "@/assets/content/quiz-female-challenges/abdominal-fat.png";
import femaleChallengeGlutesImg from "@/assets/content/quiz-female-challenges/lower-body-shape.png";
import femaleChallengeSaggingImg from "@/assets/content/quiz-female-challenges/body-softness.png";
import femaleChallengeWeightImg from "@/assets/content/quiz-female-challenges/weight-plateau.png";
import femaleChallengeConfidenceImg from "@/assets/content/quiz-female-challenges/self-confidence.png";
import femaleChallengeBodyShapeImg from "@/assets/content/quiz-female-challenges/body-balance.png";
import femaleBodyGlutesImg from "@/assets/content/quiz-female-body-types-v2/lower-body-balance.png";
import femaleBodyNeedsToningImg from "@/assets/content/quiz-female-body-types-v2/needs-toning.png";
import femaleBodyLightBellyImg from "@/assets/content/quiz-female-body-types-v2/light-belly.png";
import fbodySlim from "@/assets/content/quiz-female-body-types-v2/slim.png";
import fbodyAthletic from "@/assets/content/quiz-female-body-types-v2/athletic.png";
import fbodyOverweight from "@/assets/content/quiz-female-body-types-v2/full-body-fat.png";
import femaleGoalFatImg from "@/assets/content/home-goal-hero/بنات/خسارة-الدهون/heroloss.png";
import gluteGrowth from "@/assets/content/home-goal-hero/بنات/تكبير-المؤخرة/01-glute-enlargement.png";
import trainingEnvHomeImg from "@/assets/training-env-home.png";
import trainingEnvGymImg from "@/assets/training-env-gym.png";
import femaleGoalWaistImg from "@/assets/content/home-goal-hero/بنات/خصر-أنحف-ومشدود/lkhaser.png";
import feminineTonedBody from "@/assets/content/home-goal-hero/بنات/جسم-متناسق-وأنثوي/jismmotanasq.png";
import femaleGoalFitImg from "@/assets/content/home-goal-hero/بنات/جسم-صحي-ورياضي/jismriyadi.png";
import femaleGoalChestImg from "@/assets/content/home-goal-hero/بنات/تحسين-شكل-الصدر/saderwadaher.png";
import revealGlutesBefore0 from "@/assets/quiz-reveal-glutes-before.jpg";
import revealGlutesBefore1 from "@/assets/quiz-reveal-glutes-before-1.jpg";
import revealGlutesBefore2 from "@/assets/quiz-reveal-glutes-before-2.jpg";
import revealGlutesBefore3 from "@/assets/quiz-reveal-glutes-before-3.jpg";
import revealGlutesBefore4 from "@/assets/quiz-reveal-glutes-before-4.jpg";
import revealGlutesAfter0 from "@/assets/quiz-reveal-glutes-after.jpg";
import revealGlutesAfter1 from "@/assets/quiz-reveal-glutes-after-1.jpg";
import revealGlutesAfter2 from "@/assets/quiz-reveal-glutes-after-2.jpg";
import revealGlutesAfter3 from "@/assets/quiz-reveal-glutes-after-3.jpg";
import revealGlutesAfter4 from "@/assets/quiz-reveal-glutes-after-4.jpg";
import pricingCompareBefore from "@/assets/سمير قبل.jpg";
import pricingCompareAfter from "@/assets/سمير بعد.jpg";
import pricingSnackCompare from "@/assets/سندويش المقارنة.png";
import {
  QUIZ_CHAT_STEPS,
  QuizChat,
  type QuizChatAppStep,
  type QuizChatContact,
  type QuizChatProps,
} from "@/components/quiz/QuizChat";
import { INJURY_OPTIONS } from "@/components/quiz/InjuriesScreen";

const REVEAL_GLUTES_BEFORE = [
  revealGlutesBefore0,
  revealGlutesBefore1,
  revealGlutesBefore2,
  revealGlutesBefore3,
  revealGlutesBefore4,
];
const REVEAL_GLUTES_AFTER = [
  revealGlutesAfter0,
  revealGlutesAfter1,
  revealGlutesAfter2,
  revealGlutesAfter3,
  revealGlutesAfter4,
];

export const Route = createFileRoute("/quiz")({
  validateSearch: (search: Record<string, unknown>) => ({
    step: typeof search.step === "string" ? search.step : undefined,
  }),
  head: () => ({
    meta: [
      { title: "ابدأ تقييمك المجاني — MAAKFIT" },
      { name: "description", content: "ابدأ تحليلك الشخصي المجاني للحصول على خطتك المخصصة." },
    ],
    links: [{ rel: "canonical", href: productionCanonicalUrl("/quiz") }],
  }),
  component: QuizPage,
});

const FONT = "'Tajawal', sans-serif";
type Step = "loading" | "gender" | "goals" | "femaleGoals" | "age" | "measure" | "activity" | "challenge" | "femaleChallenge" | "injuries" | "investment" | "bodyType" | "femaleBodyType" | "trainingEnvironment" | "trainingDays" | "trainingLevel" | "analysis" | "contact" | "congrats" | "reveal" | "verifyEmail" | "createPassword" | "profilePhoto" | "platformWelcome" | "trainingType" | "pricing" | "pricingDubai" | "offlinePackages" | "payment";

export function QuizPage() {
  const {
    step,
    phase,
    transitionTo,
    selectAndGo,
    goBack,
    replaceStep,
    gender,
    setGender,
    userName,
    setUserName,
    userEmail,
    setUserEmail,
    userPhone,
    setUserPhone,
    userCity,
    setUserCity,
    goalId,
    setGoalId,
    challengeId,
    setChallengeId,
    injuryIds,
    setInjuryIds,
    age,
    setAge,
    heightCm,
    setHeightCm,
    weightKg,
    setWeightKg,
    activityLevel,
    setActivityLevel,
    investment,
    setInvestment,
    bodyType,
    setBodyType,
    trainingEnvironment,
    setTrainingEnvironment,
    trainingDaysPerWeek,
    setTrainingDaysPerWeek,
    trainingLevel,
    setTrainingLevel,
    setUserLocation,
    selectedTierId,
    setSelectedTierId,
  } = useQuizProgress();

  useEffect(() => {
    if (step !== "profilePhoto" && step !== "platformWelcome") return;
    void (async () => {
      const { data } = await supabase.auth.getUser();
      if (userNeedsPasswordSetup(data.user)) replaceStep("createPassword");
    })();
  }, [step, replaceStep]);

  const quizAnswers: QuizAnswersInput = {
    gender,
    goalId,
    challengeId,
    injuryIds,
    age,
    heightCm,
    weightKg,
    activityLevel,
    investment,
    bodyType,
    trainingEnvironment,
    trainingDaysPerWeek,
    trainingLevel,
  };

  const totalSteps = QUIZ_PROGRESS_TOTAL;
  // Question steps run as one continuous chat with coach Hakim (no per-step page fades).
  const isChatStep = QUIZ_CHAT_STEPS.has(step);

  return (
    <div
      dir="rtl"
      lang="ar"
      className="fixed inset-0 w-full h-[100dvh] overflow-hidden md:flex md:justify-center md:bg-[#E8E4DE]"
    >
      <link
        rel="stylesheet"
        href="https://fonts.googleapis.com/css2?family=Tajawal:wght@400;500;700;800;900&family=Cairo:wght@700;800;900&display=swap"
      />
      <div
        style={{ fontFamily: FONT, backgroundColor: "#FAF8F5" }}
        className="relative h-full w-full overflow-hidden md:max-w-lg lg:max-w-xl md:shadow-2xl md:ring-1 md:ring-black/5"
      >
      {step !== "createPassword" && step !== "profilePhoto" && step !== "platformWelcome" && !isChatStep ? (
        <QuizLoginEntry />
      ) : null}
      {isChatStep ? (
        <QuizChat
          step={step as QuizChatAppStep}
          goToStep={(next) => replaceStep(next)}
          onFinish={() => selectAndGo("verifyEmail")}
          submitContact={async (contact) => {
            const saved = await saveQuizContact(quizAnswers, contact);
            setUserName(saved.fullName);
            setUserEmail(saved.email);
            setUserPhone(saved.phone);
            setUserCity("");
            setUserLocation("remote");
          }}
          answers={{
            gender,
            goalId,
            age,
            heightCm,
            weightKg,
            activityLevel,
            challengeId,
            injuryIds,
            investment,
            bodyType,
            trainingEnvironment,
            trainingDaysPerWeek,
            trainingLevel,
            userName,
          }}
          setters={{
            setGender,
            setGoalId,
            setAge,
            setHeightCm,
            setWeightKg,
            setActivityLevel,
            setChallengeId,
            setInjuryIds,
            setInvestment,
            setBodyType,
            setTrainingEnvironment,
            setTrainingDaysPerWeek,
            setTrainingLevel,
          }}
          options={getQuizChatOptions()}
        />
      ) : (
      <MotionStepView phase={phase}>
      {step === "loading" && <LoadingScreen onDone={() => transitionTo("gender")} />}
      {step === "gender" && (
        <GenderScreen
          onSelect={(g) =>
            selectAndGo(g === "male" ? "goals" : "femaleGoals", () => setGender(g))
          }
        />
      )}
      {step === "goals" && (
        <GoalsScreen
          onBack={() => goBack("gender")}
          onNext={() => replaceStep("age")}
          onSelect={(nextGoalId) => {
            setGender("male");
            setGoalId(nextGoalId);
          }}
        />
      )}
      {step === "femaleGoals" && (
        <FemaleGoalsScreen
          onBack={() => goBack("gender")}
          onNext={() => transitionTo("age")}
          onSelect={(nextGoalId) => {
            setGender("female");
            setGoalId(nextGoalId);
          }}
        />
      )}
      {step === "age" && (
        <AgeScreen
          onBack={() => goBack("gender")}
          onNext={(value) => selectAndGo("measure", () => setAge(value))}
          initialAge={age ?? 24}
          onAgeChange={setAge}
        />
      )}
      {step === "measure" && (
        <MeasureScreen
          gender={gender}
          onBack={() => goBack("age")}
          initialHeight={heightCm ?? 164}
          initialWeight={weightKg ?? 63}
          onHeightChange={setHeightCm}
          onWeightChange={setWeightKg}
          onNext={(height, weight) =>
            selectAndGo("activity", () => {
              setHeightCm(height);
              setWeightKg(weight);
            })
          }
        />
      )}
      {step === "activity" && (
        <ActivityScreen
          onBack={() => goBack("measure")}
          onNext={(value) =>
            selectAndGo(gender === "female" ? "femaleChallenge" : "challenge", () => setActivityLevel(value))
          }
        />
      )}
      {step === "challenge" && (
        <ChallengeScreen
          onBack={() => goBack("activity")}
          onNext={() => selectAndGo("injuries")}
          onSelect={setChallengeId}
        />
      )}
      {step === "femaleChallenge" && (
        <FemaleChallengeScreen
          onBack={() => goBack("activity")}
          onNext={() => selectAndGo("injuries")}
          onSelect={setChallengeId}
        />
      )}
      {step === "injuries" && (
        <InjuriesScreen
          initialValue={injuryIds as InjuryId[]}
          onBack={() => goBack(gender === "female" ? "femaleChallenge" : "challenge")}
          onNext={(value) => selectAndGo("investment", () => setInjuryIds(value))}
        />
      )}
      {step === "investment" && (
        <InvestmentScreen
          onBack={() => goBack("injuries")}
          onNext={(value) =>
            selectAndGo(gender === "female" ? "femaleBodyType" : "bodyType", () => setInvestment(value))
          }
        />
      )}
      {step === "bodyType" && (
        <BodyTypeScreen
          onBack={() => goBack("investment")}
          onNext={(value) => selectAndGo("trainingEnvironment", () => setBodyType(value))}
        />
      )}
      {step === "femaleBodyType" && (
        <FemaleBodyTypeScreen
          onBack={() => goBack("investment")}
          onNext={(value) => selectAndGo("trainingEnvironment", () => setBodyType(value))}
        />
      )}
      {step === "trainingEnvironment" && (
        <TrainingEnvironmentScreen
          initialValue={trainingEnvironment}
          onBack={() => goBack(gender === "female" ? "femaleBodyType" : "bodyType")}
          onNext={(value) => selectAndGo("analysis", () => setTrainingEnvironment(value))}
        />
      )}
      {step === "analysis" && (
        <AnalysisScreen
          onBack={() => goBack("trainingEnvironment")}
          onDone={() => transitionTo("contact")}
        />
      )}
      {step === "contact" && (
        <ContactScreen
          quizAnswers={quizAnswers}
          onBack={() => goBack("trainingEnvironment")}
          onDone={(name, email, isDubai, phone, city) =>
            selectAndGo("congrats", () => {
              setUserName(name);
              setUserEmail(email);
              setUserPhone(phone);
              setUserCity(city);
              setUserLocation(isDubai ? "dubai" : "remote");
            })
          }
        />
      )}
      {step === "congrats" && (
        <CongratsScreen name={userName} goalId={goalId} total={totalSteps} onNext={() => selectAndGo("verifyEmail")} />
      )}
      {step === "verifyEmail" && (
        <VerifyEmailScreen
          email={userEmail}
          name={userName}
          step="verifyEmail"
          onBack={() => goBack("congrats")}
          onVerified={() => selectAndGo("createPassword")}
          onEmailChange={setUserEmail}
        />
      )}
      {step === "createPassword" && (
        <CreatePasswordScreen
          name={userName}
          step="createPassword"
          onBack={() => goBack("verifyEmail")}
          onDone={() => selectAndGo("profilePhoto")}
        />
      )}
      {step === "profilePhoto" && (
        <ProfilePhotoScreen
          name={userName}
          step="profilePhoto"
          onBack={() => goBack("createPassword")}
          onDone={() => selectAndGo("platformWelcome")}
        />
      )}
      {step === "platformWelcome" && (
        <PlatformWelcomeScreen
          name={userName}
          step="platformWelcome"
          programTitle={goalId ? programTitleFromGoal(goalId) : undefined}
        />
      )}
      {(step === "pricing" ||
        step === "trainingType" ||
        step === "pricingDubai" ||
        step === "offlinePackages") && (
        <PricingScreen
          name={userName}
          total={totalSteps}
          onBack={() => goBack("congrats")}
          onSelectTier={(id) => transitionTo("payment", () => setSelectedTierId(id))}
        />
      )}
      {step === "payment" && (
        <PaymentScreen
          name={userName}
          tierId={selectedTierId}
          total={totalSteps}
          onBack={() => goBack("pricing")}
        />
      )}
      </MotionStepView>
      )}
      </div>
    </div>
  );
}


function LoadingScreen({ onDone }: { onDone: () => void }) {
  const steps = ["تحليل الأهداف", "تخصيص الأسئلة", "إعداد الخطة المناسبة"];
  const [done, setDone] = useState(0);

  useEffect(() => {
    const timers = [
      setTimeout(() => setDone(1), 500),
      setTimeout(() => setDone(2), 1050),
      setTimeout(() => setDone(3), 1600),
      setTimeout(onDone, 2100),
    ];
    return () => timers.forEach(clearTimeout);
  }, [onDone]);

  return (
    <div className="relative w-full h-full flex flex-col items-center justify-center px-8 text-center animate-[fadeIn_.4s_ease-out]">
      <div
        className="absolute inset-0 opacity-60"
        style={{
          background:
            "radial-gradient(ellipse at top, rgba(255,107,0,0.12), transparent 60%), radial-gradient(ellipse at bottom, rgba(255,107,0,0.08), transparent 60%)",
        }}
      />
      <div className="relative">
        <div className="absolute inset-0 rounded-full blur-2xl opacity-50" style={{ background: "#FF6B00" }} />
        <div
          className="relative grid place-items-center h-28 w-28 rounded-full shadow-[0_20px_60px_-15px_rgba(255,107,0,0.6)]"
          style={{ background: "linear-gradient(135deg,#FF8534,#FF6B00)" }}
        >
          <div
            className="absolute inset-0 rounded-full border-4 border-white/30 animate-[spin_2s_linear_infinite]"
            style={{ borderTopColor: "transparent", borderRightColor: "transparent" }}
          />
          <Dumbbell className="h-12 w-12 text-white" strokeWidth={2.4} />
        </div>
      </div>

      <h1 className="relative mt-10 text-2xl font-black text-neutral-900">جاري تجهيز تقييمك الشخصي</h1>
      <p className="relative mt-3 text-sm text-neutral-500 max-w-xs leading-loose">
        نقوم بتحليل بياناتك لإنشاء تجربة مخصصة بالكامل
      </p>

      <ul className="relative mt-10 space-y-3 w-full max-w-xs">
        {steps.map((s, i) => {
          const active = done > i;
          return (
            <li
              key={s}
              className={`flex items-center justify-end gap-3 rounded-2xl px-4 py-3 transition-all duration-500 ${
                active ? "bg-white shadow-[0_8px_24px_-12px_rgba(0,0,0,0.1)]" : "bg-white/40"
              }`}
              style={{ opacity: done >= i ? 1 : 0.4, transform: active ? "translateY(0)" : "translateY(4px)" }}
            >
              <span className="text-sm font-bold text-neutral-800">{s}</span>
              <span
                className={`grid h-6 w-6 place-items-center rounded-full transition-all ${active ? "scale-100" : "scale-90"}`}
                style={{ background: active ? "#FF6B00" : "#E5E5E5" }}
              >
                <Check className="h-3.5 w-3.5 text-white" strokeWidth={3.5} />
              </span>
            </li>
          );
        })}
      </ul>

      <style>{`@keyframes fadeIn{from{opacity:0}to{opacity:1}}`}</style>
    </div>
  );
}

function ProgressHeader({ step, onBack }: { step: string; onBack?: () => void }) {
  return <QuizProgressHeader step={step} onBack={onBack} />;
}

function GymBackdrop() {
  return (
    <>
      <div
        className="absolute inset-0"
        style={{
          backgroundImage: `url(${gymBg})`,
          backgroundSize: "cover",
          backgroundPosition: "center",
          opacity: 0.3,
        }}
      />
      <div
        className="absolute inset-0"
        style={{
          background:
            "linear-gradient(180deg,#FAF8F5 0%,rgba(250,248,245,0.75) 40%,rgba(250,248,245,0.9) 100%)",
        }}
      />
      {/* Decorative dots top-right */}
      <div className="absolute top-2 right-2 grid grid-cols-8 gap-1.5 opacity-30" style={{ direction: "ltr" }}>
        {Array.from({ length: 40 }).map((_, i) => (
          <span key={i} className="h-1 w-1 rounded-full" style={{ background: "#FF6B00" }} />
        ))}
      </div>
    </>
  );
}

function GenderScreen({ onSelect }: { onSelect: (gender: "male" | "female") => void }) {
  return (
    <div className="relative w-full h-full flex flex-col animate-[fadeIn_.5s_ease-out]">
      <GymBackdrop />
      <div className="relative flex flex-col h-full px-5 pt-3 pb-3">
        <ProgressHeader step="gender" />
        <div className="mt-5 text-center">
          <h1 className="text-2xl sm:text-3xl font-black text-neutral-900 leading-tight">
            لنبدأ رحلتك مع <span style={{ color: "#FF6B00" }}>MAAKFIT</span>
          </h1>
          <h2 className="mt-3 text-xl sm:text-2xl font-bold text-neutral-900 leading-snug">
            ما هو جنسك؟
          </h2>
          <p className="mt-2 text-sm text-neutral-500 leading-relaxed px-2">
            هذا يساعدنا على تخصيص تجربتك بشكل أفضل
          </p>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3 flex-1 min-h-0 items-start content-start">
          <GenderCard
            image={maleImg}
            label="ذكر"
            color="#3B82F6"
            tintFrom="#DDEAF8"
            tintTo="#F5F9FF"
            symbol="♂"
            enterVariant="male"
            enterDelay={120}
            onClick={() => onSelect("male")}
            features={[
              { Icon: Dumbbell, text: "بناء عضلات" },
              { Icon: Zap, text: "زيادة القوة" },
              { Icon: PersonStanding, text: "جسم رياضي" },
            ]}
          />
          <GenderCard
            image={femaleImg}
            label="أنثى"
            color="#EC4899"
            tintFrom="#FADCE8"
            tintTo="#FFF5F9"
            symbol="♀"
            enterVariant="female"
            enterDelay={260}
            onClick={() => onSelect("female")}
            features={[
              { Icon: Dumbbell, text: "شد الجسم" },
              { Icon: Flame, text: "خسارة الدهون" },
              { Icon: PersonStanding, text: "جسم متناسق" },
            ]}
          />
        </div>
        <div className="gender-footer-enter mt-3 rounded-2xl bg-white/70 backdrop-blur ring-1 ring-black/5 px-4 py-3 flex items-center justify-center gap-2">
          <span className="grid h-7 w-7 place-items-center rounded-lg" style={{ background: "#FF6B00" }}>
            <Lock className="h-3.5 w-3.5 text-white" />
          </span>
          <p className="text-[12px] text-neutral-700 font-medium">
            اختيارك يساعدني على بناء <span className="font-bold" style={{ color: "#FF6B00" }}>تجربة مناسبة</span> لك.
          </p>
        </div>
      </div>
      <style>{`
        @keyframes genderCardEnterMale {
          0% { opacity: 0; transform: translate(22px, 40px) scale(0.86); }
          55% { opacity: 1; transform: translate(0, -5px) scale(1.03); }
          100% { opacity: 1; transform: translate(0, 0) scale(1); }
        }
        @keyframes genderCardEnterFemale {
          0% { opacity: 0; transform: translate(-22px, 40px) scale(0.86); }
          55% { opacity: 1; transform: translate(0, -5px) scale(1.03); }
          100% { opacity: 1; transform: translate(0, 0) scale(1); }
        }
        @keyframes genderIconPop {
          0% { opacity: 0; transform: scale(0.35); }
          65% { transform: scale(1.14); }
          100% { opacity: 1; transform: scale(1); }
        }
        @keyframes genderImgReveal {
          from { opacity: 0; transform: translateY(18px) scale(0.94); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes genderFeatureSlide {
          from { opacity: 0; transform: translateX(10px); }
          to { opacity: 1; transform: translateX(0); }
        }
        @keyframes genderShimmerSweep {
          from { transform: translateX(-140%); }
          to { transform: translateX(240%); }
        }
        @keyframes genderFooterEnter {
          from { opacity: 0; transform: translateY(14px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .gender-card-enter-male {
          animation: genderCardEnterMale 0.75s cubic-bezier(0.22, 1.15, 0.36, 1) both;
        }
        .gender-card-enter-female {
          animation: genderCardEnterFemale 0.75s cubic-bezier(0.22, 1.15, 0.36, 1) both;
        }
        .gender-icon-pop {
          animation: genderIconPop 0.55s cubic-bezier(0.34, 1.4, 0.44, 1) both;
        }
        .gender-img-reveal {
          animation: genderImgReveal 0.6s cubic-bezier(0.22, 1, 0.36, 1) both;
        }
        .gender-feature-enter {
          animation: genderFeatureSlide 0.45s cubic-bezier(0.22, 1, 0.36, 1) both;
        }
        .gender-card-shimmer-sweep {
          animation: genderShimmerSweep 0.85s ease-out both;
        }
        .gender-footer-enter {
          animation: genderFooterEnter 0.55s ease-out 0.55s both;
        }
        .gender-card-interactive {
          transition: transform 0.35s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.35s ease;
        }
        .gender-card-interactive:hover {
          transform: translateY(-4px) scale(1.02);
          box-shadow: 0 20px 44px -18px rgba(15, 23, 42, 0.28);
        }
        .gender-card-interactive:active {
          transform: translateY(-1px) scale(0.98);
        }
        @keyframes genderBorderOrbit {
          to { transform: rotate(360deg); }
        }
        .gender-card-border-orbit {
          animation: genderBorderOrbit 3.8s linear infinite;
        }
        .gender-card-border-orbit-female {
          animation: genderBorderOrbit 4.6s linear infinite reverse;
        }
      `}</style>
    </div>
  );
}

type Feature = { Icon: typeof Dumbbell; text: string };

function GenderCard({
  image, label, color, tintFrom, tintTo, symbol, features, onClick,
  enterVariant = "male",
  enterDelay = 0,
}: {
  image: string; label: string; color: string; tintFrom: string; tintTo: string;
  symbol: string; features: Feature[]; onClick?: () => void;
  enterVariant?: "male" | "female";
  enterDelay?: number;
}) {
  const enterClass =
    enterVariant === "male" ? "gender-card-enter-male" : "gender-card-enter-female";

  const borderOrbitClass =
    enterVariant === "male" ? "gender-card-border-orbit" : "gender-card-border-orbit-female";

  return (
    <div className="gender-card-wrap relative w-full overflow-hidden rounded-[24px] p-[2px]">
      <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-[24px]" aria-hidden>
        <div
          className={`${borderOrbitClass} absolute left-1/2 top-1/2 h-[200%] w-[200%] -translate-x-1/2 -translate-y-1/2`}
          style={{
            background: `conic-gradient(from 0deg, transparent 0deg, transparent 73%, ${color} 81%, rgba(255,255,255,0.95) 86%, transparent 94%)`,
            animationDelay: `${enterDelay}ms`,
          }}
        />
      </div>
      <button
      onClick={onClick}
      className={[
        "gender-card-interactive relative z-10 flex min-h-0 w-full flex-col overflow-hidden rounded-[22px] bg-white text-right shadow-[0_8px_24px_-12px_rgba(15,23,42,0.12)] ring-1 ring-black/[0.05]",
        enterClass,
      ].join(" ")}
      style={{ animationDelay: `${enterDelay}ms` }}
    >
      <span
        className="pointer-events-none absolute inset-0 z-20 overflow-hidden rounded-[22px]"
        aria-hidden
      >
        <span
          className="gender-card-shimmer-sweep absolute inset-y-[-10%] left-0 h-[120%] w-1/2 bg-gradient-to-r from-transparent via-white/45 to-transparent"
          style={{ animationDelay: `${enterDelay + 320}ms` }}
        />
      </span>

      <div
        className="relative flex flex-col items-center overflow-hidden px-2 pt-3 pb-0"
        style={{ background: `linear-gradient(180deg, ${tintFrom} 0%, ${tintTo} 70%, #ffffff 100%)` }}
      >
        <div
          aria-hidden
          className="pointer-events-none absolute -left-4 top-6 h-20 w-20 rounded-full opacity-30 blur-md"
          style={{ background: color }}
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -right-3 bottom-8 h-24 w-24 rounded-full opacity-20 blur-lg"
          style={{ background: color }}
        />

        <div
          className="gender-icon-pop relative z-10 grid h-10 w-10 place-items-center rounded-full shadow-[0_6px_16px_-4px_rgba(15,23,42,0.18)]"
          style={{ background: color, animationDelay: `${enterDelay + 220}ms` }}
        >
          <span className="text-[17px] font-black leading-none text-white">{symbol}</span>
        </div>
        <p className="relative z-10 mt-2 text-[15px] font-black" style={{ color }}>{label}</p>
        <div className="relative z-10 mt-1 h-[2px] w-9 rounded-full" style={{ background: color }} />

        <img
          src={image}
          alt={label}
          loading="lazy"
          className="gender-img-reveal relative z-10 mt-1 h-[min(58vw,395px)] w-full object-contain object-bottom"
          style={{ animationDelay: `${enterDelay + 380}ms` }}
        />
      </div>

      <div className="relative z-10 -mt-2 rounded-t-[16px] bg-white px-2.5 pt-2 pb-2">
        <ul className="space-y-1.5">
          {features.map((f, i) => (
            <li
              key={f.text}
              className="gender-feature-enter flex items-center justify-end gap-2 text-[11px] font-semibold text-neutral-800"
              style={{ animationDelay: `${enterDelay + 520 + i * 90}ms` }}
            >
              <span>{f.text}</span>
              <span
                className="grid h-7 w-7 shrink-0 place-items-center rounded-full"
                style={{ background: `${color}1A`, color }}
              >
                <f.Icon className="h-3.5 w-3.5" strokeWidth={2.5} />
              </span>
            </li>
          ))}
        </ul>
      </div>
    </button>
    </div>
  );
}

/* ===================== GOALS SCREEN ===================== */

type ImageOption = { id: string; label: string; image: string };

function QuizImageOptionCard({
  label,
  image,
  active,
  index,
  onClick,
  imageWrapClassName = "relative h-[min(38vw,148px)] w-full overflow-hidden",
  imageClassName = "h-full w-full object-cover",
}: {
  label: string;
  image: string;
  active: boolean;
  index: number;
  onClick: () => void;
  imageWrapClassName?: string;
  imageClassName?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="relative flex min-h-0 flex-col overflow-hidden rounded-[18px] bg-white text-center transition-all active:scale-[0.98]"
      style={{
        border: active ? "2px solid #FF6B00" : "2px solid transparent",
        boxShadow: active
          ? "0 12px 28px -10px rgba(255,107,0,0.28)"
          : "0 8px 20px -12px rgba(0,0,0,0.1)",
        animation: `fadeUp .5s ease-out ${index * 70}ms both`,
      }}
    >
      <div className={imageWrapClassName}>
        <img src={image} alt={label} loading="lazy" className={imageClassName} />
      </div>
      <div className="flex shrink-0 items-center justify-center px-1.5 py-0.5 min-h-[26px] text-center">
        <p
          className="text-[11px] font-black leading-tight"
          style={{ color: active ? "#FF6B00" : "#1F1F1F" }}
        >
          {label}
        </p>
      </div>
    </button>
  );
}

const GOALS: ImageOption[] = [
  { id: "fat", label: "خسارة الدهون", image: goalFatImg },
  { id: "muscle", label: "بناء العضلات", image: goalMuscleImg },
  { id: "fitness", label: "تحسين اللياقة والطاقة", image: goalFitnessImg },
  { id: "athletic", label: "جسم رياضي ومتناسق", image: goalAthleticImg },
  { id: "shape", label: "تغيير شكل الجسم", image: goalShapeImg },
  { id: "gain", label: "زيادة وزن صحي", image: goalGainImg },
];

function MaleGoalPopCard({
  label,
  sub,
  image,
  active,
  index,
  presentationClassName,
  onClick,
}: {
  label: string;
  sub?: string;
  image: string;
  active: boolean;
  index: number;
  presentationClassName?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`male-goal-pop${presentationClassName ? ` ${presentationClassName}` : ""}${active ? " is-active" : ""}`}
      style={{ animation: `fadeUp .5s ease-out ${index * 70}ms both` }}
    >
      <span
        className="male-goal-pop__figure"
        aria-hidden
        style={{ ["--goal-img" as string]: `url("${image}")` }}
      >
        <img src={image} alt="" />
        <span className="male-goal-pop__scanner" />
      </span>
      <span className="male-goal-pop__label">
        {label}
        {sub ? <span className="male-goal-pop__sub">{sub}</span> : null}
      </span>
    </button>
  );
}

const MALE_GOAL_LEAVE_MS = 280;

function GoalsScreen({ onBack, onNext, onSelect }: { onBack: () => void; onNext: () => void; onSelect?: (id: string) => void }) {
  const [selected, setSelected] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    if (!leaving || !selected) return;
    onSelect?.(selected);
    const t = setTimeout(onNext, MALE_GOAL_LEAVE_MS);
    return () => clearTimeout(t);
  }, [leaving, selected, onNext, onSelect]);

  return (
    <div className={`male-goal-pop-screen relative w-full h-full flex flex-col animate-[fadeIn_.5s_ease-out]${leaving ? " is-leaving" : ""}`}>
      <GymBackdrop />

      <div className="relative flex flex-col h-full px-5 pt-3 pb-3">
        <ProgressHeader step="goals" onBack={onBack} />

        {/* Hero */}
        <div className="male-goal-pop-hero mt-4 text-center">
          <p className="text-xl font-black" style={{ color: "#FF6B00" }}>
            ممتاز <span className="inline-block align-middle">🤩</span>
          </p>
          <h1 className="mt-1 text-[26px] font-black text-neutral-900 leading-tight">
            ما هو هدفك الأساسي؟
          </h1>
          <p className="mt-2 text-[13px] text-neutral-500 leading-relaxed px-6">
            اختر الهدف الأقرب لك وسأخصص خطتك بناءً عليه.
          </p>
        </div>

        {/* Grid */}
        <div className="male-goal-pop-grid mt-1 grid grid-cols-2 gap-x-2 gap-y-2 flex-1 min-h-0 content-start overflow-y-auto overflow-x-hidden pt-2 pb-3">
          {GOALS.map((g, i) => (
            <MaleGoalPopCard
              key={g.id}
              label={g.label}
              image={g.image}
              active={selected === g.id}
              index={i}
              onClick={() => {
                if (leaving) return;
                triggerSelectionHaptic();
                setSelected(g.id);
                setLeaving(true);
              }}
            />
          ))}
        </div>

        {/* Bottom badge */}
        <div className="male-goal-pop-badge mt-3 mx-auto rounded-full bg-white/80 backdrop-blur ring-1 ring-black/5 px-5 py-3 flex items-center justify-center gap-2 shadow-[0_8px_20px_-12px_rgba(0,0,0,0.1)]">
          <span className="text-base">🎯</span>
          <p className="text-[13px] font-bold text-neutral-800">كل هدف يحتاج خطة مختلفة</p>
        </div>
      </div>

      <style>{`
        @keyframes fadeIn{from{opacity:0}to{opacity:1}}
        @keyframes fadeUp{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:translateY(0)}}
      `}</style>
    </div>
  );
}

/* ===================== FEMALE GOALS SCREEN ===================== */

function FeminineBackdrop() {
  return (
    <>
      <div className="absolute inset-0" style={{ background: "linear-gradient(180deg, #FFF8F5 0%, #FFF0EC 50%, #FDF0EB 100%)" }} />
      <div className="absolute -left-16 top-1/4 w-60 h-72 rounded-full blur-3xl opacity-40" style={{ background: "#FFB5A7" }} />
      <div className="absolute -right-20 top-1/3 w-56 h-64 rounded-full blur-3xl opacity-30" style={{ background: "#FFD4C4" }} />
      <div className="absolute left-1/4 bottom-0 w-48 h-48 rounded-full blur-3xl opacity-25" style={{ background: "#FFC4B0" }} />
      <div className="absolute top-2 right-2 grid grid-cols-8 gap-1.5 opacity-20" style={{ direction: "ltr" }}>
        {Array.from({ length: 40 }).map((_, i) => (
          <span key={i} className="h-1 w-1 rounded-full" style={{ background: "#FF6B00" }} />
        ))}
      </div>
    </>
  );
}

function PeachIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className}>
      <defs>
        <radialGradient id="peachGrad" cx="30%" cy="30%">
          <stop offset="0%" stopColor="#FFBCA8" />
          <stop offset="100%" stopColor="#FF9E7D" />
        </radialGradient>
      </defs>
      <circle cx="24" cy="27" r="14" fill="url(#peachGrad)" />
      <path d="M24 13 Q24 27 24 41" stroke="#E07050" strokeWidth="1.5" />
      <path d="M24 13 Q20 7 15 9" stroke="#7CB342" strokeWidth="2" strokeLinecap="round" fill="none" />
    </svg>
  );
}

function WaistIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className}>
      <path d="M17 10 L31 10 L27 24 L31 38 L17 38 L21 24 Z" fill="#FFAB99" />
      <path d="M8 24 L18 24 M14 20 L18 24 L14 28" stroke="#FF6B00" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M30 24 L40 24 M34 20 L30 24 L34 28" stroke="#FF6B00" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function FemaleBodyIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className}>
      <path d="M24 8 C27 8 29 11 29 13 C29 15 27 17 26 18 L30 38 L18 38 L22 18 C21 17 19 15 19 13 C19 11 21 8 24 8Z" fill="#FFAB99" />
      <path d="M12 14 L13 17 L16 18 L13 19 L12 22 L11 19 L8 18 L11 17 Z" fill="#FFB74D" />
      <path d="M36 12 L37 15 L40 16 L37 17 L36 20 L35 17 L32 16 L35 15 Z" fill="#FFB74D" />
    </svg>
  );
}

function TorsoIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className}>
      <path d="M18 10 L30 10 L28 20 L30 36 L18 36 L20 20 Z" fill="#FFAB99" />
      <path d="M10 32 L10 22 M8 26 L10 22 L12 26" stroke="#FF6B00" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M38 32 L38 22 M36 26 L38 22 L40 26" stroke="#FF6B00" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const FEMALE_GOALS: Array<ImageOption & { presentationClassName?: string }> = [
  {
    id: "fat",
    label: "خسارة الدهون",
    image: femaleGoalFatImg,
    presentationClassName: "female-goal-card",
  },
  {
    id: "glutes",
    label: "تكبير المؤخرة",
    image: gluteGrowth,
    presentationClassName: "female-goal-card",
  },
  {
    id: "waist",
    label: "خصر أنحف ومشدود",
    image: femaleGoalWaistImg,
    presentationClassName: "female-goal-card",
  },
  {
    id: "body",
    label: "شد وتناسق الجزء السفلي",
    image: feminineTonedBody,
    presentationClassName: "female-goal-card",
  },
  {
    id: "fit",
    label: "تحسين القوام وشكل الجسم",
    image: femaleGoalFitImg,
    presentationClassName: "female-goal-card",
  },
  {
    id: "tone",
    label: "تحسين شكل الصدر والظهر",
    image: femaleGoalChestImg,
    presentationClassName: "female-goal-card",
  },
];

function FemaleGoalsScreen({ onBack, onNext, onSelect }: { onBack: () => void; onNext: () => void; onSelect?: (id: string) => void }) {
  const [selected, setSelected] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    if (!leaving || !selected) return;
    onSelect?.(selected);
    const t = setTimeout(onNext, MALE_GOAL_LEAVE_MS);
    return () => clearTimeout(t);
  }, [leaving, selected, onNext, onSelect]);



  return (
    <div className={`male-goal-pop-screen relative w-full h-full flex flex-col animate-[fadeIn_.5s_ease-out]${leaving ? " is-leaving" : ""}`}>
      <FeminineBackdrop />
      <div className="relative flex flex-col h-full px-5 pt-3 pb-3">
        <ProgressHeader step="femaleGoals" onBack={onBack} />

        {/* Hero */}
        <div className="male-goal-pop-hero mt-3 text-center">
          <p className="text-lg font-black" style={{ color: "#FF6B00" }}>
            ممتاز <span className="inline-block align-middle">✨</span>
          </p>
          <h1 className="mt-1 text-[24px] font-black text-neutral-900 leading-tight">
            ما هو هدفك الأساسي؟
          </h1>
          <p className="mt-2 text-[12px] text-neutral-500 leading-relaxed px-4">
            اختاري الهدف الأقرب لك وسأخصص خطتك بناء عليه.
          </p>
        </div>

        {/* Grid */}
        <div className="male-goal-pop-grid mt-1 grid grid-cols-2 gap-x-2 gap-y-2 flex-1 min-h-0 content-start overflow-y-auto overflow-x-hidden pt-2 pb-3">
          {FEMALE_GOALS.map((g, i) => (
            <MaleGoalPopCard
              key={g.id}
              label={g.label}
              image={g.image}
              active={selected === g.id}
              index={i}
              presentationClassName={g.presentationClassName}
              onClick={() => {
                if (leaving) return;
                triggerSelectionHaptic();
                setSelected(g.id);
                setLeaving(true);
              }}
            />
          ))}
        </div>

        {/* Bottom badge */}
        <div className="male-goal-pop-badge mt-3 mx-auto rounded-full bg-white/80 backdrop-blur ring-1 ring-black/5 px-5 py-3 flex items-center justify-center gap-2 shadow-[0_8px_20px_-12px_rgba(0,0,0,0.1)]">
          <span className="grid h-7 w-7 place-items-center rounded-lg" style={{ background: "#FF6B00" }}>
            <Lock className="h-3.5 w-3.5 text-white" strokeWidth={2.5} />
          </span>
          <p className="text-[12px] font-bold text-neutral-800">كل هدف يحتاج خطة مختلفة</p>
        </div>
      </div>

      <style>{`
        @keyframes fadeIn{from{opacity:0}to{opacity:1}}
        @keyframes fadeUp{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:translateY(0)}}
      `}</style>
    </div>
  );
}

/* ===================== AGE SCREEN ===================== */

const AGES = Array.from({ length: 80 - 14 + 1 }, (_, i) => 14 + i);
const ITEM_H = 56;

function AgeScreen({
  onBack,
  onNext,
  initialAge = 24,
  onAgeChange,
}: {
  onBack: () => void;
  onNext: (age: number) => void;
  initialAge?: number;
  onAgeChange?: (age: number) => void;
}) {
  const [age, setAge] = useState(initialAge);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const snapTimer = useRef<number | null>(null);

  useEffect(() => {
    onAgeChange?.(age);
  }, [age, onAgeChange]);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollTop = (initialAge - 14) * ITEM_H;
  }, [initialAge]);

  const onScroll = () => {
    const el = scrollerRef.current;
    if (!el) return;
    const idx = Math.round(el.scrollTop / ITEM_H);
    const next = AGES[Math.max(0, Math.min(AGES.length - 1, idx))];
    if (next !== age) setAge(next);
    if (snapTimer.current) window.clearTimeout(snapTimer.current);
    snapTimer.current = window.setTimeout(() => {
      el.scrollTo({ top: idx * ITEM_H, behavior: "smooth" });
    }, 90);
  };

  return (
    <div className="relative w-full h-full flex flex-col">
      <GymBackdrop />
      <div className="relative flex flex-col h-full px-5 pt-3 pb-3 animate-[fadeIn_.5s_ease-out]">
        <ProgressHeader step="age" onBack={onBack} />

        {/* Hero */}
        <div className="mt-3 text-center">
          <div className="flex items-center justify-center gap-2">
            <Sparkles className="h-5 w-5" style={{ color: "#FFB547", fill: "#FFB547" }} />
            <p className="text-2xl font-black" style={{ color: "#FF6B00" }}>رائع</p>
          </div>
          <h1 className="mt-2 text-[24px] font-black text-neutral-900 leading-tight">
            ما هو عمرك الحالي؟
          </h1>
          <p className="mt-2 text-[12.5px] text-neutral-500 leading-relaxed px-6">
            اختر عمرك للحصول على خطة مناسبة لمرحلتك.
          </p>
        </div>

        {/* Picker card */}
        <div className="relative mt-8 mx-1 flex-1 min-h-0 flex flex-col">
          <div
            className="relative rounded-[28px] bg-white/85 backdrop-blur-sm ring-1 ring-black/5 flex-1 min-h-0"
            style={{ boxShadow: "0 20px 50px -25px rgba(255,107,0,0.25), 0 10px 30px -15px rgba(0,0,0,0.08)" }}
          >
            {/* floating calendar badge */}
            <div className="absolute -top-6 left-1/2 -translate-x-1/2 z-30 grid h-12 w-12 place-items-center rounded-full bg-white ring-1 ring-black/5"
              style={{ boxShadow: "0 8px 20px -8px rgba(255,107,0,0.4)" }}>
              <Calendar className="h-5 w-5" style={{ color: "#FF6B00" }} strokeWidth={2.4} />
            </div>

            {/* Wheel — the selected value is rendered as one centered RTL-safe label. */}
            <div className="relative h-full overflow-hidden rounded-[28px]">
              <div
                className="pointer-events-none absolute inset-x-4 top-1/2 z-10 flex -translate-y-1/2 items-center justify-center"
                style={{ height: ITEM_H }}
              >
                <div className="absolute inset-x-0 top-0 h-px" style={{ background: "rgba(255,107,0,0.35)" }} />
                <div className="absolute inset-x-0 bottom-0 h-px" style={{ background: "rgba(255,107,0,0.35)" }} />
                <div
                  className="flex items-baseline justify-center gap-2 leading-none"
                  aria-live="polite"
                  aria-label={`${age} سنة`}
                >
                  <span dir="ltr" className="text-[32px] font-black text-neutral-950">{age}</span>
                  <span className="text-base font-bold text-neutral-500">سنة</span>
                </div>
              </div>

              <div className="pointer-events-none absolute inset-x-0 top-0 z-20 h-1/3"
                style={{ background: "linear-gradient(180deg,rgba(255,255,255,0.95),rgba(255,255,255,0))" }} />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-1/3"
                style={{ background: "linear-gradient(0deg,rgba(255,255,255,0.95),rgba(255,255,255,0))" }} />

              <div
                ref={scrollerRef}
                onScroll={onScroll}
                className="h-full overflow-y-scroll scrollbar-none"
                style={{
                  scrollSnapType: "y mandatory",
                  WebkitOverflowScrolling: "touch",
                  paddingTop: `calc(50% - ${ITEM_H / 2}px)`,
                  paddingBottom: `calc(50% - ${ITEM_H / 2}px)`,
                }}
              >
                {AGES.map((n) => {
                  const dist = Math.abs(n - age);
                  const active = n === age;
                  const opacity = active ? 1 : Math.max(0.15, 1 - dist * 0.28);
                  const scale = active ? 1 : Math.max(0.75, 1 - dist * 0.08);
                  return (
                    <div
                      key={n}
                      style={{
                        height: ITEM_H,
                        scrollSnapAlign: "center",
                        opacity,
                        transform: `scale(${scale})`,
                        transition: "opacity .2s, transform .2s, color .2s",
                        color: active ? "transparent" : "#9CA3AF",
                        fontWeight: active ? 900 : 600,
                        fontSize: active ? 32 : 24,
                      }}
                      className="flex items-center justify-center leading-none"
                      aria-current={active ? "true" : undefined}
                    >
                      {n}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Info card */}
        <div className="mt-4 rounded-3xl bg-white/70 backdrop-blur ring-1 ring-black/5 px-4 py-3 flex items-center gap-3"
          style={{ boxShadow: "0 8px 20px -12px rgba(0,0,0,0.08)" }}>
          <span className="grid h-11 w-11 place-items-center rounded-full bg-white shrink-0"
            style={{ boxShadow: "0 6px 14px -6px rgba(255,107,0,0.4)" }}>
            <Heart className="h-5 w-5" style={{ color: "#FF6B00" }} strokeWidth={2.4} />
          </span>
          <div className="flex-1 text-right">
            <p className="text-[13px] font-extrabold" style={{ color: "#FF6B00" }}>العمر مجرد رقم...</p>
            <p className="text-[12px] text-neutral-700 font-medium mt-0.5">الالتزام هو ما يصنع الفارق الحقيقي 💪</p>
          </div>
        </div>

        {/* CTA */}
        <button
          onClick={() => onNext(age)}
          className="mt-3 w-full rounded-full py-4 text-white text-base font-black flex items-center justify-center gap-3 active:scale-[0.98] transition-transform"
          style={{
            background: "linear-gradient(180deg,#FF8534,#FF6B00)",
            boxShadow: "0 14px 30px -10px rgba(255,107,0,0.55), 0 0 0 6px rgba(255,107,0,0.08)",
          }}
        >
          <span>متابعة</span>
          <ArrowLeft className="h-5 w-5" strokeWidth={2.6} />
        </button>

        <div className="mt-2 flex items-center justify-center gap-2 text-[11.5px] text-neutral-500">
          <Lock className="h-3.5 w-3.5" style={{ color: "#FF6B00" }} />
          <span>معلوماتك تبقى خاصة وآمنة</span>
        </div>
      </div>

      <style>{`
        @keyframes fadeIn{from{opacity:0}to{opacity:1}}
        .scrollbar-none::-webkit-scrollbar{display:none}
        .scrollbar-none{scrollbar-width:none;-ms-overflow-style:none}
      `}</style>
    </div>
  );
}

/* ===================== MEASURE SCREEN ===================== */

const ITEM_W = 88;

function HorizontalWheel({
  min, max, value, unit, onChange,
}: { min: number; max: number; value: number; unit: string; onChange: (v: number) => void }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const snap = useRef<number | null>(null);
  const values = Array.from({ length: max - min + 1 }, (_, i) => min + i);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.scrollLeft = (value - min) * ITEM_W;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const scrollToValue = (next: number) => {
    const el = ref.current;
    if (!el) return;
    el.scrollTo({ left: (next - min) * ITEM_W, behavior: "smooth" });
  };

  const stepBy = (delta: number) => {
    const next = Math.max(min, Math.min(max, value + delta));
    if (next === value) return;
    triggerSelectionHaptic();
    onChange(next);
    scrollToValue(next);
  };

  const handle = () => {
    const el = ref.current;
    if (!el) return;
    const idx = Math.round(el.scrollLeft / ITEM_W);
    const v = values[Math.max(0, Math.min(values.length - 1, idx))];
    if (v !== value) onChange(v);
    if (snap.current) window.clearTimeout(snap.current);
    snap.current = window.setTimeout(() => {
      el.scrollTo({ left: idx * ITEM_W, behavior: "smooth" });
    }, 90);
  };

  return (
    <div className="relative h-[88px]" dir="ltr">
      {/* center underline accents */}
      <div className="pointer-events-none absolute left-1/2 -translate-x-1/2 bottom-2 z-10 flex flex-col items-center gap-1" style={{ width: ITEM_W }}>
        <div className="h-[2px] w-12 rounded-full" style={{ background: "#FF6B00" }} />
      </div>
      <div className="pointer-events-none absolute left-1/2 -translate-x-1/2 top-0 z-10" style={{ width: ITEM_W }}>
        <div className="h-[2px] w-full rounded-full" style={{ background: "rgba(255,107,0,0.6)" }} />
      </div>
      {/* fades */}
      <div className="pointer-events-none absolute inset-y-0 left-0 w-16 z-20" style={{ background: "linear-gradient(90deg,#fff,rgba(255,255,255,0))" }} />
      <div className="pointer-events-none absolute inset-y-0 right-0 w-16 z-20" style={{ background: "linear-gradient(270deg,#fff,rgba(255,255,255,0))" }} />

      <button
        type="button"
        aria-label="إنقاص القيمة"
        disabled={value <= min}
        onClick={() => stepBy(-1)}
        className="absolute left-0 top-1/2 z-30 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-white/95 ring-1 ring-black/5 disabled:opacity-25"
        style={{ boxShadow: "0 6px 14px -8px rgba(0,0,0,0.28)" }}
      >
        <ChevronLeft className="h-5 w-5 text-neutral-900" strokeWidth={2.8} />
      </button>
      <button
        type="button"
        aria-label="زيادة القيمة"
        disabled={value >= max}
        onClick={() => stepBy(1)}
        className="absolute right-0 top-1/2 z-30 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-white/95 ring-1 ring-black/5 disabled:opacity-25"
        style={{ boxShadow: "0 6px 14px -8px rgba(0,0,0,0.28)" }}
      >
        <ChevronRight className="h-5 w-5 text-neutral-900" strokeWidth={2.8} />
      </button>

      <div
        ref={ref}
        onScroll={handle}
        className="h-full overflow-x-scroll scrollbar-none flex items-center"
        style={{ scrollSnapType: "x mandatory", WebkitOverflowScrolling: "touch", paddingLeft: `calc(50% - ${ITEM_W / 2}px)`, paddingRight: `calc(50% - ${ITEM_W / 2}px)` }}
      >
        {values.map((n) => {
          const dist = Math.abs(n - value);
          const active = n === value;
          const opacity = active ? 1 : Math.max(0.2, 1 - dist * 0.25);
          const scale = active ? 1 : Math.max(0.7, 1 - dist * 0.1);
          return (
            <div
              key={n}
              style={{
                width: ITEM_W,
                scrollSnapAlign: "center",
                opacity,
                transform: `scale(${scale})`,
                transition: "opacity .2s, transform .2s",
              }}
              className="shrink-0 flex flex-col items-center justify-center"
            >
              <span style={{
                color: active ? "#FF6B00" : "#9CA3AF",
                fontWeight: active ? 900 : 600,
                fontSize: active ? 34 : 22,
                lineHeight: 1,
              }}>{n}</span>
              {active && (
                <span className="mt-1 text-[12px] font-bold" style={{ color: "#FF6B00" }}>{unit}</span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function MeasureScreen({
  gender,
  onBack,
  onNext,
  initialHeight = 164,
  initialWeight = 63,
  onHeightChange,
  onWeightChange,
}: {
  gender?: "male" | "female" | null;
  onBack: () => void;
  onNext: (height: number, weight: number) => void;
  initialHeight?: number;
  initialWeight?: number;
  onHeightChange?: (height: number) => void;
  onWeightChange?: (weight: number) => void;
}) {
  const [height, setHeight] = useState(initialHeight);
  const [weight, setWeight] = useState(initialWeight);
  const measureCopy = quizMeasureCopy(gender);

  useEffect(() => {
    onHeightChange?.(height);
  }, [height, onHeightChange]);

  useEffect(() => {
    onWeightChange?.(weight);
  }, [weight, onWeightChange]);

  return (
    <div className="relative w-full h-full flex flex-col animate-[fadeIn_.5s_ease-out]">
      <GymBackdrop />
      <div className="relative flex flex-col h-full px-5 pt-3 pb-3">
        <ProgressHeader step="measure" onBack={onBack} />

        {/* Hero */}
        <div className="mt-2 text-center">
          <div className="flex items-center justify-center gap-2">
            <span className="text-xl">📏</span>
            <p className="text-xl font-black" style={{ color: "#FF6B00" }}>ممتاز</p>
          </div>
          <h1 className="mt-1 text-[22px] font-black text-neutral-900 leading-tight">
            {measureCopy.title}
          </h1>
          <p className="mt-1.5 text-[12px] text-neutral-500 leading-relaxed px-6">
            {measureCopy.subtitle}
          </p>
        </div>

        {/* Cards */}
        <div className="flex-1 min-h-0 flex flex-col justify-center gap-5 mt-6">
          <MeasureCard
            icon={<Ruler className="h-5 w-5" style={{ color: "#FF6B00" }} strokeWidth={2.4} />}
            label="الطول (سم)"
          >
            <HorizontalWheel min={130} max={230} value={height} unit="سم" onChange={setHeight} />
          </MeasureCard>

          <MeasureCard
            icon={<Scale className="h-5 w-5" style={{ color: "#FF6B00" }} strokeWidth={2.4} />}
            label="الوزن (كجم)"
          >
            <HorizontalWheel min={35} max={250} value={weight} unit="كجم" onChange={setWeight} />
          </MeasureCard>
        </div>

        {/* Tip */}
        <div className="mt-4 rounded-3xl bg-white/70 backdrop-blur ring-1 ring-black/5 px-4 py-3 flex items-center gap-3"
          style={{ boxShadow: "0 8px 20px -12px rgba(0,0,0,0.08)" }}>
          <span className="grid h-11 w-11 place-items-center rounded-full bg-white shrink-0"
            style={{ boxShadow: "0 6px 14px -6px rgba(255,107,0,0.4)" }}>
            <Lightbulb className="h-5 w-5" style={{ color: "#FF6B00" }} strokeWidth={2.4} />
          </span>
          <div className="flex-1 text-right">
            <p className="text-[13px] font-extrabold" style={{ color: "#FF6B00" }}>نصيحة مهمة</p>
            <p className="text-[11.5px] text-neutral-700 font-medium mt-0.5 leading-relaxed">
              كلما كانت المعلومات دقيقة، كانت خطتك أكثر فعالية ونتائجك أسرع.
            </p>
          </div>
        </div>

        {/* CTA */}
        <button
          onClick={() => onNext(height, weight)}
          className="mt-3 w-full rounded-full py-4 text-white text-base font-black flex items-center justify-center gap-3 active:scale-[0.98] transition-transform"
          style={{
            background: "linear-gradient(180deg,#FF8534,#FF6B00)",
            boxShadow: "0 14px 30px -10px rgba(255,107,0,0.55), 0 0 0 6px rgba(255,107,0,0.08)",
          }}
        >
          <span>متابعة</span>
          <ArrowLeft className="h-5 w-5" strokeWidth={2.6} />
        </button>

        <div className="mt-2 flex items-center justify-center gap-2 text-[11.5px] text-neutral-500">
          <Lock className="h-3.5 w-3.5" style={{ color: "#FF6B00" }} />
          <span>معلوماتك تبقى خاصة وآمنة</span>
        </div>
      </div>

      <style>{`
        @keyframes fadeIn{from{opacity:0}to{opacity:1}}
        .scrollbar-none::-webkit-scrollbar{display:none}
        .scrollbar-none{scrollbar-width:none;-ms-overflow-style:none}
      `}</style>
    </div>
  );
}

function MeasureCard({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <div className="relative">
      <div className="absolute -top-5 left-1/2 -translate-x-1/2 z-10 grid h-11 w-11 place-items-center rounded-full bg-white ring-1 ring-black/5"
        style={{ boxShadow: "0 6px 16px -6px rgba(255,107,0,0.4)" }}>
        {icon}
      </div>
      <div className="rounded-[28px] bg-white/90 backdrop-blur-sm ring-1 ring-black/5 pt-7 pb-3 px-2"
        style={{ boxShadow: "0 18px 40px -25px rgba(255,107,0,0.25), 0 8px 24px -15px rgba(0,0,0,0.08)" }}>
        <p className="text-center text-[13px] font-bold text-neutral-700">{label}</p>
        <div className="mt-2">{children}</div>
      </div>
    </div>
  );
}

/* ===================== ACTIVITY SCREEN ===================== */

function SofaIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className}>
      <rect x="4" y="20" width="40" height="16" rx="6" fill="#FF6B00" opacity="0.15" />
      <path d="M8 24 L8 32 M8 24 C8 20 12 18 16 18 L32 18 C36 18 40 20 40 24 L40 32" stroke="#FF6B00" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <path d="M8 28 L40 28" stroke="#FF6B00" strokeWidth="2" strokeLinecap="round" opacity="0.4" />
      <path d="M14 32 L14 36 M34 32 L34 36" stroke="#FF6B00" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

function WalkingIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className}>
      <circle cx="24" cy="10" r="5" fill="#FF6B00" opacity="0.9" />
      <path d="M24 16 L24 26 M24 26 L18 34 M24 26 L30 34 M20 20 L28 20" stroke="#FF6B00" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M18 34 L16 42 M30 34 L32 42" stroke="#FF6B00" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

function SneakerIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className}>
      <path d="M8 32 C8 28 14 26 20 26 L32 26 C38 26 42 28 42 32 L42 36 L8 36 Z" fill="#FF6B00" opacity="0.15" />
      <path d="M8 36 L42 36" stroke="#FF6B00" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M10 36 L14 26 C16 22 22 22 26 24 L34 28 L40 30" stroke="#FF6B00" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <path d="M18 30 L30 30" stroke="#FF6B00" strokeWidth="2" strokeLinecap="round" opacity="0.5" />
    </svg>
  );
}

function ActivityIconShell({
  animClass,
  stagger = 0,
  children,
}: {
  animClass: string;
  stagger?: number;
  children: React.ReactNode;
}) {
  return (
    <span
      className="activity-icon-shell relative grid place-items-center rounded-full overflow-hidden"
      style={{
        height: 44,
        width: 44,
        background: "rgba(255,107,0,0.10)",
        animationDelay: `${stagger * 140}ms`,
      }}
    >
      <span className="pointer-events-none absolute inset-0 overflow-hidden rounded-full" aria-hidden>
        <span
          className="activity-icon-shine-beam absolute inset-y-[-25%] w-[55%]"
          style={{ animationDelay: `${stagger * 140 + 400}ms` }}
        />
      </span>
      <span
        className={`relative z-[1] grid place-items-center ${animClass}`}
        style={{ animationDelay: `${stagger * 140}ms` }}
      >
        {children}
      </span>
    </span>
  );
}

const ACTIVITIES = [
  {
    id: "sedentary",
    label: "خامل تماماً",
    desc: "لا أمارس أي نشاط بدني وأقضي معظم وقتي جالساً.",
    animClass: "act-anim-float",
    icon: <SofaIcon className="h-7 w-7" />,
  },
  {
    id: "light",
    label: "نشاط خفيف",
    desc: "أتحرك قليلاً في يومي (مثل المشي الخفيف).",
    animClass: "act-anim-walk",
    icon: <WalkingIcon className="h-7 w-7" />,
  },
  {
    id: "moderate",
    label: "نشاط متوسط",
    desc: "أمارس التمارين 1 - 3 مرات في الأسبوع.",
    animClass: "act-anim-step",
    icon: <SneakerIcon className="h-7 w-7" />,
  },
  {
    id: "high",
    label: "نشاط عالي",
    desc: "أمارس التمارين 3 - 5 مرات في الأسبوع.",
    animClass: "act-anim-lift",
    icon: <Dumbbell className="h-7 w-7" style={{ color: "#FF6B00" }} strokeWidth={2.4} />,
  },
  {
    id: "veryhigh",
    label: "نشاط عالي جداً",
    desc: "أمارس التمارين 6 - 7 مرات في الأسبوع.",
    animClass: "act-anim-flame",
    icon: <Flame className="h-7 w-7" style={{ color: "#FF6B00" }} strokeWidth={2.4} />,
  },
  {
    id: "athlete",
    label: "رياضي محترف",
    desc: "أتمرن يومياً أو لدي نشاط رياضي مكثف جداً.",
    animClass: "act-anim-trophy",
    icon: <Trophy className="h-7 w-7" style={{ color: "#FF6B00" }} strokeWidth={2.4} />,
  },
];

function ActivityScreen({ onBack, onNext }: { onBack: () => void; onNext: (activityLevel: string) => void }) {
  const [selected, setSelected] = useState<string | null>(null);

  return (
    <div className="relative w-full h-full flex flex-col animate-[fadeIn_.5s_ease-out]">
      <GymBackdrop />
      <div className="relative flex flex-col h-full px-5 pt-3 pb-3">
        <ProgressHeader step="activity" onBack={onBack} />

        {/* Hero */}
        <div className="mt-3 text-center">
          <p className="text-xl font-black" style={{ color: "#FF6B00" }}>
            ممتاز <span className="inline-block align-middle">🏃</span>
          </p>
          <h1 className="mt-1 text-[24px] font-black text-neutral-900 leading-tight">
            ما هو مستوى نشاطك الحالي؟
          </h1>
          <p className="mt-2 text-[12.5px] text-neutral-500 leading-relaxed px-2">
            اختر المستوى الأقرب لحالتك اليومية لنصمم لك خطة مناسبة لواقعك.
          </p>
        </div>

        {/* Grid */}
        <div className="mt-3 grid grid-cols-2 gap-2.5 flex-1 min-h-0 content-stretch overflow-y-auto pb-1">
          {ACTIVITIES.map((a, i) => {
            const active = selected === a.id;
            return (
              <button
                key={a.id}
                type="button"
                onClick={() => {
                  triggerSelectionHaptic();
                  setSelected(a.id);
                }}
                className="relative flex flex-col items-center justify-center rounded-[18px] bg-white px-2 py-1.5 transition-all active:scale-[0.97]"
                style={{
                  boxShadow: active
                    ? "0 12px 30px -10px rgba(255,107,0,0.35), 0 0 0 2px #FF6B00 inset"
                    : "0 8px 20px -12px rgba(0,0,0,0.12)",
                  transform: active ? "scale(1.03)" : "scale(1)",
                  animation: `fadeUp .5s ease-out ${i * 60}ms both`,
                }}
              >
                {active && (
                  <span
                    className="absolute top-2 right-2 grid h-6 w-6 place-items-center rounded-full shadow"
                    style={{ background: "#FF6B00" }}
                  >
                    <Check className="h-3.5 w-3.5 text-white" strokeWidth={3.5} />
                  </span>
                )}
                <ActivityIconShell animClass={a.animClass} stagger={i}>
                  {a.icon}
                </ActivityIconShell>
                <span className="mt-1.5 text-[12.5px] font-black text-neutral-900 text-center leading-tight">
                  {a.label}
                </span>
                <span className="mt-0.5 text-[10px] text-neutral-500 text-center leading-snug px-1">
                  {a.desc}
                </span>
              </button>
            );
          })}
        </div>

        <QuizImportantInfoNote text="اختيارك الصحيح يساعدنا في تصميم خطة فعالة وآمنة لك." />

        {/* CTA */}
        <button
          onClick={() => selected && onNext(selected)}
          disabled={!selected}
          className={`mt-2.5 w-full rounded-full py-4 text-white text-base font-black flex items-center justify-center gap-3 transition-all ${selected ? "active:scale-[0.98]" : "opacity-50 cursor-not-allowed"}`}
          style={{
            background: "linear-gradient(180deg,#FF8534,#FF6B00)",
            boxShadow: selected
              ? "0 14px 30px -10px rgba(255,107,0,0.55), 0 0 0 6px rgba(255,107,0,0.08)"
              : "none",
          }}
        >
          <span>متابعة</span>
          <ArrowLeft className="h-5 w-5" strokeWidth={2.6} />
        </button>

        <div className="mt-2 flex items-center justify-center gap-2 text-[11.5px] text-neutral-500">
          <Lock className="h-3.5 w-3.5" style={{ color: "#FF6B00" }} />
          <span>معلوماتك تبقى خاصة وآمنة</span>
        </div>
      </div>

      <style>{`
        @keyframes fadeIn{from{opacity:0}to{opacity:1}}
        @keyframes fadeUp{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:translateY(0)}}
        @keyframes actIconGlow {
          0%, 100% {
            box-shadow: 0 0 0 0 rgba(255,107,0,0.06), inset 0 0 0 0 rgba(255,107,0,0);
          }
          50% {
            box-shadow: 0 0 16px 1px rgba(255,107,0,0.18), inset 0 0 12px rgba(255,107,0,0.06);
          }
        }
        @keyframes actIconShine {
          0% { transform: translateX(-140%) skewX(-14deg); opacity: 0; }
          18% { opacity: 0.45; }
          55% { opacity: 0.25; }
          100% { transform: translateX(220%) skewX(-14deg); opacity: 0; }
        }
        @keyframes actFloat {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(-3px); }
        }
        @keyframes actWalk {
          0%, 100% { transform: translateY(0) rotate(0deg); }
          35% { transform: translateY(-2px) rotate(-4deg); }
          70% { transform: translateY(-1px) rotate(3deg); }
        }
        @keyframes actStep {
          0%, 100% { transform: translateY(0) scale(1); }
          45% { transform: translateY(-4px) scale(1.05); }
          75% { transform: translateY(-1px) scale(1.01); }
        }
        @keyframes actLift {
          0%, 100% { transform: translateY(0) rotate(0deg); }
          50% { transform: translateY(-4px) rotate(-10deg); }
        }
        @keyframes actFlame {
          0%, 100% { transform: scale(1) translateY(0); opacity: 1; }
          30% { transform: scale(1.07) translateY(-2px); opacity: 0.92; }
          60% { transform: scale(0.97) translateY(0); opacity: 1; }
          85% { transform: scale(1.04) translateY(-1px); opacity: 0.96; }
        }
        @keyframes actTrophy {
          0%, 100% { transform: translateY(0) scale(1); filter: brightness(1); }
          50% { transform: translateY(-3px) scale(1.06); filter: brightness(1.15); }
        }
        .activity-icon-shell {
          animation: actIconGlow 3.8s ease-in-out infinite;
          will-change: box-shadow;
        }
        .activity-icon-shine-beam {
          background: linear-gradient(90deg, transparent, rgba(255,255,255,0.55), transparent);
          animation: actIconShine 4.5s ease-in-out infinite;
          will-change: transform, opacity;
        }
        .act-anim-float { animation: actFloat 4s ease-in-out infinite; will-change: transform; }
        .act-anim-walk { animation: actWalk 2.8s ease-in-out infinite; will-change: transform; }
        .act-anim-step { animation: actStep 2.5s ease-in-out infinite; will-change: transform; }
        .act-anim-lift { animation: actLift 2.6s ease-in-out infinite; will-change: transform; }
        .act-anim-flame { animation: actFlame 2.3s ease-in-out infinite; will-change: transform, opacity; }
        .act-anim-trophy { animation: actTrophy 3.4s ease-in-out infinite; will-change: transform, filter; }
      `}</style>
    </div>
  );
}

/* ===================== MEN'S CHALLENGE SCREEN (STEP 7) ===================== */

function MaleAbsIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className}>
      <defs>
        <linearGradient id="absG" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFBCA8" />
          <stop offset="100%" stopColor="#FF9E7D" />
        </linearGradient>
      </defs>
      <path d="M15 8 C15 6 19 4 24 4 C29 4 33 6 33 8 L35 18 L33 38 L15 38 L13 18 Z" fill="url(#absG)" />
      <path d="M18 14 L30 14 M18 20 L30 20 M18 26 L30 26 M24 14 L24 32" stroke="#C45E3A" strokeWidth="1.2" opacity="0.5" />
      <path d="M20 10 C22 9 26 9 28 10" stroke="#C45E3A" strokeWidth="1" opacity="0.4" />
    </svg>
  );
}

function BicepIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className}>
      <defs>
        <linearGradient id="bicepG" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FF9E7D" />
          <stop offset="100%" stopColor="#FF6B00" />
        </linearGradient>
      </defs>
      <path d="M12 32 C12 24 18 18 24 16 C30 18 36 24 36 32 C36 36 30 38 24 38 C18 38 12 36 12 32Z" fill="url(#bicepG)" />
      <path d="M18 24 C20 22 22 21 24 21 C26 21 28 22 30 24" stroke="#CC5500" strokeWidth="1.5" strokeLinecap="round" opacity="0.5" />
      <path d="M14 28 C16 26 18 25 20 25" stroke="#CC5500" strokeWidth="1.2" strokeLinecap="round" opacity="0.4" />
    </svg>
  );
}

function LowBatteryIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className}>
      <rect x="8" y="14" width="28" height="16" rx="4" stroke="#FF6B00" strokeWidth="2.5" />
      <rect x="36" y="18" width="4" height="8" rx="1.5" fill="#FF6B00" />
      <rect x="12" y="18" width="10" height="8" rx="2" fill="#FF6B00" opacity="0.9" />
      <rect x="24" y="18" width="8" height="8" rx="2" fill="#FF6B00" opacity="0.2" />
    </svg>
  );
}

function BullseyeIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className}>
      <circle cx="24" cy="24" r="14" stroke="#FF6B00" strokeWidth="2.5" opacity="0.25" />
      <circle cx="24" cy="24" r="9" stroke="#FF6B00" strokeWidth="2.5" opacity="0.5" />
      <circle cx="24" cy="24" r="4" fill="#FF6B00" opacity="0.9" />
      <path d="M34 14 L38 10 M38 10 L38 16 M38 10 L32 10" stroke="#FF6B00" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M24 24 L36 12" stroke="#FF6B00" strokeWidth="1.5" strokeDasharray="2 2" opacity="0.4" />
    </svg>
  );
}

function BrainIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className}>
      <defs>
        <linearGradient id="brainG" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FFAB99" />
          <stop offset="100%" stopColor="#FF8A70" />
        </linearGradient>
      </defs>
      <path d="M12 24 C12 16 18 10 24 10 C30 10 36 16 36 24 C36 30 32 36 24 38 C16 36 12 30 12 24Z" fill="url(#brainG)" />
      <path d="M18 18 C20 16 22 16 24 16 C26 16 28 16 30 18" stroke="#D46040" strokeWidth="1.2" strokeLinecap="round" opacity="0.5" />
      <path d="M16 24 C18 22 20 22 22 22 M26 22 C28 22 30 22 32 24" stroke="#D46040" strokeWidth="1.2" strokeLinecap="round" opacity="0.5" />
      <path d="M18 30 C20 28 22 28 24 28 C26 28 28 28 30 30" stroke="#D46040" strokeWidth="1.2" strokeLinecap="round" opacity="0.5" />
    </svg>
  );
}

function SadFaceIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className}>
      <defs>
        <linearGradient id="sadG" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFB547" />
          <stop offset="100%" stopColor="#FF8534" />
        </linearGradient>
      </defs>
      <circle cx="24" cy="24" r="16" fill="url(#sadG)" />
      <circle cx="18" cy="20" r="2.5" fill="#8B4513" opacity="0.7" />
      <circle cx="30" cy="20" r="2.5" fill="#8B4513" opacity="0.7" />
      <path d="M17 32 C20 28 28 28 31 32" stroke="#8B4513" strokeWidth="2" strokeLinecap="round" opacity="0.7" />
      <path d="M12 16 C14 12 18 10 24 10 C30 10 34 12 36 16" stroke="#FF6B00" strokeWidth="1" opacity="0.2" fill="none" />
    </svg>
  );
}

const CHALLENGES: ImageOption[] = [
  { id: "belly", label: "دهون البطن", image: challengeBellyImg },
  { id: "muscle", label: "صعوبة بناء العضلات", image: challengeMuscleImg },
  { id: "energy", label: "قلة الطاقة والحيوية", image: challengeEnergyImg },
  { id: "goal", label: "عدم وضوح الهدف", image: challengeGoalImg },
  { id: "commitment", label: "الالتزام والاستمرارية", image: challengeCommitmentImg },
  { id: "confidence", label: "الثقة بالنفس والمظهر", image: challengeConfidenceImg },
];

function ChallengeScreen({ onBack, onNext, onSelect }: { onBack: () => void; onNext: () => void; onSelect?: (id: string) => void }) {
  const [selected, setSelected] = useState<string | null>(null);
  useEffect(() => { if (selected) onSelect?.(selected); }, [selected, onSelect]);

  return (
    <div className="relative w-full h-full flex flex-col animate-[fadeIn_.5s_ease-out]">
      <GymBackdrop />
      <div className="relative flex flex-col h-full px-5 pt-3 pb-3">
        <ProgressHeader step="challenge" onBack={onBack} />

        {/* Hero */}
        <div className="mt-3 text-center">
          <p className="text-xl font-black" style={{ color: "#FF6B00" }}>
            ممتاز <span className="inline-block align-middle">✨</span>
          </p>
          <h1 className="mt-1 text-[24px] font-black text-neutral-900 leading-tight">
            ما هي أكبر مشكلة تواجهك حالياً؟
          </h1>
          <p className="mt-2 text-[12.5px] text-neutral-500 leading-relaxed px-2">
            اختر التحدي الذي يؤثر عليك أكثر لنساعدك على التغلب عليه.
          </p>
        </div>

        {/* Grid */}
        <div className="male-goal-pop-grid mt-1 grid grid-cols-2 gap-x-2 gap-y-2 flex-1 min-h-0 content-start overflow-y-auto overflow-x-hidden pt-2 pb-3">
          {CHALLENGES.map((c, i) => (
            <MaleGoalPopCard
              key={c.id}
              label={c.label}
              image={c.image}
              active={selected === c.id}
              index={i}
              onClick={() => {
                triggerSelectionHaptic();
                setSelected(c.id);
              }}
            />
          ))}
        </div>

        <QuizImportantInfoNote text="معرفة أكبر تحدي لديك هي الخطوة الأولى للتغيير الحقيقي." />

        {/* CTA */}
        <button
          onClick={onNext}
          disabled={!selected}
          className={`mt-2.5 w-full rounded-full py-4 text-white text-base font-black flex items-center justify-center gap-3 transition-all ${selected ? "active:scale-[0.98]" : "opacity-50 cursor-not-allowed"}`}
          style={{
            background: "linear-gradient(180deg,#FF8534,#FF6B00)",
            boxShadow: selected
              ? "0 14px 30px -10px rgba(255,107,0,0.55), 0 0 0 6px rgba(255,107,0,0.08)"
              : "none",
          }}
        >
          <span>متابعة</span>
          <ArrowLeft className="h-5 w-5" strokeWidth={2.6} />
        </button>

        <div className="mt-2 flex items-center justify-center gap-2 text-[11.5px] text-neutral-500">
          <Lock className="h-3.5 w-3.5" style={{ color: "#FF6B00" }} />
          <span>معلوماتك تبقى خاصة وآمنة</span>
        </div>
      </div>

      <style>{`
        @keyframes fadeIn{from{opacity:0}to{opacity:1}}
        @keyframes fadeUp{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:translateY(0)}}
      `}</style>
    </div>
  );
}

/* ===================== WOMEN'S CHALLENGE SCREEN (STEP 7) ===================== */

function FemaleWaistIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className}>
      <defs>
        <linearGradient id="fwG" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFBCA8" />
          <stop offset="100%" stopColor="#FF9E7D" />
        </linearGradient>
      </defs>
      {/* Female torso */}
      <path d="M18 6 C18 4 21 3 24 3 C27 3 30 4 30 6 L32 16 L30 34 L18 34 L16 16 Z" fill="url(#fwG)" />
      {/* Waist indentation */}
      <path d="M16 16 Q24 20 32 16" stroke="#E07050" strokeWidth="1.2" fill="none" opacity="0.5" />
      {/* Left arrow */}
      <path d="M6 22 L14 22 M10 18 L14 22 L10 26" stroke="#FF6B00" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      {/* Right arrow */}
      <path d="M34 22 L42 22 M38 18 L34 22 L38 26" stroke="#FF6B00" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      {/* Dots on belly */}
      <circle cx="24" cy="24" r="1.5" fill="#E07050" opacity="0.4" />
      <circle cx="22" cy="26" r="1" fill="#E07050" opacity="0.3" />
      <circle cx="26" cy="26" r="1" fill="#E07050" opacity="0.3" />
    </svg>
  );
}

function FemaleToneIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className}>
      <defs>
        <linearGradient id="ftG" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFAB99" />
          <stop offset="100%" stopColor="#FF8A70" />
        </linearGradient>
      </defs>
      {/* Female body silhouette */}
      <path d="M24 6 C26 6 28 8 28 10 C28 12 27 13 26 14 L29 34 L19 34 L22 14 C21 13 20 12 20 10 C20 8 22 6 24 6Z" fill="url(#ftG)" />
      {/* Sparkles */}
      <path d="M10 14 L11 17 L14 18 L11 19 L10 22 L9 19 L6 18 L9 17 Z" fill="#FFB547" />
      <path d="M36 10 L37 13 L40 14 L37 15 L36 18 L35 15 L32 14 L35 13 Z" fill="#FFB547" />
      <path d="M38 26 L39 28 L41 29 L39 30 L38 32 L37 30 L35 29 L37 28 Z" fill="#FFB547" opacity="0.7" />
    </svg>
  );
}

function PinkScaleIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className}>
      <defs>
        <linearGradient id="psG" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFBCA8" />
          <stop offset="100%" stopColor="#FF9E7D" />
        </linearGradient>
      </defs>
      {/* Scale base */}
      <rect x="10" y="32" width="28" height="6" rx="3" fill="url(#psG)" />
      {/* Scale platform */}
      <rect x="12" y="28" width="24" height="5" rx="2" fill="#FFAB99" />
      {/* Scale pillar */}
      <rect x="22" y="16" width="4" height="13" rx="1.5" fill="#FFAB99" />
      {/* Scale dial */}
      <circle cx="24" cy="14" r="8" fill="white" stroke="#FF9E7D" strokeWidth="2" />
      {/* Dial tick marks */}
      <path d="M24 8 L24 10 M24 18 L24 20 M18 14 L20 14 M28 14 L30 14" stroke="#FF9E7D" strokeWidth="1.2" strokeLinecap="round" />
      {/* Needle */}
      <path d="M24 14 L26 11" stroke="#FF6B00" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="24" cy="14" r="1.5" fill="#FF6B00" />
    </svg>
  );
}

function PinkSadFaceIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className}>
      <defs>
        <radialGradient id="psfG" cx="35%" cy="30%">
          <stop offset="0%" stopColor="#FFD1C4" />
          <stop offset="100%" stopColor="#FFAB99" />
        </radialGradient>
      </defs>
      <circle cx="24" cy="24" r="16" fill="url(#psfG)" />
      {/* Left eye */}
      <circle cx="18" cy="20" r="2.5" fill="#C45E3A" opacity="0.7" />
      {/* Right eye */}
      <circle cx="30" cy="20" r="2.5" fill="#C45E3A" opacity="0.7" />
      {/* Frowning mouth */}
      <path d="M17 32 C20 28 28 28 31 32" stroke="#C45E3A" strokeWidth="2" strokeLinecap="round" opacity="0.7" />
      {/* Eyebrows (sad) */}
      <path d="M15 16 C17 15 19 16 20 17" stroke="#C45E3A" strokeWidth="1.2" strokeLinecap="round" opacity="0.4" />
      <path d="M28 17 C29 16 31 15 33 16" stroke="#C45E3A" strokeWidth="1.2" strokeLinecap="round" opacity="0.4" />
      {/* Cheek blush */}
      <circle cx="14" cy="26" r="3" fill="#FF6B00" opacity="0.08" />
      <circle cx="34" cy="26" r="3" fill="#FF6B00" opacity="0.08" />
    </svg>
  );
}

function CupcakeIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className}>
      <defs>
        <linearGradient id="ccG" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFBCA8" />
          <stop offset="100%" stopColor="#FF9E7D" />
        </linearGradient>
      </defs>
      {/* Cupcake wrapper */}
      <path d="M12 28 L14 40 L34 40 L36 28 Z" fill="url(#ccG)" />
      {/* Wrapper lines */}
      <path d="M16 28 L17 40 M20 28 L21 40 M24 28 L24 40 M28 28 L27 40 M32 28 L31 40" stroke="#E07050" strokeWidth="0.8" opacity="0.4" />
      {/* Frosting */}
      <path d="M10 28 C10 22 14 18 18 20 C20 16 24 14 28 18 C32 14 38 18 38 28 Z" fill="#FFD1C4" />
      {/* Frosting swirl lines */}
      <path d="M14 24 C16 22 18 22 20 24 C22 22 24 22 26 24" stroke="#FFAB99" strokeWidth="1" strokeLinecap="round" opacity="0.5" fill="none" />
      {/* Cherry on top */}
      <circle cx="24" cy="16" r="3.5" fill="#FF6B00" />
      <path d="M24 12.5 C24 10 26 8 28 7" stroke="#7CB342" strokeWidth="1.5" strokeLinecap="round" fill="none" />
      {/* Cherry highlight */}
      <circle cx="22.5" cy="14.8" r="1" fill="white" opacity="0.5" />
    </svg>
  );
}

const FEMALE_CHALLENGES: ImageOption[] = [
  { id: "belly", label: "الكرش والدهون البطن", image: femaleChallengeBellyImg },
  { id: "glutes", label: "شكل المؤخرة", image: femaleChallengeGlutesImg },
  { id: "sagging", label: "ترهلات الجسم", image: femaleChallengeSaggingImg },
  { id: "weight", label: "عدم نزول الوزن", image: femaleChallengeWeightImg },
  { id: "confidence", label: "الثقة بالنفس", image: femaleChallengeConfidenceImg },
  { id: "cravings", label: "عدم تناسق الجسم", image: femaleChallengeBodyShapeImg },
];

function FemaleChallengeScreen({ onBack, onNext, onSelect }: { onBack: () => void; onNext: () => void; onSelect?: (id: string) => void }) {
  const [selected, setSelected] = useState<string | null>(null);
  useEffect(() => { if (selected) onSelect?.(selected); }, [selected, onSelect]);

  return (
    <div className="relative w-full h-full flex flex-col animate-[fadeIn_.5s_ease-out]">
      <FeminineBackdrop />
      <div className="relative flex flex-col h-full px-5 pt-3 pb-3">
        <ProgressHeader step="femaleChallenge" onBack={onBack} />

        {/* Hero */}
        <div className="mt-3 text-center">
          <p className="text-xl font-black" style={{ color: "#FF6B00" }}>
            ممتاز <span className="inline-block align-middle">✨</span>
          </p>
          <h1 className="mt-1 text-[24px] font-black text-neutral-900 leading-tight">
            ما هي أكبر مشكلة تواجهك حالياً؟
          </h1>
          <p className="mt-2 text-[12.5px] text-neutral-500 leading-relaxed px-2">
            اختاري التحدي الذي يؤثر عليك أكثر لنساعدك على التغلب عليه.
          </p>
        </div>

        {/* Grid */}
        <div className="male-goal-pop-grid female-challenge-grid mt-1 grid grid-cols-2 gap-x-2 gap-y-2 flex-1 min-h-0 content-start overflow-y-auto overflow-x-hidden pt-2 pb-3">
          {FEMALE_CHALLENGES.map((c, i) => (
            <MaleGoalPopCard
              key={c.id}
              label={c.label}
              image={c.image}
              active={selected === c.id}
              index={i}
              presentationClassName="female-challenge-card"
              onClick={() => {
                triggerSelectionHaptic();
                setSelected(c.id);
              }}
            />
          ))}
        </div>

        <QuizImportantInfoNote text="معرفة أكبر تحدي لديك هي الخطوة الأولى للتغيير الحقيقي." />

        {/* CTA */}
        <button
          onClick={onNext}
          disabled={!selected}
          className={`mt-2.5 w-full rounded-full py-4 text-white text-base font-black flex items-center justify-center gap-3 transition-all ${selected ? "active:scale-[0.98]" : "opacity-50 cursor-not-allowed"}`}
          style={{
            background: "linear-gradient(180deg,#FF8534,#FF6B00)",
            boxShadow: selected
              ? "0 14px 30px -10px rgba(255,107,0,0.55), 0 0 0 6px rgba(255,107,0,0.08)"
              : "none",
          }}
        >
          <span>متابعة</span>
          <ArrowLeft className="h-5 w-5" strokeWidth={2.6} />
        </button>

        <div className="mt-2 flex items-center justify-center gap-2 text-[11.5px] text-neutral-500">
          <Lock className="h-3.5 w-3.5" style={{ color: "#FF6B00" }} />
          <span>معلوماتك تبقى خاصة وآمنة</span>
        </div>
      </div>

      <style>{`
        @keyframes fadeIn{from{opacity:0}to{opacity:1}}
        @keyframes fadeUp{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:translateY(0)}}
      `}</style>
    </div>
  );
}


/* ===================== INVESTMENT SCREEN ===================== */

function TrophyIcon({ size = 48 }: { size?: number }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size}>
      <defs>
        <linearGradient id="trophyGrad" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#FFD700" />
          <stop offset="50%" stopColor="#FFC107" />
          <stop offset="100%" stopColor="#B8860B" />
        </linearGradient>
        <linearGradient id="trophyBase" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#8B6914" />
          <stop offset="100%" stopColor="#5C4008" />
        </linearGradient>
      </defs>
      {/* Base */}
      <rect x="22" y="50" width="20" height="6" rx="2" fill="url(#trophyBase)" />
      <rect x="18" y="54" width="28" height="5" rx="2" fill="url(#trophyBase)" opacity="0.8" />
      {/* Cup body */}
      <path d="M16 16 Q16 42 32 46 Q48 42 48 16 Z" fill="url(#trophyGrad)" />
      {/* Star */}
      <path d="M32 22 L34 28 L40 28 L35 32 L37 38 L32 34 L27 38 L29 32 L24 28 L30 28 Z" fill="#FFF8DC" opacity="0.9" />
      {/* Handles */}
      <path d="M16 18 Q8 18 8 28 Q8 38 18 38" fill="none" stroke="url(#trophyGrad)" strokeWidth="4" strokeLinecap="round" />
      <path d="M48 18 Q56 18 56 28 Q56 38 46 38" fill="none" stroke="url(#trophyGrad)" strokeWidth="4" strokeLinecap="round" />
      {/* Rim */}
      <ellipse cx="32" cy="16" rx="16" ry="3" fill="#FFD700" />
    </svg>
  );
}

function CoinIcon({ size = 48 }: { size?: number }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size}>
      <defs>
        <linearGradient id="coinGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FFD700" />
          <stop offset="40%" stopColor="#FFC107" />
          <stop offset="100%" stopColor="#B8860B" />
        </linearGradient>
        <linearGradient id="coinEdge" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#D4AF37" />
          <stop offset="100%" stopColor="#8B6914" />
        </linearGradient>
      </defs>
      {/* Outer ring */}
      <circle cx="32" cy="32" r="28" fill="url(#coinGrad)" stroke="url(#coinEdge)" strokeWidth="2" />
      {/* Inner ring */}
      <circle cx="32" cy="32" r="20" fill="none" stroke="#B8860B" strokeWidth="1.5" opacity="0.5" />
      {/* Dollar sign */}
      <text x="32" y="40" textAnchor="middle" fontSize="28" fontWeight="bold" fill="#5C4008" fontFamily="Arial">$</text>
      {/* Shine */}
      <ellipse cx="24" cy="22" rx="8" ry="5" fill="white" opacity="0.25" transform="rotate(-30 24 22)" />
    </svg>
  );
}

function PiggyBankIcon({ size = 48 }: { size?: number }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size}>
      <defs>
        <linearGradient id="piggyGrad" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#FFB6C1" />
          <stop offset="50%" stopColor="#FF91A4" />
          <stop offset="100%" stopColor="#F06279" />
        </linearGradient>
        <linearGradient id="coinSmall" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FFD700" />
          <stop offset="100%" stopColor="#D4AF37" />
        </linearGradient>
      </defs>
      {/* Body */}
      <ellipse cx="32" cy="38" rx="22" ry="16" fill="url(#piggyGrad)" />
      {/* Head */}
      <circle cx="48" cy="30" r="10" fill="url(#piggyGrad)" />
      {/* Snout */}
      <ellipse cx="56" cy="30" rx="4" ry="5" fill="#FF91A4" />
      <circle cx="55" cy="28" r="1.5" fill="#D4506B" />
      <circle cx="57" cy="28" r="1.5" fill="#D4506B" />
      {/* Eye */}
      <circle cx="50" cy="26" r="2" fill="#333" />
      <circle cx="50.5" cy="25.5" r="0.7" fill="white" />
      {/* Ear */}
      <ellipse cx="42" cy="20" rx="5" ry="7" fill="#FF91A4" transform="rotate(-20 42 20)" />
      {/* Legs */}
      <rect x="18" y="50" width="6" height="8" rx="3" fill="#F06279" />
      <rect x="40" y="50" width="6" height="8" rx="3" fill="#F06279" />
      {/* Tail */}
      <path d="M12 38 Q8 36 10 32 Q12 30 10 28" fill="none" stroke="#FF91A4" strokeWidth="2" strokeLinecap="round" />
      {/* Coin slot */}
      <rect x="26" y="22" width="12" height="3" rx="1.5" fill="#D4506B" />
      {/* Coin on top */}
      <circle cx="32" cy="14" r="6" fill="url(#coinSmall)" stroke="#D4AF37" strokeWidth="1" />
      <text x="32" y="17" textAnchor="middle" fontSize="8" fontWeight="bold" fill="#8B6914">$</text>
    </svg>
  );
}

function TargetIconSmall({ size = 22 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="#FF6B00" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10" />
      <circle cx="12" cy="12" r="6" />
      <circle cx="12" cy="12" r="2" />
      <line x1="12" y1="2" x2="12" y2="6" />
      <line x1="12" y1="18" x2="12" y2="22" />
      <line x1="2" y1="12" x2="6" y2="12" />
      <line x1="18" y1="12" x2="22" y2="12" />
    </svg>
  );
}

const INVESTMENT_OPTIONS = [
  {
    id: "premium" as const,
    title: "مستعد لفعل كل ما يلزم",
    highlight: "برنامج غذائي متنوع وبمكونات أغنى",
    description: "تناسبك الوجبات المتنوعة والمكونات الأفضل، لأنك تريد نتيجة أسرع ولا تمانع الاستثمار في أكلك.",
    Icon: TrophyIcon,
    iconBg: "#FFF8E7",
  },
  {
    id: "standard" as const,
    title: "مستعد لكن بميزانية متوسطة",
    highlight: "تنوع في بعض الوجبات حسب ميزانيتك",
    description: "سننوّع بعض الأطباق مع الإبقاء على خطة عملية تستطيع الالتزام بها.",
    Icon: CoinIcon,
    iconBg: "#FFF8E7",
  },
  {
    id: "budget" as const,
    title: "أبحث عن أرخص خيار",
    highlight: "وجبات اقتصادية بأقل تكلفة",
    description: "سنحدد لك الوجبات الأرخص لتبقى ضمن ميزانيتك دون الخروج عن خطتك.",
    Icon: PiggyBankIcon,
    iconBg: "#FFF0F3",
  },
];

function InvestmentScreen({ onBack, onNext }: { onBack: () => void; onNext: (investment: string) => void }) {
  const [selected, setSelected] = useState<string | null>(null);

  return (
    <div className="relative w-full h-full flex flex-col animate-[fadeIn_.5s_ease-out]">
      <GymBackdrop />
      <div className="relative h-full flex flex-col px-5 pt-3 pb-3">
        <ProgressHeader step="investment" onBack={onBack} />

        <div className="mt-3 text-center">
          <div className="flex items-center justify-center gap-2">
            <TargetIconSmall size={22} />
            <p className="text-xl font-black" style={{ color: "#FF6B00" }}>استثمار في جسمك</p>
          </div>
          <h1 className="mt-1 text-[22px] font-black text-neutral-900 leading-tight">
            كم أنت مستعد للاستثمار في تحسن جسمك؟
          </h1>
          <p className="mt-1.5 text-[12.5px] text-neutral-500 leading-relaxed px-4">
            هذا سيساعدنا في تجهيز برنامج غذائي يناسب ميزانيتك.
          </p>
        </div>

        <div className="mt-4 flex flex-col gap-3 flex-1 min-h-0 justify-center">
          {INVESTMENT_OPTIONS.map((opt, i) => {
            const active = selected === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  triggerSelectionHaptic();
                  setSelected(opt.id);
                }}
                className="relative w-full rounded-[28px] bg-white/90 backdrop-blur-sm ring-1 ring-black/5 text-right overflow-hidden transition-all active:scale-[0.98]"
                style={{
                  boxShadow: active
                    ? "0 14px 30px -10px rgba(255,107,0,0.35), 0 0 0 2px #FF6B00 inset"
                    : "0 8px 22px -14px rgba(0,0,0,0.12)",
                  animation: `fadeUp .5s ease-out ${i * 70}ms both`,
                }}
              >
                <div className="flex flex-row-reverse items-stretch">
                  <div
                    className="w-[72px] shrink-0 self-stretch flex items-center justify-center"
                    style={{ background: opt.iconBg }}
                  >
                    <opt.Icon size={48} />
                  </div>
                  <div className="flex-1 px-4 py-3.5 flex flex-col justify-center gap-0.5 text-right">
                    <h3 className="text-[15px] font-black text-neutral-900 leading-tight">{opt.title}</h3>
                    <p className="text-[12.5px] font-bold" style={{ color: "#FF6B00" }}>{opt.highlight}</p>
                    <p className="text-[11.5px] text-neutral-600 font-medium leading-snug">{opt.description}</p>
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        <QuizImportantInfoNote text="هذا سيساعدنا في تجهيز برنامج غذائي يناسب ميزانيتك." />

        <button
          type="button"
          onClick={() => selected && onNext(selected)}
          disabled={!selected}
          className={`mt-2.5 w-full rounded-full py-4 text-white text-base font-black flex items-center justify-center gap-3 transition-all ${selected ? "active:scale-[0.98]" : "opacity-50 cursor-not-allowed"}`}
          style={{
            background: "linear-gradient(180deg,#FF8534,#FF6B00)",
            boxShadow: selected
              ? "0 14px 30px -10px rgba(255,107,0,0.55), 0 0 0 6px rgba(255,107,0,0.08)"
              : "none",
          }}
        >
          <span>متابعة</span>
          <ArrowLeft className="h-5 w-5" strokeWidth={2.6} />
        </button>

        <div className="mt-2 flex items-center justify-center gap-2 text-[11.5px] text-neutral-500">
          <Lock className="h-3.5 w-3.5" style={{ color: "#FF6B00" }} />
          <span>معلوماتك تبقى خاصة وآمنة</span>
        </div>
      </div>

      <style>{`
        @keyframes fadeIn{from{opacity:0}to{opacity:1}}
        @keyframes fadeUp{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:translateY(0)}}
      `}</style>
    </div>
  );
}



import bodyVerySkinny from "@/assets/quiz/اي شكل آقرب لجسمك الحالي/01-very-thin.webp";
import bodyLean from "@/assets/quiz/اي شكل آقرب لجسمك الحالي/02-lean-athletic.webp";
import bodySkinnyFat from "@/assets/quiz/اي شكل آقرب لجسمك الحالي/03-skinny-fat-slight-belly.webp";
import bodyAverage from "@/assets/quiz/اي شكل آقرب لجسمك الحالي/04-average-body.webp";
import bodyOverweight from "@/assets/quiz/اي شكل آقرب لجسمك الحالي/05-overweight-full.webp";
import bodyMuscular from "@/assets/quiz/اي شكل آقرب لجسمك الحالي/06-muscular.webp";

const BODY_TYPES = [
  { id: "very_skinny", title: "نحيف جداً", sub: "وزن أقل من الطبيعي", img: bodyVerySkinny },
  { id: "lean", title: "نحيف رياضي", sub: "جسم رشيق وعضلات قليلة", img: bodyLean },
  { id: "skinny_fat", title: "دهون بسيطة بالبطن", sub: "بطن بارز وعضلات خفيفة", img: bodySkinnyFat },
  { id: "average", title: "جسم متوسط", sub: "وزن طبيعي وكتلة معتدلة", img: bodyAverage },
  { id: "overweight", title: "ممتلئ", sub: "زيادة في الوزن والدهون", img: bodyOverweight },
  { id: "muscular", title: "عضلي", sub: "كتلة عضلية واضحة", img: bodyMuscular },
];

function DelayedExplainBubble({
  title,
  body,
  delayMs = 5000,
}: {
  title: string;
  body: string;
  delayMs?: number;
}) {
  const ORANGE = "#FF6B00";
  const [phase, setPhase] = useState<"idle" | "icon" | "open">("idle");

  useEffect(() => {
    const showTimer = setTimeout(() => setPhase("icon"), delayMs);
    return () => clearTimeout(showTimer);
  }, [delayMs]);

  useEffect(() => {
    if (phase !== "icon") return;
    const expandTimer = setTimeout(() => setPhase("open"), 650);
    return () => clearTimeout(expandTimer);
  }, [phase]);

  if (phase === "idle") return null;

  const isOpen = phase === "open";

  return (
    <>
      <div className={`mt-2.5 w-full ${isOpen ? "" : "flex justify-end"}`}>
        <div
          className="rounded-[18px] bg-white/85 backdrop-blur flex flex-row-reverse items-center relative overflow-hidden"
          style={{
            width: isOpen ? "100%" : 44,
            padding: isOpen ? "10px 12px" : 0,
            gap: isOpen ? 12 : 0,
            boxShadow: isOpen
              ? "0 6px 18px -10px rgba(0,0,0,0.12)"
              : "0 6px 20px -6px rgba(255,107,0,0.35)",
            border: isOpen ? "1px solid rgba(255,107,0,0.08)" : `2px solid rgba(255,107,0,0.22)`,
            transition: "width 0.55s cubic-bezier(0.22, 1, 0.36, 1), padding 0.55s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.4s ease, border-color 0.4s ease",
            animation: phase === "icon" ? "explainSlideFromRight 0.55s cubic-bezier(0.22, 1, 0.36, 1) both" : undefined,
          }}
        >
          <div
            className="w-11 h-11 rounded-full bg-white flex items-center justify-center shrink-0"
            style={{
              boxShadow: "0 4px 12px rgba(255,107,0,0.18)",
              border: "1px solid #F5E6D6",
              animation: phase === "icon" ? "explainIconPulse 1.4s ease-in-out 0.55s 2" : undefined,
            }}
          >
            <MessageCircle size={22} style={{ color: ORANGE }} />
          </div>
          <div
            className="flex-1 min-w-0 text-right"
            style={{
              opacity: isOpen ? 1 : 0,
              transform: isOpen ? "translateX(0)" : "translateX(12px)",
              transition: "opacity 0.4s ease 0.15s, transform 0.45s cubic-bezier(0.22, 1, 0.36, 1) 0.12s",
            }}
          >
            <div className="text-[12.5px] font-extrabold" style={{ color: ORANGE }}>
              {title}
            </div>
            <div className="text-[11px] text-[#3D3D3D] font-medium leading-snug">{body}</div>
          </div>
          {isOpen && (
            <>
              <Sparkles size={14} className="absolute left-2 top-2 opacity-50" style={{ color: ORANGE }} />
              <Sparkles size={10} className="absolute left-3 bottom-2 opacity-40" style={{ color: ORANGE }} />
            </>
          )}
        </div>
      </div>
      <style>{`
        @keyframes explainSlideFromRight {
          0% { opacity: 0; transform: translateX(52px) scale(0.88); }
          72% { opacity: 1; transform: translateX(-3px) scale(1.03); }
          100% { opacity: 1; transform: translateX(0) scale(1); }
        }
        @keyframes explainIconPulse {
          0%, 100% { box-shadow: 0 4px 12px rgba(255,107,0,0.18); }
          50% { box-shadow: 0 4px 18px rgba(255,107,0,0.42); }
        }
      `}</style>
    </>
  );
}

function BodyTypeScreen({ onBack, onNext }: { onBack: () => void; onNext: (bodyType: string) => void }) {
  const [selected, setSelected] = useState<string | null>(null);

  return (
    <div className="relative w-full h-full flex flex-col animate-[fadeIn_.5s_ease-out]">
      <GymBackdrop />
      <div className="relative flex flex-col h-full px-5 pt-3 pb-3">
        <ProgressHeader step="bodyType" onBack={onBack} />

        <div className="mt-3 text-center">
          <h1 className="text-[24px] font-black text-neutral-900 leading-tight">
            أي شكل أقرب لجسمك الحالي؟
          </h1>
          <p className="mt-1.5 text-[12.5px] text-neutral-500 leading-relaxed px-2">
            اختر الشكل الأقرب لك حتى أخصص لك الخطة المناسبة.
          </p>
        </div>

        <div className="male-goal-pop-grid mt-1 grid grid-cols-2 gap-x-2 gap-y-2 flex-1 min-h-0 content-start overflow-y-auto overflow-x-hidden pt-2 pb-3">
          {BODY_TYPES.map((b, i) => (
            <MaleGoalPopCard
              key={b.id}
              label={b.title}
              sub={b.sub}
              image={b.img}
              active={selected === b.id}
              index={i}
              onClick={() => {
                triggerSelectionHaptic();
                setSelected(b.id);
              }}
            />
          ))}
        </div>

        <DelayedExplainBubble
          title="لماذا نسأل هذا؟"
          body="اختبارك يساعدنا على تحليل حالتك بدقة وبناء خطة مناسبة لجسمك وهدفك."
        />

        <button
          type="button"
          disabled={!selected}
          onClick={() => selected && onNext(selected)}
          className={`mt-2.5 w-full rounded-full py-4 text-white text-base font-black flex items-center justify-center gap-3 transition-all ${selected ? "active:scale-[0.98]" : "opacity-50 cursor-not-allowed"}`}
          style={{
            background: "linear-gradient(180deg,#FF8534,#FF6B00)",
            boxShadow: selected
              ? "0 14px 30px -10px rgba(255,107,0,0.55), 0 0 0 6px rgba(255,107,0,0.08)"
              : "none",
          }}
        >
          <span>متابعة</span>
          <ArrowLeft className="h-5 w-5" strokeWidth={2.6} />
        </button>

        <div className="mt-2 flex items-center justify-center gap-2 text-[11.5px] text-neutral-500">
          <Lock className="h-3.5 w-3.5" style={{ color: "#FF6B00" }} />
          <span>معلوماتك تبقى خاصة وآمنة</span>
        </div>
      </div>

      <style>{`
        @keyframes fadeIn{from{opacity:0}to{opacity:1}}
        @keyframes fadeUp{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:translateY(0)}}
      `}</style>
    </div>
  );
}

const FEMALE_BODY_TYPES = [
  { id: "needs_toning", title: "جسم يحتاج شد", sub: "ترهلات خفيفة في البطن أو الذراعين والجسم", img: femaleBodyNeedsToningImg },
  { id: "belly_fat_light", title: "كرش خفيفة", sub: "دهون بسيطة في منطقة البطن فقط", img: femaleBodyLightBellyImg },
  { id: "slim", title: "نحيفة", sub: "وزن أقل من الطبيعي ودهون قليلة جداً", img: fbodySlim },
  { id: "overweight", title: "جسم ممتلئ بدهون", sub: "زيادة واضحة في الوزن وتراكم الدهون", img: fbodyOverweight },
  { id: "athletic", title: "جسم رياضي", sub: "جسم مشدود وعضلات بارزة وقوام رياضي", img: fbodyAthletic },
  { id: "body_shaping", title: "عدم تناسق الأرداف", sub: "أرغب بجسم أكثر تناسقاً وخصراً أنحف", img: femaleBodyGlutesImg },
];

function FemaleBodyTypeScreen({ onBack, onNext }: { onBack: () => void; onNext: (bodyType: string) => void }) {
  const [selected, setSelected] = useState<string | null>(null);
  const ORANGE = "#FF6B00";

  return (
    <div
      className="relative w-full h-full overflow-hidden"
      style={{ backgroundColor: "#FAF8F5", animation: "fadeIn .35s ease-out" }}
    >
      <div className="relative h-full flex flex-col px-5 pt-3 pb-3">
        <ProgressHeader step="femaleBodyType" onBack={onBack} />

        {/* Title */}
        <div className="mt-3 text-center" style={{ animation: "fadeUp .5s ease-out" }}>
          <h1 className="text-[22px] font-extrabold text-[#1F1F1F] leading-tight">
            أي شكل أقرب لجسمك الحالي؟
          </h1>
          <p className="mt-1.5 text-[12.5px] text-gray-500 font-medium">
            اختري الشكل الأقرب لك حتى أخصص لك الخطة المثالية.
          </p>
          <div className="mx-auto mt-1.5 h-[3px] w-10 rounded-full" style={{ background: ORANGE }} />
        </div>

        {/* Grid */}
        <div className="mt-3 grid grid-cols-3 gap-2 flex-1 min-h-0">
          {FEMALE_BODY_TYPES.map((b, i) => {
            const active = selected === b.id;
            return (
              <button
                key={b.id}
                onClick={() => {
                  triggerSelectionHaptic();
                  setSelected(b.id);
                }}
                className="relative rounded-[18px] bg-white p-1.5 flex flex-col items-center transition-all duration-250"
                style={{
                  border: `2px solid ${active ? ORANGE : "rgba(0,0,0,0.04)"}`,
                  boxShadow: active
                    ? "0 12px 28px -12px rgba(255,107,0,0.45), 0 4px 12px -6px rgba(0,0,0,0.08)"
                    : "0 6px 16px -10px rgba(0,0,0,0.14), 0 2px 4px -2px rgba(0,0,0,0.05)",
                  transform: active ? "scale(1.03)" : "scale(1)",
                  animation: `fadeUp .5s ease-out ${i * 50}ms both`,
                }}
              >
                <div className="w-full rounded-[12px] overflow-hidden bg-[linear-gradient(180deg,#FFF8F4_0%,#FDE9E2_100%)] aspect-[3/4]">
                  <img
                    src={b.img}
                    alt={b.title}
                    loading="lazy"
                    className="w-full h-full object-contain object-bottom p-0.5"
                  />
                </div>
                <div className="mt-1 text-[11px] font-extrabold text-[#1F1F1F] text-center leading-tight px-0.5 line-clamp-2">
                  {b.title}
                </div>
                <div className="text-[9px] text-gray-500 font-medium text-center leading-tight px-0.5 line-clamp-2 mt-0.5">
                  {b.sub}
                </div>
              </button>
            );
          })}
        </div>

        <DelayedExplainBubble
          title="لماذا نسألك هذا؟"
          body="اختيارك يساعدنا على تحليل حالتك بدقة وبناء خطة مناسبة لجسمك وهدفك."
        />

        {/* CTA */}
        <div className="mt-2.5">
          <button
            disabled={!selected}
            onClick={() => selected && onNext(selected)}
            className="w-full h-[54px] rounded-[18px] flex items-center justify-center gap-2 text-white text-[17px] font-extrabold transition-all duration-200 active:scale-[0.98]"
            style={{
              background: selected ? `linear-gradient(135deg, #FF8A3D 0%, ${ORANGE} 100%)` : "#E5D9CC",
              boxShadow: selected ? "0 14px 30px -10px rgba(255,107,0,0.55)" : "none",
              opacity: selected ? 1 : 0.7,
            }}
          >
            <span>متابعة</span>
            <ArrowLeft size={20} />
          </button>
          <div className="mt-1.5 flex items-center justify-center gap-1.5 text-[11.5px] text-gray-500">
            <Lock size={12} />
            <span>معلوماتك تبقى خاصة وآمنة</span>
          </div>
        </div>
      </div>
    </div>
  );
}

type TrainingEnvironmentValue = "home" | "gym" | "anywhere";

const TRAINING_ENVIRONMENTS: {
  id: Exclude<TrainingEnvironmentValue, "anywhere">;
  title: string;
  desc: string;
  image: string;
}[] = [
  {
    id: "home",
    title: "المنزل",
    desc: "تمارين باستخدام وزن الجسم أو المعدات المنزلية المتوفرة.",
    image: trainingEnvHomeImg,
  },
  {
    id: "gym",
    title: "النادي الرياضي",
    desc: "برنامج يعتمد على أجهزة النادي والأوزان الحرة لتحقيق أفضل النتائج.",
    image: trainingEnvGymImg,
  },
];

function TrainingEnvironmentScreen({
  initialValue,
  onBack,
  onNext,
}: {
  initialValue?: TrainingEnvironmentValue;
  onBack: () => void;
  onNext: (value: TrainingEnvironmentValue) => void;
}) {
  const ORANGE = "#FF6B00";
  const initialSelected =
    initialValue === "home" || initialValue === "gym" ? initialValue : null;
  const [selected, setSelected] = useState<TrainingEnvironmentValue | null>(initialSelected);

  return (
    <div
      className="relative w-full h-full overflow-hidden"
      style={{
        backgroundColor: "#FAF8F5",
        backgroundImage: `url(${gymBg})`,
        backgroundSize: "cover",
        backgroundPosition: "center",
        animation: "fadeIn .35s ease-out",
      }}
    >
      <div
        className="absolute inset-0"
        style={{
          background:
            "linear-gradient(180deg, rgba(250,248,245,0.88) 0%, rgba(250,248,245,0.94) 60%, rgba(250,248,245,0.98) 100%)",
        }}
      />

      <div className="relative h-full flex flex-col px-5 pt-3 pb-3">
        <ProgressHeader step="trainingEnvironment" onBack={onBack} />

        {/* Title */}
        <div className="mt-4 text-center" style={{ animation: "fadeUp .5s ease-out" }}>
          <h1 className="text-[24px] font-extrabold leading-tight text-[#1F1F1F]">أين ستتدرب؟</h1>
          <p className="mt-2 px-3 text-[13px] font-medium leading-relaxed text-gray-500">
            اختر المكان الذي يناسبك وسنجهز لك برنامج مثالي.
          </p>
          <div className="mx-auto mt-2 h-[3px] w-10 rounded-full" style={{ background: ORANGE }} />
        </div>

        {/* Options */}
        <div className="mt-3.5 flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto pb-1">
          {TRAINING_ENVIRONMENTS.map((env, i) => {
            const active = selected === env.id;
            return (
              <button
                key={env.id}
                type="button"
                onClick={() => {
                  triggerSelectionHaptic();
                  setSelected(env.id);
                }}
                aria-pressed={active}
                className="relative w-full overflow-hidden rounded-[20px] p-3 text-right transition-all duration-200 active:scale-[0.99]"
                style={{
                  background: active ? "rgba(255,245,235,0.95)" : "#FFFFFF",
                  border: `2px solid ${active ? ORANGE : "rgba(0,0,0,0.05)"}`,
                  boxShadow: active
                    ? "0 14px 32px -14px rgba(255,107,0,0.35), 0 4px 10px -6px rgba(0,0,0,0.06)"
                    : "0 8px 20px -14px rgba(0,0,0,0.12), 0 2px 5px -3px rgba(0,0,0,0.04)",
                  animation: `fadeUp .5s ease-out ${i * 70}ms both`,
                }}
              >
                <div
                  className="absolute left-3 top-3 grid place-items-center rounded-full transition-all duration-200"
                  style={{
                    width: 22,
                    height: 22,
                    background: active ? ORANGE : "transparent",
                    border: active ? "none" : "1.5px solid #D1D5DB",
                    boxShadow: active ? "0 4px 10px -4px rgba(255,107,0,0.55)" : "none",
                  }}
                >
                  {active ? <Check size={13} className="text-white" strokeWidth={3} /> : null}
                </div>

                <div className="flex flex-row-reverse items-center gap-3 pr-1">
                  <div className="h-[74px] w-[74px] shrink-0 overflow-hidden rounded-2xl bg-[#F4F1EC]">
                    <img
                      src={env.image}
                      alt=""
                      className="h-full w-full object-cover"
                      draggable={false}
                    />
                  </div>
                  <div className="min-w-0 flex-1 text-right">
                    <div className="text-[16px] font-extrabold leading-tight text-[#1F1F1F]">
                      {env.title}
                    </div>
                    <p className="mt-1 text-[11.5px] font-medium leading-snug text-gray-500">
                      {env.desc}
                    </p>
                  </div>
                </div>
              </button>
            );
          })}

          <QuizImportantInfoNote
            layout="stacked"
            label="لماذا نحتاج هذه المعلومة؟"
            text="لمساعدتنا على اختيار التمارين والمعدات المناسبة وتصميم برنامج يتوافق مع مكان تدريبك."
          />
        </div>

        {/* CTA */}
        <div className="mt-auto pt-2.5">
          <button
            type="button"
            disabled={!selected}
            onClick={() => selected && onNext(selected)}
            className="flex h-[56px] w-full items-center justify-center gap-2 rounded-[18px] text-[17px] font-extrabold text-white transition-all duration-200 active:scale-[0.98]"
            style={{
              background: selected ? `linear-gradient(135deg, #FF8A3D 0%, ${ORANGE} 100%)` : "#E5D9CC",
              boxShadow: selected ? "0 14px 30px -10px rgba(255,107,0,0.55)" : "none",
              opacity: selected ? 1 : 0.7,
            }}
          >
            <span>التالي</span>
            <ArrowLeft size={20} />
          </button>
        </div>
      </div>

      <style>{`
        @keyframes fadeIn{from{opacity:0}to{opacity:1}}
        @keyframes fadeUp{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:translateY(0)}}
      `}</style>
    </div>
  );
}

function AnalysisScreen({ onBack, onDone }: { onBack: () => void; onDone: () => void }) {
  const [pct, setPct] = useState(0);
  const DURATION = 2500;

  useEffect(() => {
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const elapsed = now - start;
      const p = Math.min(100, Math.round((elapsed / DURATION) * 100));
      setPct(p);
      if (elapsed < DURATION) {
        raf = requestAnimationFrame(tick);
      } else {
        setTimeout(() => onDone(), 200);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [onDone]);

  const thresholds = [25, 50, 75, 90, 100];
  const stepStatus = (i: number): "done" | "loading" | "pending" => {
    if (pct >= thresholds[i]) return "done";
    const prev = i === 0 ? 0 : thresholds[i - 1];
    if (pct >= prev) return "loading";
    return "pending";
  };

  const items = [
    { title: "فهم هدفك الحالي", sub: "أحلل هدفك وأولوياتك تحقيقه", icon: <Target size={22} className="text-[#FF6B00]" /> },
    { title: "مقارنة حالتك بنتائج متدربين مشابهين", sub: "أقارن وضعك الحالي بنتائج حقيقية لمتدربين لديهم هدف مشابه", icon: <BarsIcon /> },
    { title: "اختيار أفضل استراتيجية لك", sub: "أختار الاستراتيجية الأكثر فعالية لتحقيق هدفك", icon: <BrainIcon2 /> },
    { title: "تحديد الخطة المناسبة لجسمك", sub: "أختار الخطة التي تناسب جسمك وهدفك ونمط حياتك", icon: <ClipboardIcon /> },
    { title: "تجهيز برنامجك الخاص", sub: "أجهز برنامجك خطوة بخطوة مع جميع التفاصيل", icon: <ClipboardStarIcon /> },
  ];

  const R = 70;
  const C = 2 * Math.PI * R;
  const dash = (pct / 100) * C;

  return (
    <div className="absolute inset-0 flex flex-col" style={{ backgroundColor: "#FAF8F5", fontFamily: FONT }}>
      {/* Header */}
      <div className="px-4 pt-3 pb-2 shrink-0">
        <ProgressHeader step="analysis" onBack={onBack} />
      </div>

      <div className="flex-1 overflow-hidden px-4 flex flex-col">
        {/* Title */}
        <div className="text-center mt-1.5">
          <h1 className="text-[19px] font-bold text-gray-900 leading-tight">
            لحظة... جاري تجهيز برنامجك الخاص <span className="inline-block">✨</span>
          </h1>
          <p className="text-[12px] text-gray-600 mt-1 leading-snug px-4">
            أراجع هدفك وحالتك الحالية لاختيار الخطة الأنسب <span className="text-[#FF6B00] font-bold">لجسمك وهدفك</span>.
          </p>
        </div>

        {/* Progress ring */}
        <div className="relative flex items-center justify-center my-1.5">
          {/* sparkles */}
          <Sparkles size={12} className="absolute text-[#FFB37A]/70 top-2 left-6 animate-pulse" />
          <Sparkles size={10} className="absolute text-[#FFB37A]/60 bottom-3 right-7 animate-pulse" style={{ animationDelay: "0.4s" }} />
          <Sparkles size={14} className="absolute text-[#FFB37A]/50 top-8 right-2 animate-pulse" style={{ animationDelay: "0.8s" }} />
          <Sparkles size={9} className="absolute text-[#FFB37A]/60 bottom-6 left-2 animate-pulse" style={{ animationDelay: "1.2s" }} />
          <svg width="170" height="170" viewBox="0 0 170 170">
            <defs>
              <linearGradient id="ringGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#FF8A3D" />
                <stop offset="100%" stopColor="#FF5A00" />
              </linearGradient>
            </defs>
            <circle cx="85" cy="85" r={R} fill="none" stroke="#FCE6D4" strokeWidth="12" />
            <circle
              cx="85" cy="85" r={R} fill="none"
              stroke="url(#ringGrad)" strokeWidth="12" strokeLinecap="round"
              strokeDasharray={`${dash} ${C - dash}`}
              transform="rotate(-90 85 85)"
              style={{ transition: "stroke-dasharray 80ms linear" }}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <div className="flex items-baseline">
              <span className="text-[36px] font-black text-gray-900 leading-none tabular-nums">{pct}</span>
              <span className="text-[16px] font-bold text-gray-700 mr-0.5">%</span>
            </div>
            <span className="text-[11px] text-gray-500 mt-0.5">...جاري التحضير</span>
          </div>
        </div>

        {/* Checklist */}
        <div className="relative flex-1 min-h-0 mt-1">
          <div className="absolute right-[10px] top-3 bottom-3 w-px bg-gray-200" />
          <div className="flex flex-col gap-1.5">
            {items.map((it, i) => {
              const status = stepStatus(i);
              return (
                <div key={i} className="flex items-center gap-2">
                  <div className={`w-2.5 h-2.5 rounded-full shrink-0 z-10 ${status === "pending" ? "bg-gray-300" : "bg-[#FF6B00]"}`} />
                  <div className="flex-1 bg-white rounded-xl px-2.5 py-2 shadow-[0_2px_10px_rgba(0,0,0,0.04)] flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-lg bg-[#FFF1E5] flex items-center justify-center shrink-0">
                      {it.icon}
                    </div>
                    <div className="flex-1 min-w-0 text-right">
                      <div className="text-[12.5px] font-bold text-gray-900 leading-tight">{it.title}</div>
                      <div className="text-[10.5px] text-gray-500 leading-snug line-clamp-2">{it.sub}</div>
                    </div>
                    <div className="w-6 h-6 shrink-0 flex items-center justify-center">
                      {status === "done" && (
                        <div className="w-6 h-6 rounded-full border-2 border-[#FF6B00] flex items-center justify-center">
                          <Check size={14} className="text-[#FF6B00]" strokeWidth={3} />
                        </div>
                      )}
                      {status === "loading" && (
                        <div className="w-5 h-5 rounded-full border-2 border-[#FF6B00] border-t-transparent animate-spin" />
                      )}
                      {status === "pending" && (
                        <div className="w-5 h-5 rounded-full border-2 border-dashed border-gray-300" />
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Coach card */}
        <div className="relative mt-1.5 rounded-2xl bg-gradient-to-l from-[#FFF1E5] to-[#FFF7EF] p-2 flex items-center gap-2 overflow-hidden shrink-0">
          <Lock size={56} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#FF6B00]/10" />
          <div className="relative w-12 h-12 rounded-full bg-white overflow-hidden shrink-0 shadow">
            <img src={coachImg} alt="Coach Hakim" className="w-full h-full object-cover" />
            <div className="absolute -bottom-0.5 -left-0.5 w-4 h-4 rounded-full bg-[#FF6B00] border-2 border-white flex items-center justify-center">
              <Check size={8} className="text-white" strokeWidth={4} />
            </div>
          </div>
          <div className="flex-1 text-right">
            <div className="text-[12px] font-bold text-gray-900 flex items-center justify-end gap-1">
              <span>خصوصيتك محمية بضمانات معقولة</span>
              <Lock size={11} className="text-[#FF6B00]" />
            </div>
            <p className="text-[10.5px] text-gray-600 leading-snug">جميع بياناتك محمية ولن يتم مشاركتها مع أي جهة خارجية نهائياً.</p>
          </div>
        </div>
      </div>

      {/* Bottom strip */}
      <div className="shrink-0 mt-1.5 mx-4 mb-2 rounded-xl bg-[#FFF1E5] px-3 py-2 flex items-center justify-center gap-1.5">
        <Lightbulb size={14} className="text-[#FF6B00]" />
        <p className="text-[11.5px] text-gray-700 text-center">
          أنت في <span className="text-[#FF6B00] font-bold">الخطوة الأخيرة!</span> بعد التحضير ستستلم برنامجك مباشرة.
        </p>
      </div>
    </div>
  );
}

function BarsIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#FF6B00" strokeWidth="2.2" strokeLinecap="round">
      <line x1="6" y1="18" x2="6" y2="14" />
      <line x1="12" y1="18" x2="12" y2="10" />
      <line x1="18" y1="18" x2="18" y2="6" />
    </svg>
  );
}
function BrainIcon2() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#FF6B00" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 4a3 3 0 0 0-3 3v1a3 3 0 0 0-2 5 3 3 0 0 0 2 5v1a3 3 0 0 0 3 3h1V4H9z" />
      <path d="M15 4a3 3 0 0 1 3 3v1a3 3 0 0 1 2 5 3 3 0 0 1-2 5v1a3 3 0 0 1-3 3h-1V4h1z" />
    </svg>
  );
}
function ClipboardIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#FF6B00" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="6" y="4" width="12" height="17" rx="2" />
      <path d="M9 3h6v3H9z" />
      <line x1="9" y1="11" x2="15" y2="11" />
      <line x1="9" y1="15" x2="13" y2="15" />
    </svg>
  );
}
function ClipboardStarIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#FF6B00" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="6" y="4" width="12" height="17" rx="2" />
      <path d="M9 3h6v3H9z" />
      <path d="M12 10l1.2 2.4 2.6.4-1.9 1.8.4 2.6L12 16l-2.3 1.2.4-2.6-1.9-1.8 2.6-.4z" fill="#FF6B00" stroke="none" />
    </svg>
  );
}

const COUNTRIES: { code: string; name: string; dial: string; flag: string; cities: string[] }[] = [
  { code: "ae", name: "الإمارات العربية المتحدة", dial: "+971", flag: "🇦🇪", cities: ["دبي", "أبوظبي", "الشارقة", "عجمان", "رأس الخيمة", "الفجيرة", "أم القيوين", "العين"] },
  { code: "sa", name: "المملكة العربية السعودية", dial: "+966", flag: "🇸🇦", cities: ["الرياض", "جدة", "مكة المكرمة", "المدينة المنورة", "الدمام", "الخبر", "الطائف", "تبوك", "أبها", "حائل"] },
  { code: "kw", name: "الكويت", dial: "+965", flag: "🇰🇼", cities: ["مدينة الكويت", "حولي", "الفروانية", "الأحمدي", "الجهراء", "مبارك الكبير"] },
  { code: "qa", name: "قطر", dial: "+974", flag: "🇶🇦", cities: ["الدوحة", "الريان", "الوكرة", "الخور", "أم صلال"] },
  { code: "bh", name: "البحرين", dial: "+973", flag: "🇧🇭", cities: ["المنامة", "المحرق", "الرفاع", "مدينة عيسى", "مدينة حمد"] },
  { code: "om", name: "عمان", dial: "+968", flag: "🇴🇲", cities: ["مسقط", "صلالة", "صحار", "نزوى", "صور"] },
  { code: "eg", name: "مصر", dial: "+20", flag: "🇪🇬", cities: ["القاهرة", "الإسكندرية", "الجيزة", "شبرا الخيمة", "بورسعيد", "السويس", "المنصورة", "طنطا", "أسيوط"] },
  { code: "jo", name: "الأردن", dial: "+962", flag: "🇯🇴", cities: ["عمّان", "الزرقاء", "إربد", "العقبة", "السلط"] },
  { code: "lb", name: "لبنان", dial: "+961", flag: "🇱🇧", cities: ["بيروت", "طرابلس", "صيدا", "صور", "زحلة"] },
  { code: "iq", name: "العراق", dial: "+964", flag: "🇮🇶", cities: ["بغداد", "البصرة", "الموصل", "أربيل", "النجف", "كربلاء"] },
  { code: "ma", name: "المغرب", dial: "+212", flag: "🇲🇦", cities: ["الدار البيضاء", "الرباط", "سلا", "فاس", "مراكش", "طنجة", "أكادير", "وجدة", "القنيطرة", "مكناس", "تطوان", "الصويرة", "العيون", "الناظور", "الجديدة", "بني ملال", "خريبكة", "آسفي", "تازة", "الرشيدية", "ورزازات", "الحسيمة", "العرائش", "القصر الكبير", "تارودانت", "برشيد", "سطات", "إفران", "أزرو", "خنيفرة", "الداخلة", "تيزنيت", "كلميم", "بوجدور", "الفنيدق", "المحمدية", "تمارة", "بركان", "تاوريرت"] },
  { code: "dz", name: "الجزائر", dial: "+213", flag: "🇩🇿", cities: ["الجزائر", "وهران", "قسنطينة", "عنابة", "البليدة"] },
  { code: "tn", name: "تونس", dial: "+216", flag: "🇹🇳", cities: ["تونس", "صفاقس", "سوسة", "بنزرت", "القيروان"] },
  { code: "ly", name: "ليبيا", dial: "+218", flag: "🇱🇾", cities: ["طرابلس", "بنغازي", "مصراتة", "الزاوية", "البيضاء"] },
  { code: "ye", name: "اليمن", dial: "+967", flag: "🇾🇪", cities: ["صنعاء", "عدن", "تعز", "الحديدة", "إب"] },
  { code: "sd", name: "السودان", dial: "+249", flag: "🇸🇩", cities: ["الخرطوم", "أم درمان", "بورتسودان", "كسلا"] },
  { code: "sy", name: "سوريا", dial: "+963", flag: "🇸🇾", cities: ["دمشق", "حلب", "حمص", "اللاذقية", "حماة"] },
  { code: "ps", name: "فلسطين", dial: "+970", flag: "🇵🇸", cities: ["القدس", "غزة", "رام الله", "الخليل", "نابلس"] },
  { code: "tr", name: "تركيا", dial: "+90", flag: "🇹🇷", cities: ["إسطنبول", "أنقرة", "إزمير", "بورصة", "أنطاليا"] },
  { code: "us", name: "الولايات المتحدة", dial: "+1", flag: "🇺🇸", cities: ["نيويورك", "لوس أنجلوس", "شيكاغو", "هيوستن", "ميامي"] },
  { code: "gb", name: "المملكة المتحدة", dial: "+44", flag: "🇬🇧", cities: ["لندن", "مانشستر", "برمنغهام", "ليفربول", "غلاسكو"] },
  { code: "ca", name: "كندا", dial: "+1", flag: "🇨🇦", cities: ["تورنتو", "مونتريال", "فانكوفر", "كالغاري", "أوتاوا"] },
  { code: "de", name: "ألمانيا", dial: "+49", flag: "🇩🇪", cities: ["برلين", "هامبورغ", "ميونخ", "كولونيا", "فرانكفورت"] },
  { code: "fr", name: "فرنسا", dial: "+33", flag: "🇫🇷", cities: ["باريس", "مرسيليا", "ليون", "تولوز", "نيس"] },
];

const OTHER_COUNTRY = {
  code: "other",
  name: "دولة أخرى",
  dial: "+",
  flag: "🌍",
  cities: [] as string[],
};

function isQuizEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

function ensureQuizFieldVisible(target: EventTarget | null) {
  const el = target instanceof HTMLElement ? target : null;
  if (!el) return;
  requestAnimationFrame(() => {
    el.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "auto" });
  });
}

/** Lead + onboarding draft save shared by the chat quiz and the classic contact screen. */
async function saveQuizContact(
  quizAnswers: QuizAnswersInput,
  contact: QuizChatContact,
  oauthSessionKnown?: boolean,
) {
  const isOther = contact.countryCode === "other";
  const selectedCountry = isOther ? OTHER_COUNTRY : COUNTRIES.find((c) => c.code === contact.countryCode);
  const dial = isOther ? `+${contact.customDial.trim()}` : (selectedCountry?.dial ?? "");
  const fullPhone = `${dial} ${contact.phone.trim()}`.trim();
  const contactPayload = {
    fullName: contact.name.trim(),
    email: contact.email.trim(),
    phone: fullPhone,
    city: "",
    country: selectedCountry?.name ?? contact.countryCode,
    locationPreference: "remote" as const,
  };

  await createLead(buildLeadInsertFromQuiz(quizAnswers, contactPayload));

  await createOnboardingDraft({
    email: contactPayload.email,
    full_name: contactPayload.fullName,
    phone: contactPayload.phone,
    country: contactPayload.country,
    city: contactPayload.city,
    goal: quizAnswers.goalId ?? undefined,
    // Persist quiz training place for Strategy Matrix — not dubai/remote contact preference.
    training_type: quizAnswers.trainingEnvironment ?? undefined,
    location_preference: quizAnswers.trainingEnvironment ?? contactPayload.locationPreference,
    answers: buildQuizAnswersPayload({
      ...quizAnswers,
      userLocation: contactPayload.locationPreference,
      lastStep: "contact",
    }),
  });

  let oauthSession = oauthSessionKnown;
  if (oauthSession === undefined) {
    const { data } = await supabase.auth.getUser();
    oauthSession = Boolean(data.user && userHasOAuthIdentity(data.user));
  }
  if (oauthSession) {
    try {
      await syncOnboardingDisplayName(contactPayload.fullName);
    } catch (syncError) {
      console.error("[quiz] oauth display name sync failed:", syncError);
    }
  }

  return contactPayload;
}

const INVESTMENT_SHORT_DESC: Record<string, string> = {
  premium: "وجبات متنوعة ومكونات أفضل",
  standard: "تنويع عملي تقدر تلتزم به",
  budget: "وجبات اقتصادية بنفس النتيجة",
};

let quizChatOptionsCache: QuizChatProps["options"] | null = null;
/** Same option data and images as the classic quiz screens (single source). */
function getQuizChatOptions(): QuizChatProps["options"] {
  if (quizChatOptionsCache) return quizChatOptionsCache;
  const asOption = (o: { id: string; label?: string; title?: string; image?: string; img?: string; imageSrc?: string; desc?: string }) => ({
    id: o.id,
    label: o.label ?? o.title ?? o.id,
    image: o.image ?? o.img ?? o.imageSrc,
    desc: o.desc,
  });
  quizChatOptionsCache = {
    genderImages: { male: maleImg, female: femaleImg },
    goals: { male: GOALS.map(asOption), female: FEMALE_GOALS.map(asOption) },
    challenges: { male: CHALLENGES.map(asOption), female: FEMALE_CHALLENGES.map(asOption) },
    bodyTypes: { male: BODY_TYPES.map(asOption), female: FEMALE_BODY_TYPES.map(asOption) },
    activities: ACTIVITIES.map((a) => ({ id: a.id, label: a.label, desc: a.desc })),
    investment: INVESTMENT_OPTIONS.map((o) => ({ id: o.id, label: o.title, desc: INVESTMENT_SHORT_DESC[o.id] })),
    injuries: INJURY_OPTIONS.map((o) => ({ id: o.id, label: o.title, image: o.imageSrc })),
    environments: TRAINING_ENVIRONMENTS.map((o) => ({ id: o.id, label: o.title, image: o.image })),
    countries: COUNTRIES.map(({ code, name, dial, flag }) => ({ code, name, dial, flag })),
    otherCountry: { ...OTHER_COUNTRY, flag: "🌍" },
  };
  return quizChatOptionsCache;
}

function ContactScreen({ quizAnswers, onBack, onDone }: { quizAnswers: QuizAnswersInput; onBack: () => void; onDone: (name: string, email: string, isDubai: boolean, phone: string, city: string) => void }) {
  const ORANGE = "#FF6B00";
  const [phase, setPhase] = useState<"identity" | "phone">("identity");
  const [showOverlay, setShowOverlay] = useState(true);
  const [fadingOverlay, setFadingOverlay] = useState(false);
  const [overlayProgress, setOverlayProgress] = useState(0);
  const [form, setForm] = useState({ name: "", email: "", phone: "", country: "ae", customDial: "" });
  const [oauthSession, setOauthSession] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [countryOpen, setCountryOpen] = useState(false);
  const [countryQuery, setCountryQuery] = useState("");
  const [fieldFocused, setFieldFocused] = useState(false);
  const [keyboardPad, setKeyboardPad] = useState(0);
  const contactScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const DURATION = 2500;
    const start = Date.now();
    const tick = setInterval(() => {
      const p = Math.min(100, ((Date.now() - start) / DURATION) * 100);
      setOverlayProgress(p);
      if (p >= 100) clearInterval(tick);
    }, 40);
    const tFade = setTimeout(() => setFadingOverlay(true), DURATION - 350);
    const tHide = setTimeout(() => setShowOverlay(false), DURATION);
    return () => { clearInterval(tick); clearTimeout(tFade); clearTimeout(tHide); };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const { data } = await supabase.auth.getUser();
      if (cancelled || !data.user) return;
      if (!userHasOAuthIdentity(data.user)) return;
      const oauthEmail = (data.user.email ?? "").trim().toLowerCase();
      setOauthSession(true);
      setForm((prev) => ({
        ...prev,
        email: oauthEmail || prev.email,
      }));
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // iOS/Android soft keyboard: keep focused field above the keyboard inside the fixed quiz shell.
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const sync = () => {
      const inset = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      setKeyboardPad(inset > 48 ? inset : 0);
    };
    vv.addEventListener("resize", sync);
    vv.addEventListener("scroll", sync);
    sync();
    return () => {
      vv.removeEventListener("resize", sync);
      vv.removeEventListener("scroll", sync);
    };
  }, []);

  const compactForKeyboard = fieldFocused || keyboardPad > 0;

  const onFieldFocus = (event: FocusEvent<HTMLElement>) => {
    setFieldFocused(true);
    ensureQuizFieldVisible(event.target);
  };
  const onFieldBlur = () => {
    // Delay so tap on CTA still works before compact layout expands.
    window.setTimeout(() => {
      const active = document.activeElement;
      if (active instanceof HTMLInputElement && contactScrollRef.current?.contains(active)) return;
      setFieldFocused(false);
    }, 80);
  };

  // Re-center the focused field after the soft keyboard finishes resizing.
  useEffect(() => {
    if (keyboardPad <= 0) return;
    const active = document.activeElement;
    if (!(active instanceof HTMLElement)) return;
    if (!contactScrollRef.current?.contains(active)) return;
    ensureQuizFieldVisible(active);
  }, [keyboardPad]);

  const isOtherCountry = form.country === "other";
  const country = isOtherCountry
    ? OTHER_COUNTRY
    : (COUNTRIES.find((c) => c.code === form.country) ?? COUNTRIES[0]);
  const filteredCountries = countryQuery
    ? COUNTRIES.filter((c) => c.name.includes(countryQuery) || c.dial.includes(countryQuery))
    : COUNTRIES;
  const showOtherCountry =
    !countryQuery
    || OTHER_COUNTRY.name.includes(countryQuery)
    || "اخرى".includes(countryQuery)
    || "أخرى".includes(countryQuery)
    || "other".includes(countryQuery.toLowerCase());

  const canContinueIdentity =
    form.name.trim().length >= 2 && (oauthSession ? Boolean(form.email.trim()) : isQuizEmail(form.email));
  const canSubmitPhone = form.phone.trim().length >= 7 && (!isOtherCountry || form.customDial.trim().length >= 1);

  const submitLead = async () => {
    if (!canSubmitPhone || submitting) return;
    setSubmitting(true);

    try {
      const contactPayload = await saveQuizContact(
        quizAnswers,
        { name: form.name, email: form.email, countryCode: form.country, customDial: form.customDial, phone: form.phone },
        oauthSession,
      );
      const fullPhone = contactPayload.phone;

      onDone(
        contactPayload.fullName,
        contactPayload.email,
        false,
        fullPhone,
        "",
      );
    } catch (error) {
      console.error("Failed to save lead:", error);
      alert("حدث خطأ في حفظ بياناتك. حاول مرة أخرى.");
      setSubmitting(false);
    }
  };

  return (
    <div className="relative flex h-full min-h-0 w-full flex-col animate-[fadeIn_.5s_ease-out]">
      <GymBackdrop />
      {showOverlay && (
        <div
          role="button"
          tabIndex={0}
          onClick={() => {
            setFadingOverlay(true);
            window.setTimeout(() => setShowOverlay(false), 200);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              setFadingOverlay(true);
              window.setTimeout(() => setShowOverlay(false), 200);
            }
          }}
          className={`absolute inset-0 z-50 flex flex-col items-center justify-center px-8 text-center transition-opacity duration-300 ${fadingOverlay ? "opacity-0" : "opacity-100"}`}
          style={{ background: "linear-gradient(180deg, #FFF8F1 0%, #FAF8F5 100%)" }}
        >
          <div className="grid h-20 w-20 place-items-center rounded-full mb-6 animate-scale-in" style={{ background: "rgba(255,107,0,0.12)" }}>
            <Check className="h-10 w-10" style={{ color: ORANGE }} strokeWidth={3} />
          </div>
          <h1 className="text-2xl font-black text-neutral-900 leading-snug animate-fade-in">تهانينا! 🎉 تم تحليل بياناتك بنجاح</h1>
          <p
            className="mt-4 max-w-sm font-[Tajawal] text-[14px] font-bold leading-7 animate-fade-in"
            style={{ color: ORANGE }}
          >
            نقوم الآن بتحليل بياناتك بعناية لبناء برنامج يوافق أهدافك ونمط حياتك.
          </p>
          <p className="mt-4 max-w-sm text-[14px] leading-7 text-neutral-600 animate-fade-in">
            خطط ذكية، تمارين مناسبة، وتغذية متوازنة... كل ذلك سيتم تصميمه خصيصاً من أجلك.
          </p>
          <div className="mt-8 w-full max-w-xs h-2 rounded-full overflow-hidden" style={{ background: "rgba(255,107,0,0.15)" }}>
            <div className="h-full rounded-full transition-[width] duration-100 ease-linear" style={{ width: `${overlayProgress}%`, background: `linear-gradient(90deg, ${ORANGE} 0%, #FFB547 100%)` }} />
          </div>
          <div className="mt-2 text-[11.5px] text-neutral-500">لحظات...</div>
        </div>
      )}

      <div
        className="relative flex min-h-0 h-full flex-col px-5 pt-3"
        style={{ paddingBottom: Math.max(12, keyboardPad > 0 ? keyboardPad + 8 : 12) }}
      >
        <ProgressHeader
          step="contact"
          onBack={() => {
            if (phase === "phone") setPhase("identity");
            else onBack();
          }}
        />

        <div
          ref={contactScrollRef}
          className="mt-2 flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-y-contain [-webkit-overflow-scrolling:touch]"
          style={{ paddingBottom: compactForKeyboard ? 8 : 12 }}
        >
          {!compactForKeyboard ? (
            <div className="mt-2 text-center">
              <h1 className="font-[Tajawal] text-[25px] font-black leading-[1.25] text-neutral-900">
                لقد وجدت
                <br />
                <span className="program-match-title relative inline-block pb-2" style={{ color: ORANGE }}>
                  البرنامج المناسب لك
                  <span className="program-match-lines" aria-hidden="true">
                    <span className="program-match-line program-match-line-1" />
                    <span className="program-match-line program-match-line-2" />
                  </span>
                </span>
              </h1>
              <p className="mx-auto mt-3 max-w-[280px] text-[13px] leading-7 text-neutral-600">
                بناءً على إجاباتك، قمت بتحليل هدفك وحالتك الحالية لتحديد أفضل استراتيجية مناسبة لك.
              </p>
            </div>
          ) : null}

          <div className={`text-center ${compactForKeyboard ? "mt-1" : "mt-6"}`}>
            <div className="flex items-center justify-center gap-2">
              <Target className="h-5 w-5 shrink-0" style={{ color: ORANGE }} />
              <h3 className={`font-black text-neutral-900 ${compactForKeyboard ? "text-[16px]" : "text-[18px]"}`}>
                {phase === "identity" ? (
                  <>
                    افتح <span style={{ color: ORANGE }}>خطتك</span> داخل التطبيق
                  </>
                ) : (
                  <>
                    بقيت <span style={{ color: ORANGE }}>خطوة أخيرة</span> فقط
                  </>
                )}
              </h3>
            </div>
            {!compactForKeyboard ? (
              <p className="mt-1.5 text-[13px] text-neutral-600 leading-relaxed px-2">
                {phase === "identity"
                  ? oauthSession
                    ? "أدخل اسمك للمتابعة داخل التطبيق وفتح برنامجك المخصص."
                    : "أدخل اسمك وبريدك للمتابعة داخل التطبيق وفتح برنامجك المخصص."
                  : "أضف دولتك ورقم هاتفك للمتابعة داخل التطبيق."}
              </p>
            ) : null}
          </div>

          <div
            key={phase}
            className="mt-5 flex flex-col justify-start gap-5 animate-[fadeIn_.35s_ease-out]"
          >
            {phase === "identity" ? (
              <>
                <FieldRow icon={<UserIcon />} label="الاسم">
                  <input
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    onFocus={onFieldFocus}
                    onBlur={onFieldBlur}
                    placeholder="مثال: أحمد"
                    dir="rtl"
                    autoComplete="name"
                    autoCapitalize="words"
                    enterKeyHint="next"
                    className="quiz-input relative z-[1] w-full min-h-12 bg-transparent outline-none text-[16px] leading-6 text-right placeholder:text-neutral-400"
                  />
                </FieldRow>
                {oauthSession ? null : (
                  <FieldRow icon={<MailIcon />} label="البريد الإلكتروني">
                    <input
                      type="email"
                      value={form.email}
                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                      onFocus={onFieldFocus}
                      onBlur={onFieldBlur}
                      placeholder="example@email.com"
                      dir="ltr"
                      autoComplete="email"
                      enterKeyHint="next"
                      className="quiz-input relative z-[1] w-full min-h-12 bg-transparent outline-none text-[16px] leading-6 text-left placeholder:text-neutral-400"
                    />
                  </FieldRow>
                )}
              </>
            ) : (
              <>
                <FieldRow icon={<GlobeIcon />} label="الدولة">
                  <button type="button" onClick={() => setCountryOpen(true)} className="flex items-center justify-between w-full min-h-12">
                    <ChevronDown className="h-4 w-4 text-neutral-500" />
                    <div className="flex items-center gap-2">
                      <span className="text-[16px]">{country.name}</span>
                      <span className="text-base leading-none">{country.flag}</span>
                    </div>
                  </button>
                </FieldRow>
                <FieldRow icon={<WhatsAppIcon />} label="رقم الهاتف">
                  <div className="flex items-center gap-2.5 w-full" dir="ltr">
                    {isOtherCountry ? (
                      <div className="flex min-h-12 items-center gap-0.5 rounded-md bg-neutral-50 px-2.5 ring-1 ring-black/5">
                        <span className="text-[16px] font-semibold text-neutral-700">+</span>
                        <input
                          value={form.customDial}
                          onChange={(e) => setForm({ ...form, customDial: e.target.value.replace(/\D/g, "").slice(0, 4) })}
                          onFocus={onFieldFocus}
                          onBlur={onFieldBlur}
                          placeholder="xxx"
                          dir="ltr"
                          inputMode="numeric"
                          autoComplete="tel-country-code"
                          aria-label="رمز الدولة"
                          className="w-[3.25rem] bg-transparent outline-none text-[16px] leading-6 text-left placeholder:text-neutral-400"
                          style={{ fontSize: 16, minHeight: 48 }}
                        />
                      </div>
                    ) : (
                      <button type="button" onClick={() => setCountryOpen(true)} className="flex min-h-12 items-center gap-1 rounded-md bg-neutral-50 px-2.5 py-2 ring-1 ring-black/5">
                        <span className="text-base leading-none">{country.flag}</span>
                        <span className="text-[16px] font-semibold">{country.dial}</span>
                        <ChevronDown className="h-3 w-3 text-neutral-500" />
                      </button>
                    )}
                    <input
                      value={form.phone}
                      onChange={(e) => setForm({ ...form, phone: e.target.value.replace(/\D/g, "").slice(0, 12) })}
                      onFocus={onFieldFocus}
                      onBlur={onFieldBlur}
                      placeholder={isOtherCountry ? "رقم هاتفك" : form.country === "ma" ? "6X XXX XXXX" : "5X XXX XXXX"}
                      dir="ltr"
                      inputMode="numeric"
                      autoComplete="tel"
                      enterKeyHint="done"
                      className="quiz-input relative z-[1] min-h-12 flex-1 bg-transparent outline-none text-[16px] leading-6 text-left placeholder:text-neutral-400"
                    />
                  </div>
                  {isOtherCountry && (
                    <p className="mt-2 text-[12px] leading-5 text-neutral-500 text-right">أدخل رمز دولتك ثم رقم هاتفك.</p>
                  )}
                </FieldRow>
              </>
            )}
          </div>
        </div>

        <div className="shrink-0 pt-3 pb-1">
          <button
            type="button"
            disabled={phase === "identity" ? !canContinueIdentity : !canSubmitPhone || submitting}
            onClick={() => {
              if (phase === "identity") {
                if (!canContinueIdentity) return;
                setPhase("phone");
                return;
              }
              void submitLead();
            }}
            className={`w-full shrink-0 rounded-[12px] py-4 text-white text-base font-black flex items-center justify-center gap-3 transition-transform ${(phase === "identity" ? canContinueIdentity : canSubmitPhone && !submitting) ? "active:scale-[0.98]" : "opacity-50 cursor-not-allowed"}`}
            style={{
              background: "linear-gradient(180deg,#FF8534,#FF6B00)",
              boxShadow:
                (phase === "identity" ? canContinueIdentity : canSubmitPhone && !submitting)
                  ? "0 14px 30px -10px rgba(255,107,0,0.55), 0 0 0 6px rgba(255,107,0,0.08)"
                  : "none",
            }}
          >
            <span>{phase === "identity" ? "متابعة" : submitting ? "جاري الحفظ..." : "متابعة"}</span>
            <ArrowLeft className="h-5 w-5" strokeWidth={2.6} />
          </button>

          <div className="mt-2 mb-1 flex items-center justify-center gap-2 text-[11.5px] text-neutral-500">
            <Lock className="h-3.5 w-3.5" style={{ color: "#FF6B00" }} />
            <span>معلوماتك تبقى خاصة وآمنة</span>
          </div>
        </div>
      </div>

      {countryOpen && (
        <PickerSheet title="اختر الدولة" onClose={() => { setCountryOpen(false); setCountryQuery(""); }}>
          <div className="px-4 pb-3">
            <input
              value={countryQuery}
              onChange={(e) => setCountryQuery(e.target.value)}
              placeholder="ابحث عن دولة..."
              className="w-full min-h-12 rounded-lg bg-neutral-100 px-4 py-3 text-[16px] outline-none focus:ring-2 focus:ring-[#FF6B00]/40 text-right"
              dir="rtl"
            />
          </div>
          <div className="max-h-[55vh] overflow-y-auto px-2 pb-4">
            {filteredCountries.map((c) => (
              <button
                key={c.code}
                onClick={() => { setForm((f) => ({ ...f, country: c.code, customDial: "" })); setCountryOpen(false); setCountryQuery(""); }}
                className={`w-full flex items-center justify-between gap-3 px-3 py-3 rounded-lg text-right hover:bg-neutral-50 ${c.code === form.country ? "bg-orange-50" : ""}`}
              >
                <span className="text-[12px] text-neutral-500" dir="ltr">{c.dial}</span>
                <div className="flex items-center gap-2 flex-1 justify-end">
                  <span className="text-[14px] font-medium text-neutral-900">{c.name}</span>
                  <span className="text-xl leading-none">{c.flag}</span>
                </div>
              </button>
            ))}
            {showOtherCountry && (
              <>
                <div className="mx-3 my-2 h-px bg-neutral-100" />
                <button
                  type="button"
                  onClick={() => { setForm((f) => ({ ...f, country: "other", customDial: "" })); setCountryOpen(false); setCountryQuery(""); }}
                  className={`w-full flex items-center justify-between gap-3 px-3 py-3 rounded-lg text-right hover:bg-neutral-50 ${isOtherCountry ? "bg-orange-50" : ""}`}
                >
                  <span className="text-[12px] text-neutral-500">أدخل الرمز</span>
                  <div className="flex items-center gap-2 flex-1 justify-end">
                    <span className="text-[14px] font-medium text-neutral-900">{OTHER_COUNTRY.name}</span>
                    <span className="text-xl leading-none">{OTHER_COUNTRY.flag}</span>
                  </div>
                </button>
              </>
            )}
          </div>
        </PickerSheet>
      )}

      <style>{`
        @keyframes fadeIn{from{opacity:0}to{opacity:1}}
        .quiz-input {
          font-size: 16px;
          min-height: 48px;
          line-height: 1.5;
          transition: box-shadow .2s ease;
        }
        .quiz-input:focus { box-shadow: 0 0 0 3px rgba(255,107,0,0.16); border-radius: 6px; }
        .program-match-lines {
          position: absolute;
          right: 0;
          left: 0;
          bottom: -7px;
          height: 7px;
          overflow: hidden;
          pointer-events: none;
        }
        .program-match-line {
          display: block;
          height: 2px;
          border-radius: 999px;
          transform-origin: center center;
          will-change: transform, opacity;
        }
        .program-match-line-1 {
          background: linear-gradient(90deg, transparent 0%, #FF6B00 18%, #FFB547 52%, #FF6B00 82%, transparent 100%);
          animation: programMatchLineSweep 2.6s cubic-bezier(0.45, 0, 0.25, 1) infinite;
        }
        .program-match-line-2 {
          margin-top: 3px;
          height: 1.5px;
          opacity: 0.75;
          background: linear-gradient(90deg, transparent 0%, rgba(255,107,0,0.35) 20%, rgba(255,181,71,0.95) 50%, rgba(255,107,0,0.35) 80%, transparent 100%);
          animation: programMatchLineSweep 2.6s cubic-bezier(0.45, 0, 0.25, 1) infinite;
          animation-delay: 0.45s;
        }
        @keyframes programMatchLineSweep {
          0% { transform: scaleX(0.12); opacity: 0.2; }
          45% { transform: scaleX(1); opacity: 1; }
          55% { transform: scaleX(1); opacity: 1; }
          100% { transform: scaleX(0.12); opacity: 0.2; }
        }
      `}</style>
    </div>
  );
}


function PickerSheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center" onClick={onClose}>
      <div className="absolute inset-0 bg-black/40 animate-fade-in" />
      <div
        dir="rtl"
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-md md:max-w-lg lg:max-w-xl bg-white rounded-t-3xl shadow-2xl animate-slide-in-right"
        style={{ animation: "slideUp .3s ease-out both" }}
      >
        <div className="flex items-center justify-between px-5 pt-4 pb-3 border-b border-neutral-100">
          <button onClick={onClose} className="text-neutral-500 text-sm">إلغاء</button>
          <h4 className="text-[15px] font-bold text-neutral-900">{title}</h4>
          <div className="w-10" />
        </div>
        {children}
        <style>{`@keyframes slideUp { from { transform: translateY(100%);} to { transform: translateY(0);} }`}</style>
      </div>
    </div>
  );
}

function FieldRow({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2.5 rounded-[8px] bg-white px-4 py-4 ring-1 ring-black/[0.07] shadow-[0_1px_2px_rgba(15,23,42,0.04)] focus-within:ring-2 focus-within:ring-[#FF6B00]/35 focus-within:shadow-[0_4px_14px_-8px_rgba(255,107,0,0.35)] transition-all">
      <div className="flex items-center gap-2">
        <div className="grid h-6 w-6 place-items-center">{icon}</div>
        <span className="text-[12.5px] font-bold text-neutral-700">{label}</span>
      </div>
      <div className="w-full min-w-0">{children}</div>
    </div>
  );
}

function UserIcon() {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#FF6B00" strokeWidth="1.8" strokeLinecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-7 8-7s8 3 8 7"/></svg>;
}
function MailIcon() {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#FF6B00" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/></svg>;
}
function WhatsAppIcon() {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="#22C55E"><path d="M12 2a10 10 0 00-8.5 15.2L2 22l4.9-1.4A10 10 0 1012 2zm5.5 14.3c-.2.6-1.3 1.2-1.8 1.3-.5.1-1.1.1-1.7-.1-.4-.1-1-.3-1.7-.6-3-1.3-5-4.3-5.1-4.5-.2-.2-1.2-1.6-1.2-3.1s.8-2.2 1-2.5c.3-.3.6-.4.8-.4h.6c.2 0 .5-.1.7.5.3.7 1 2.3 1 2.4.1.1.1.3 0 .5-.1.2-.2.3-.3.5l-.5.5c-.2.2-.3.3-.1.6.2.3.9 1.5 2 2.4 1.4 1.2 2.5 1.6 2.8 1.7.3.1.5.1.7-.1.2-.2.8-.9 1-1.2.2-.3.4-.3.7-.2.3.1 1.8.9 2.1 1 .3.2.5.2.6.4.1.1.1.7-.1 1.3z"/></svg>;
}
function GlobeIcon() {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#FF6B00" strokeWidth="1.8"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 010 18M12 3a14 14 0 000 18"/></svg>;
}

// ============================================================
// Program Reveal Screen — post-contact "reward" stage
// ============================================================
/* ===================== PERSONALIZED RESULTS REVEAL SCREEN ===================== */

type RevealConfig = {
  programTitle: string;
  goalLabel: string;
  problemLabel: string;
  metricNumbers: string[]; // 5 metric values for carousel
  metricUnit: string;
  metricDesc: string;
  benefits: { label: string; value: string; color: string; bg: string; Icon: typeof Flame }[];
};

function buildRevealConfig(gender: "male" | "female" | null, goalId: string, challengeId: string): RevealConfig {
  const isFemale = gender === "female";

  // Glutes track (female)
  if (isFemale && (goalId === "glutes" || challengeId === "glutes")) {
    return {
      programTitle: "برنامج شد وتكبير المؤخرة",
      goalLabel: "تكبير وشد المؤخرة",
      problemLabel: "شكل المؤخرة غير متناسق",
      metricNumbers: ["6.2", "5.7", "4.8", "5.1", "6.5"],
      metricUnit: "سم",
      metricDesc: "زيادة في محيط المؤخرة",
      benefits: [
        { label: "زيادة الثقة بالنفس", value: "+70%", color: "#FF6B00", bg: "#FFE9D9", Icon: Zap },
        { label: "تقليل مقاسات الجسم", value: "4 - 10 سم", color: "#22C55E", bg: "#E8FAEE", Icon: Ruler },
        { label: "حرق الدهون", value: "10-18 كجم", color: "#9333EA", bg: "#F3E8FF", Icon: Flame },
        { label: "تحسين شكل الجسم", value: "+80%", color: "#3B82F6", bg: "#DBEAFE", Icon: PersonStanding },
      ],
    };
  }

  // Belly fat / fat-loss track
  if (goalId === "fat" || challengeId === "belly") {
    return {
      programTitle: isFemale ? "برنامج خسارة دهون البطن" : "برنامج خسارة الدهون وشد البطن",
      goalLabel: "خسارة الدهون",
      problemLabel: isFemale ? "الكرش ودهون البطن" : "دهون البطن والكرش",
      metricNumbers: ["8.5", "12.3", "10.1", "14.0", "9.7"],
      metricUnit: "كجم",
      metricDesc: "خسارة في الدهون",
      benefits: [
        { label: "حرق الدهون", value: "10-18 كجم", color: "#FF6B00", bg: "#FFE9D9", Icon: Flame },
        { label: "تقليل محيط الخصر", value: "8 - 15 سم", color: "#22C55E", bg: "#E8FAEE", Icon: Ruler },
        { label: "زيادة الطاقة والنشاط", value: "+85%", color: "#3B82F6", bg: "#DBEAFE", Icon: Zap },
        { label: "تحسين شكل الجسم", value: "+80%", color: "#9333EA", bg: "#F3E8FF", Icon: PersonStanding },
      ],
    };
  }

  // Muscle building
  if (goalId === "muscle" || challengeId === "muscle") {
    return {
      programTitle: "برنامج بناء العضلات والقوة",
      goalLabel: "بناء العضلات",
      problemLabel: "صعوبة بناء الكتلة العضلية",
      metricNumbers: ["5.8", "6.4", "4.9", "5.5", "7.1"],
      metricUnit: "كجم",
      metricDesc: "زيادة في الكتلة العضلية",
      benefits: [
        { label: "زيادة الكتلة العضلية", value: "+5-8 كجم", color: "#FF6B00", bg: "#FFE9D9", Icon: Dumbbell },
        { label: "زيادة القوة", value: "+90%", color: "#22C55E", bg: "#E8FAEE", Icon: Zap },
        { label: "تحسين شكل الجسم", value: "+85%", color: "#3B82F6", bg: "#DBEAFE", Icon: PersonStanding },
        { label: "زيادة الثقة بالنفس", value: "+75%", color: "#9333EA", bg: "#F3E8FF", Icon: Trophy },
      ],
    };
  }

  // Default / generic
  return {
    programTitle: isFemale ? "برنامج شد القوام المخصص لكِ" : "برنامج التحول الكامل المخصص لك",
    goalLabel: isFemale ? "جسم متناسق ورشيق" : "جسم رياضي ومتناسق",
    problemLabel: "عدم الرضا عن الشكل الحالي",
    metricNumbers: ["6.0", "5.5", "5.0", "6.5", "5.8"],
    metricUnit: "سم",
    metricDesc: "تحسن في مقاسات الجسم",
    benefits: [
      { label: "تحسين شكل الجسم", value: "+85%", color: "#FF6B00", bg: "#FFE9D9", Icon: PersonStanding },
      { label: "تقليل المقاسات", value: "5 - 12 سم", color: "#22C55E", bg: "#E8FAEE", Icon: Ruler },
      { label: "زيادة الطاقة", value: "+80%", color: "#3B82F6", bg: "#DBEAFE", Icon: Zap },
      { label: "زيادة الثقة بالنفس", value: "+75%", color: "#9333EA", bg: "#F3E8FF", Icon: Trophy },
    ],
  };
}

const TIMELINE_STAGES = [
  { week: "الأسبوع 1-2", title: "بداية التغيير", desc: ["تحسن في الطاقة", "بداية حرق الدهون"], color: "#22C55E", bg: "#E8FAEE", Icon: Sparkles },
  { week: "الأسبوع 3-6", title: "تغير ملحوظ", desc: ["نزول المقاسات", "تحسن في شكل الجسم"], color: "#FF6B00", bg: "#FFE9D9", Icon: Flame },
  { week: "الأسبوع 7-12", title: "نتائج واضحة", desc: ["شد وتناسق أكبر", "زيادة في الكتلة العضلية"], color: "#9333EA", bg: "#F3E8FF", Icon: Dumbbell },
  { week: "الأسبوع 13+", title: "الشكل المثالي", desc: ["الوصول للهدف", "الاستمرارية والنتائج الدائمة"], color: "#3B82F6", bg: "#DBEAFE", Icon: Trophy },
];

/** Kept for later: quiz funnel currently skips this expected-results screen until real platform results exist. */
function ProgramRevealScreen({ name, gender, goalId, challengeId, total = QUIZ_PROGRESS_TOTAL, onNext }: { name: string; gender: "male" | "female" | null; goalId: string; challengeId: string; total?: number; onNext: () => void }) {
  // Temporarily unused in the quiz funnel until real platform results exist.
  const ORANGE = "#FF6B00";
  const GREEN = "#22C55E";
  const TEXT = "#0F172A";

  const cfg = buildRevealConfig(gender, goalId, challengeId);
  const useGlutesRevealPhotos =
    gender === "female" && (goalId === "glutes" || challengeId === "glutes");

  // Reveal stages
  const [showGoal, setShowGoal] = useState(false);
  const [showResults, setShowResults] = useState(false);
  const [showBenefits, setShowBenefits] = useState(false);
  const [showTimeline, setShowTimeline] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);
  const [showCTA, setShowCTA] = useState(false);
  const [carouselIdx, setCarouselIdx] = useState(0);

  // Stage timing
  useEffect(() => {
    const timers: number[] = [];
    timers.push(window.setTimeout(() => setShowGoal(true), 1000));
    timers.push(window.setTimeout(() => setShowResults(true), 2000));
    timers.push(window.setTimeout(() => setShowBenefits(true), 3500));
    timers.push(window.setTimeout(() => setShowTimeline(true), 5000));
    timers.push(window.setTimeout(() => setShowSuccess(true), 7000));
    timers.push(window.setTimeout(() => setShowCTA(true), 8500));
    return () => { timers.forEach(clearTimeout); };
  }, []);

  // Auto-scroll carousel
  useEffect(() => {
    if (!showResults) return;
    const id = window.setInterval(() => {
      setCarouselIdx((i) => (i + 1) % cfg.metricNumbers.length);
    }, 2200);
    return () => clearInterval(id);
  }, [showResults, cfg.metricNumbers.length]);



  const HEADING_FONT = "'Cairo', 'Tajawal', sans-serif";

  return (
    <div className="h-full w-full overflow-y-auto" style={{ background: "#FAF8F5", fontFamily: FONT }}>
      <style>{`
        @keyframes pr-fade { from { opacity: 0; transform: translateY(14px);} to {opacity:1; transform: translateY(0);} }
        @keyframes pr-pop  { 0% { opacity:0; transform: scale(.7);} 60% { transform: scale(1.05);} 100% { opacity:1; transform: scale(1);} }
        @keyframes pr-stagger { from {opacity:0; transform: translateY(18px);} to {opacity:1; transform: translateY(0);} }
        @keyframes pr-glow-success { 0%,100% { box-shadow: 0 10px 30px -8px rgba(34,197,94,.35);} 50% { box-shadow: 0 22px 55px -6px rgba(34,197,94,.55);} }
        @keyframes pr-draw { from { stroke-dashoffset: 400; } to { stroke-dashoffset: 0; } }
        @keyframes pr-shimmer-bg { 0%{ background-position: -200% 0;} 100%{ background-position: 200% 0;} }
        @keyframes pr-dot-in { from { opacity:0; transform: scale(0);} to {opacity:1; transform: scale(1);} }
        .pr-fade { animation: pr-fade .7s ease-out both; }
        .pr-pop { animation: pr-pop .55s cubic-bezier(.34,1.56,.64,1) both; }
        .pr-stagger { animation: pr-stagger .55s cubic-bezier(.2,.8,.2,1) both; }
        .pr-glow { animation: pr-glow-success 2.4s ease-in-out infinite; }
        .pr-line { stroke-dasharray: 400; animation: pr-draw 1.6s ease-out forwards; }
        .pr-dot { animation: pr-dot-in .5s cubic-bezier(.34,1.56,.64,1) both; }
        .pr-shimmer { background: linear-gradient(90deg, transparent, rgba(255,255,255,.6), transparent); background-size: 200% 100%; animation: pr-shimmer-bg 1.6s linear infinite; }
        .pr-heading { font-family: ${HEADING_FONT}; font-weight: 900; letter-spacing: -0.01em; }
      `}</style>

      {/* Top progress chip */}
      <div className="px-5 pt-5 max-w-md mx-auto md:max-w-none">
        <QuizProgressStrip step="reveal" />
      </div>

      <div className="px-5 pt-6 pb-32 max-w-md mx-auto md:max-w-none">
        {/* HEADER */}
        <div className="pr-fade text-right">
          <h1 className="font-[Tajawal] text-[24px] font-black leading-tight whitespace-nowrap" style={{ color: TEXT }}>
            هذا ما يمكنك <span style={{ color: ORANGE }}>تحقيقه</span> في المنصة
          </h1>
        </div>

        <p className="pr-fade mt-3 text-[13px] text-neutral-600 leading-relaxed text-center px-2" style={{ animationDelay: ".15s" }}>
          {name ? <>بناءً على هدفك يا <span className="font-bold" style={{ color: ORANGE }}>{name}</span> وتحليل بياناتك، </> : "بناءً على هدفك الحالي وتحليل بياناتك، "}
          هذه نتائج حقيقية لأشخاص يعانون من نفس المشكلة التي تعاني منها.
        </p>

        {/* STAGE 2: Goal + Problem cards */}
        {showGoal && (
          <div className="pr-pop mt-5 rounded-3xl bg-white p-1 grid grid-cols-2 gap-1" style={{ boxShadow: "0 10px 30px -16px rgba(0,0,0,.14)", border: "1px solid #ECE8E1" }}>
            <div className="rounded-[20px] p-3 flex items-center gap-2.5" style={{ background: "#FFF7F0" }}>
              <div className="shrink-0 h-10 w-10 rounded-xl grid place-items-center" style={{ background: "#FFE0CC" }}>
                <Target className="h-5 w-5" style={{ color: ORANGE }} strokeWidth={2.4} />
              </div>
              <div className="text-right min-w-0">
                <div className="text-[10px] font-extrabold" style={{ color: GREEN }}>هدفك</div>
                <div className="text-[12px] font-black leading-tight mt-0.5" style={{ color: TEXT }}>{cfg.goalLabel}</div>
              </div>
            </div>
            <div className="rounded-[20px] p-3 flex items-center gap-2.5" style={{ background: "#FFF1F1" }}>
              <div className="shrink-0 h-10 w-10 rounded-xl grid place-items-center" style={{ background: "#FFD9D9" }}>
                <span className="text-lg font-black" style={{ color: "#EF4444" }}>!</span>
              </div>
              <div className="text-right min-w-0">
                <div className="text-[10px] font-extrabold" style={{ color: "#EF4444" }}>مشكلتك الحالية</div>
                <div className="text-[12px] font-black leading-tight mt-0.5" style={{ color: TEXT }}>{cfg.problemLabel}</div>
              </div>
            </div>
          </div>
        )}

        {/* STAGE 3: Real results carousel */}
        {showResults && (
          <div className="pr-stagger mt-6">
            <div className="flex items-center justify-center gap-2 mb-3 font-[Tajawal]">
              <div className="h-6 w-6 rounded-full grid place-items-center" style={{ background: GREEN }}>
                <Check className="h-3.5 w-3.5 text-white" strokeWidth={3.5} />
              </div>
              <h2 className="text-[15px] font-black" style={{ color: TEXT }}>نتائج حقيقية لعملاء حققوا نفس هدفك</h2>
            </div>

            <div className="relative overflow-hidden rounded-3xl">
              <div
                className="flex gap-3 transition-transform duration-700 ease-out"
                style={{ transform: `translateX(${carouselIdx * 50}%)` }}
              >
                {cfg.metricNumbers.map((num, i) => (
                  <div
                    key={i}
                    className="shrink-0 w-[48%] rounded-2xl bg-white overflow-hidden"
                    style={{ border: "1px solid #ECE8E1", boxShadow: "0 8px 24px -16px rgba(0,0,0,.14)" }}
                  >
                    <div className="relative grid grid-cols-2 gap-0.5 p-1.5">
                      <BeforeAfterTile
                        label="قبل"
                        tone="muted"
                        seed={i}
                        image={useGlutesRevealPhotos ? REVEAL_GLUTES_BEFORE[i] : undefined}
                      />
                      <BeforeAfterTile
                        label="بعد"
                        tone="bright"
                        seed={i}
                        image={useGlutesRevealPhotos ? REVEAL_GLUTES_AFTER[i] : undefined}
                      />
                    </div>
                    <div className="px-3 pb-3 pt-1 text-center">
                      <div className="text-[10px] text-neutral-500 font-bold">بعد 90 يوم</div>
                      <div className="pr-heading text-[22px] mt-0.5" style={{ color: ORANGE }}>
                        {(cfg.metricDesc.startsWith("خسارة") ? "-" : "+")}{num} {cfg.metricUnit}
                      </div>
                      <div className="text-[10.5px] text-neutral-500 mt-0.5 leading-snug">{cfg.metricDesc}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-center gap-1.5 mt-3">
              {cfg.metricNumbers.map((_, i) => (
                <div
                  key={i}
                  className="h-1.5 rounded-full transition-all duration-300"
                  style={{
                    width: i === carouselIdx ? 18 : 6,
                    background: i === carouselIdx ? ORANGE : "#E5E1DA",
                  }}
                />
              ))}
            </div>
          </div>
        )}

        {/* STAGE 4: Benefits */}
        {showBenefits && (
          <div className="mt-6 grid grid-cols-2 gap-2.5">
            {cfg.benefits.map((b, i) => (
              <div
                key={i}
                className="pr-stagger rounded-2xl bg-white p-3"
                style={{
                  border: "1px solid #ECE8E1",
                  boxShadow: "0 6px 20px -14px rgba(0,0,0,.12)",
                  animationDelay: `${i * 120}ms`,
                }}
              >
                <div className="flex items-center gap-2.5">
                  <div className="shrink-0 h-9 w-9 rounded-full grid place-items-center" style={{ background: b.bg }}>
                    <b.Icon className="h-4.5 w-4.5" style={{ color: b.color, width: 18, height: 18 }} strokeWidth={2.4} />
                  </div>
                  <div className="flex-1 text-right min-w-0">
                    <div className="text-[10.5px] text-neutral-500 font-bold leading-tight">{b.label}</div>
                    <div className="pr-heading text-[15px] mt-0.5" style={{ color: b.color }}>{b.value}</div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* STAGE 5: Timeline */}
        {showTimeline && (
          <div className="mt-7">
            <h2 className="pr-heading text-center text-[16px] mb-4" style={{ color: TEXT }}>ماذا تتوقع خلال رحلتك؟</h2>

            <div className="relative h-7 mb-2">
              <svg viewBox="0 0 320 28" className="w-full h-full" preserveAspectRatio="none">
                <line className="pr-line" x1="10" y1="14" x2="310" y2="14" stroke="#E5E1DA" strokeWidth="2" strokeDasharray="4 4" />
              </svg>
              <div className="absolute inset-0 flex items-center justify-between px-2">
                {TIMELINE_STAGES.map((s, i) => (
                  <div
                    key={i}
                    className="pr-dot h-4 w-4 rounded-full ring-4 ring-[#FAF8F5]"
                    style={{ background: s.color, animationDelay: `${600 + i * 250}ms` }}
                  />
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {TIMELINE_STAGES.map((s, i) => (
                <div
                  key={i}
                  className="pr-stagger rounded-2xl bg-white p-3"
                  style={{
                    border: "1px solid #ECE8E1",
                    boxShadow: "0 6px 20px -14px rgba(0,0,0,.12)",
                    animationDelay: `${800 + i * 150}ms`,
                  }}
                >
                  <div className="flex items-center justify-between">
                    <div className="text-[10.5px] font-extrabold" style={{ color: s.color }}>{s.week}</div>
                    <div className="h-8 w-8 rounded-xl grid place-items-center" style={{ background: s.bg }}>
                      <s.Icon className="h-4 w-4" style={{ color: s.color }} strokeWidth={2.4} />
                    </div>
                  </div>
                  <div className="pr-heading text-[13.5px] mt-2 text-right" style={{ color: TEXT }}>{s.title}</div>
                  <ul className="mt-1.5 space-y-1">
                    {s.desc.map((d, j) => (
                      <li key={j} className="text-[11px] text-neutral-600 text-right leading-snug flex items-center justify-end gap-1.5">
                        <span>{d}</span>
                        <span className="h-1 w-1 rounded-full" style={{ background: s.color }} />
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* STAGE 6: Next-step card */}
        {showSuccess && (
          <div
            className="pr-pop pr-glow mt-6 rounded-3xl p-4 flex items-start gap-3"
            style={{
              background: "linear-gradient(135deg, #FFF7F0 0%, #FFFFFF 100%)",
              border: `1.5px solid ${ORANGE}44`,
            }}
          >
            <div className="shrink-0 h-12 w-12 rounded-2xl grid place-items-center bg-white" style={{ boxShadow: "0 6px 16px -8px rgba(255,107,0,.45)" }}>
              <BadgeCheck className="h-7 w-7" style={{ color: ORANGE }} strokeWidth={2.2} />
            </div>
            <div className="flex-1 text-right">
              <div className="pr-heading font-[Tajawal] text-[16px] font-black leading-snug" style={{ color: TEXT }}>
                بقيت <span style={{ color: ORANGE }}>خطوة واحدة</span>
              </div>
              <p className="mt-1.5 text-[12px] text-neutral-600 leading-relaxed">
                تحقق من بريدك الإلكتروني وأنشئ كلمة المرور لبدء رحلتك داخل المنصة
              </p>
            </div>
          </div>
        )}
      </div>

      {/* CTA — shown only after all stages have appeared */}
      {showCTA && (
        <div
          className="fixed bottom-0 left-0 right-0 px-5 pt-4 pb-6 md:left-1/2 md:right-auto md:w-full md:max-w-lg md:-translate-x-1/2 lg:max-w-xl"
          style={{ background: "linear-gradient(180deg, rgba(250,248,245,0) 0%, #FAF8F5 35%)" }}
        >
          <div className="max-w-md mx-auto md:max-w-none" style={{ animation: "pr-cta-in .6s cubic-bezier(.34,1.56,.64,1) both" }}>
            <button
              onClick={onNext}
              className="w-full flex items-center justify-center gap-2 active:scale-[0.98] transition-transform"
              style={{
                height: 60,
                borderRadius: 18,
                background: ORANGE,
                color: "#fff",
                fontFamily: HEADING_FONT,
                fontWeight: 900,
                fontSize: 16,
                boxShadow: "0 10px 24px -10px rgba(255,107,0,.55)",
                letterSpacing: "-0.01em",
              }}
            >
              <span>متابعة تفعيل حسابي في المنصة</span>
              <ArrowLeft className="h-5 w-5" strokeWidth={2.8} />
            </button>
          </div>
          <style>{`@keyframes pr-cta-in { 0% { opacity:0; transform: translateY(20px) scale(.92);} 100% { opacity:1; transform: translateY(0) scale(1);} }`}</style>
        </div>
      )}
    </div>
  );
}

function BeforeAfterTile({
  label,
  tone,
  seed,
  image,
}: {
  label: string;
  tone: "muted" | "bright";
  seed: number;
  image?: string;
}) {
  const palettes = [
    ["#6B7280", "#22C55E"],
    ["#9CA3AF", "#FF6B00"],
    ["#737373", "#3B82F6"],
    ["#71717A", "#9333EA"],
    ["#525B6B", "#22C55E"],
  ];
  const [muted, bright] = palettes[seed % palettes.length];
  const accent = tone === "muted" ? muted : bright;
  const bg = tone === "muted"
    ? "linear-gradient(160deg,#E5E7EB 0%,#D1D5DB 100%)"
    : `linear-gradient(160deg, ${accent}33 0%, ${accent}55 100%)`;
  return (
    <div className="relative aspect-[3/4] rounded-xl overflow-hidden" style={{ background: image ? "#E5E7EB" : bg }}>
      {image ? (
        <img
          src={image}
          alt={label}
          loading="lazy"
          className="absolute inset-0 w-full h-full object-cover"
        />
      ) : (
        <svg viewBox="0 0 60 80" className="absolute inset-0 w-full h-full" preserveAspectRatio="xMidYMid slice">
          <defs>
            <linearGradient id={`g-${tone}-${seed}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={tone === "muted" ? "#9CA3AF" : accent} stopOpacity="0.75" />
              <stop offset="100%" stopColor={tone === "muted" ? "#6B7280" : accent} stopOpacity="0.95" />
            </linearGradient>
          </defs>
          <path
            d={tone === "muted"
              ? "M30 12 C 22 12 18 18 18 26 C 18 34 22 38 22 44 C 18 50 14 58 16 70 L 44 70 C 46 58 42 50 38 44 C 38 38 42 34 42 26 C 42 18 38 12 30 12 Z"
              : "M30 12 C 22 12 18 18 18 26 C 18 34 22 38 22 44 C 16 48 12 60 14 72 L 46 72 C 48 60 44 48 38 44 C 38 38 42 34 42 26 C 42 18 38 12 30 12 Z"
            }
            fill={`url(#g-${tone}-${seed})`}
          />
        </svg>
      )}
      <span
        className="absolute bottom-1.5 left-1/2 -translate-x-1/2 rounded-md px-2 py-0.5 text-[10px] font-extrabold text-white"
        style={{ background: tone === "muted" ? "rgba(0,0,0,.55)" : GREEN_BADGE_COLOR }}
      >
        {label}
      </span>
    </div>
  );
}

const GREEN_BADGE_COLOR = "#22C55E";

function programTitleFromGoal(goalId: string): string {
  const goal =
    GOALS.find((g) => g.id === goalId) ??
    FEMALE_GOALS.find((g) => g.id === goalId);
  return goal ? `برنامج ${goal.label}` : "برنامجك المخصص";
}

function CongratsScreen({ name, goalId, total = QUIZ_PROGRESS_TOTAL, onNext }: { name: string; goalId: string; total?: number; onNext: () => void }) {
  const ORANGE = "#FF6B00";
  const GREEN = "#22C55E";
  const TEXT = "#0F172A";
  const HEADING_FONT = "'Cairo', 'Tajawal', sans-serif";
  const programTitle = programTitleFromGoal(goalId);

  const [showBadge, setShowBadge] = useState(false);
  const [showTitle, setShowTitle] = useState(false);
  const [showCard, setShowCard] = useState(false);
  const [showCta, setShowCta] = useState(false);

  useEffect(() => {
    const t1 = window.setTimeout(() => setShowBadge(true), 150);
    const t2 = window.setTimeout(() => setShowTitle(true), 700);
    const t3 = window.setTimeout(() => setShowCard(true), 1400);
    const t4 = window.setTimeout(() => setShowCta(true), 2100);
    return () => { [t1, t2, t3, t4].forEach(clearTimeout); };
  }, []);

  return (
    <div className="h-full w-full overflow-y-auto" style={{ background: "#FAF8F5", fontFamily: FONT }}>
      <style>{`
        @keyframes cg-pop { 0%{opacity:0; transform: scale(.5);} 60%{transform: scale(1.08);} 100%{opacity:1; transform: scale(1);} }
        @keyframes cg-fade { from{opacity:0; transform: translateY(14px);} to{opacity:1; transform: translateY(0);} }
        @keyframes cg-pulse-btn { 0%,100%{ box-shadow: 0 14px 32px -10px rgba(255,107,0,.55);} 50%{ box-shadow: 0 18px 44px -8px rgba(255,107,0,.85);} }
        @keyframes cg-spark { 0%,100%{opacity:.4; transform: scale(.9);} 50%{opacity:1; transform: scale(1.15);} }
        @keyframes cg-success-burst {
          0% { transform: scale(0.55); opacity: 0.75; }
          100% { transform: scale(2.35); opacity: 0; }
        }
        @keyframes cg-success-ring {
          0% { transform: scale(0.88); opacity: 0.55; box-shadow: 0 0 0 0 rgba(34,197,94,0.45); }
          100% { transform: scale(1.9); opacity: 0; box-shadow: 0 0 0 14px rgba(34,197,94,0); }
        }
        @keyframes cg-success-check {
          0% { opacity: 0; transform: scale(0.15) rotate(-14deg); }
          58% { transform: scale(1.14) rotate(5deg); }
          100% { opacity: 1; transform: scale(1) rotate(0deg); }
        }
        @keyframes cg-success-badge-glow {
          0%, 100% { box-shadow: 0 18px 40px -10px rgba(34,197,94,.55), 0 0 0 0 rgba(34,197,94,0.28); }
          50% { box-shadow: 0 22px 50px -8px rgba(34,197,94,.68), 0 0 0 12px rgba(34,197,94,0); }
        }
        @keyframes cg-success-shine {
          0% { transform: translateX(-130%) skewX(-16deg); opacity: 0; }
          25% { opacity: 0.45; }
          100% { transform: translateX(130%) skewX(-16deg); opacity: 0; }
        }
        .cg-pop { animation: cg-pop .7s cubic-bezier(.34,1.56,.64,1) both; }
        .cg-fade { animation: cg-fade .6s ease-out both; }
        .cg-pulse-btn { animation: cg-pulse-btn 2s ease-in-out infinite; }
        .cg-heading { font-family: ${HEADING_FONT}; font-weight: 900; letter-spacing: -0.01em; }
        .cg-success-ring { animation: cg-success-ring 2.1s ease-out infinite; }
        .cg-success-burst {
          background: radial-gradient(circle, rgba(34,197,94,0.42) 0%, rgba(34,197,94,0.12) 42%, transparent 72%);
          animation: cg-success-burst 1.05s ease-out both;
        }
        .cg-success-badge {
          animation: cg-success-badge-glow 2.5s ease-in-out infinite;
          animation-delay: 0.65s;
        }
        .cg-success-check { animation: cg-success-check 0.7s cubic-bezier(0.34, 1.56, 0.64, 1) 0.38s both; }
        .cg-success-shine {
          background: linear-gradient(105deg, transparent 38%, rgba(255,255,255,0.55) 50%, transparent 62%);
          animation: cg-success-shine 0.95s ease-out 0.55s both;
        }
        @keyframes cg-feature-shadow-drift {
          0%, 100% { box-shadow: 0 4px 14px -8px rgba(255,107,0,0.1), 0 2px 6px -4px rgba(15,23,42,0.07); }
          33% { box-shadow: 5px 8px 18px -7px rgba(255,107,0,0.2), 2px 4px 10px -5px rgba(15,23,42,0.09); }
          66% { box-shadow: -4px 9px 16px -7px rgba(255,107,0,0.16), -2px 3px 8px -5px rgba(15,23,42,0.08); }
        }
        .cg-feature-card {
          animation: cg-feature-shadow-drift 3.2s ease-in-out infinite;
        }
      `}</style>

      <div className="min-h-full max-w-md mx-auto md:max-w-none px-5 pt-8 pb-10 flex flex-col">
        {/* Progress */}
        <div className="mb-8">
          <QuizProgressStrip step="congrats" />
        </div>

        {/* Success badge with rings */}
        {showBadge && (
          <div className="cg-pop relative mx-auto mt-2 mb-6 h-24 w-24">
            <span className="cg-success-burst absolute -inset-3 rounded-full pointer-events-none" />
            <span className="cg-success-ring absolute inset-0 rounded-full" style={{ animationDelay: "0ms" }} />
            <span className="cg-success-ring absolute inset-0 rounded-full" style={{ animationDelay: "520ms" }} />
            <span className="cg-success-ring absolute inset-0 rounded-full" style={{ animationDelay: "1040ms" }} />
            <div
              className="cg-success-badge relative h-24 w-24 overflow-hidden rounded-full grid place-items-center"
              style={{ background: `linear-gradient(135deg, ${GREEN} 0%, #16A34A 100%)`, boxShadow: "0 18px 40px -10px rgba(34,197,94,.55)" }}
            >
              <span className="cg-success-shine absolute inset-0 pointer-events-none" aria-hidden="true" />
              <Check className="cg-success-check relative z-10 h-12 w-12 text-white" strokeWidth={3.5} />
            </div>
            <Sparkles className="absolute -top-1 -right-2 h-5 w-5" style={{ color: ORANGE, animation: "cg-spark 1.6s ease-in-out infinite .7s" }} />
            <Sparkles className="absolute -bottom-1 -left-2 h-4 w-4" style={{ color: "#FBBF24", animation: "cg-spark 1.6s ease-in-out infinite 1.1s" }} />
          </div>
        )}

        {/* Title */}
        {showTitle && (
          <div className="cg-fade text-center font-[Tajawal]">
            <h1 className="text-[26px] font-black leading-tight" style={{ color: TEXT }}>
              تهانينا{name ? <> <span style={{ color: ORANGE }}>{name}</span></> : ""} <span>🎉</span>
            </h1>
            <p className="mt-2 text-[18px] font-black" style={{ color: TEXT }}>
              لقد تم تجهيز برنامجك الخاص
            </p>
            <p className="mt-3 text-[13px] text-neutral-600 leading-relaxed px-2">
              قمنا بتحليل جميع بياناتك وإعداد برنامج مخصص يناسب هدفك ومستواك الحالي.
            </p>
          </div>
        )}

        {/* Program card */}
        {showCard && (
          <div className="cg-fade mt-6 rounded-3xl p-5" style={{ background: "linear-gradient(135deg, #FFF7F0 0%, #FFFFFF 100%)", border: "1.5px solid #FFD9B8", boxShadow: "0 14px 36px -18px rgba(255,107,0,.35)" }}>
            <div className="flex items-center gap-3">
              <div className="shrink-0 h-12 w-12 rounded-2xl grid place-items-center" style={{ background: `linear-gradient(135deg, ${ORANGE} 0%, #FF8A33 100%)`, boxShadow: "0 8px 18px -6px rgba(255,107,0,.55)" }}>
                <Trophy className="h-6 w-6 text-white" strokeWidth={2.4} />
              </div>
              <div className="flex-1 text-right min-w-0">
                <div className="text-[11px] font-extrabold" style={{ color: GREEN }}>برنامجك جاهز</div>
                <div className="font-[Tajawal] text-[16px] font-black mt-0.5" style={{ color: TEXT }}>{programTitle}</div>
              </div>
            </div>
            <div className="mt-4 grid grid-cols-3 gap-2">
              {[
                { emoji: "👤", label: "برنامج شخصي" },
                { emoji: "🥗", label: "خطة متكاملة" },
                { emoji: "📈", label: "متابعة مستمرة" },
              ].map(({ emoji, label }, i) => (
                <div
                  key={i}
                  className="cg-feature-card rounded-2xl bg-white p-2.5 text-center"
                  style={{ border: "1px solid #ECE8E1", animationDelay: `${i * 350}ms` }}
                >
                  <div className="text-[20px] leading-none">{emoji}</div>
                  <div className="text-[10.5px] font-bold mt-1" style={{ color: TEXT }}>{label}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex-1" />

        {/* CTA */}
        {showCta && (
          <div className="cg-fade mt-8">
            <button
              type="button"
              onClick={onNext}
              className="cg-pulse-btn w-full rounded-2xl py-4 px-5 font-[Tajawal] text-white flex items-center justify-center gap-2 active:scale-[.98] transition-transform"
              style={{ background: `linear-gradient(135deg, ${ORANGE} 0%, #FF8A33 100%)`, fontWeight: 900, fontSize: 16 }}
            >
              <span>مبروك انت مؤهل للمنصة من اجل برنامجك</span>
              <ChevronLeft className="h-5 w-5" strokeWidth={3} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}



// ============================================================
//  PRICING SCREEN — Online-only follow-up tiers
// ============================================================
type PricingTier = {
  id: "transform" | "pro" | "vip";
  name: string;
  tagline: string;
  pricePerDay: string;
  totalPrice: string;
  features: string[];
  primary: string;
  primarySoft: string;
  primaryBg: string;
  ring: string;
  Icon: typeof Crown;
  topBadge?: string;
};

const PRICING_TIERS: PricingTier[] = [
  {
    id: "transform",
    name: "PLUS",
    tagline: "خطتك الكاملة — التدريب والتغذية الشخصية والمزايا الأساسية المدفوعة.",
    pricePerDay: illustrativeDailyAmount(87, 90),
    totalPrice: "87",
    features: [...PLUS_PLAN_FEATURES],
    primary: "#FF6B00",
    primarySoft: "#FFE6D2",
    primaryBg: "#FFF6EE",
    ring: "#FFB07A",
    Icon: Crown,
  },
  {
    id: "pro",
    name: "PRO",
    tagline: "خطتك التي تتطور معك — أعلى مرونة ومتابعة داخل البرنامج.",
    pricePerDay: illustrativeDailyAmount(147, 90),
    totalPrice: "147",
    features: [...PRO_PLAN_FEATURES],
    primary: "#7C3AED",
    primarySoft: "#EDE3FF",
    primaryBg: "#F7F1FF",
    ring: "#C4A7F2",
    Icon: Gem,
    topBadge: "الأكثر ترويجاً",
  },
  {
    id: "vip",
    name: "VIP",
    tagline: "متابعة أقرب ودعم يومي بأولوية أعلى — ليس 24/7 وليس رداً فورياً مضموناً.",
    pricePerDay: illustrativeDailyAmount(397, 90),
    totalPrice: "397",
    features: [...VIP_PLAN_FEATURES],
    primary: "#7C3AED",
    primarySoft: "#EDE3FF",
    primaryBg: "#F7F1FF",
    ring: "#C4A7F2",
    Icon: Gem,
  },
];

function PricingTierTitle({ tier, color }: { tier: PricingTier; color: string }) {
  return (
    <h3 className="pri-heading text-[22px]" style={{ color }}>
      باقة <span style={{ color: tier.primary }}>{tier.name}</span>
    </h3>
  );
}

const PRICING_CTA_COPY: Record<PricingTier["id"], string> = {
  transform: "فعّل PLUS — 3 أشهر",
  pro: "فعّل PRO — 3 أشهر",
  vip: "فعّل VIP — 3 أشهر",
};

const PUBLIC_PRICING_TIERS = PRICING_TIERS.filter((tier) => tier.id !== "vip");

const PRICING_TIER_TABS: { id: PricingTier["id"]; label: string }[] = [
  { id: "transform", label: "PLUS" },
  { id: "pro", label: "PRO" },
];

function PricingTrustInline() {
  return (
    <div dir="rtl">
      <div
        className="mt-5 grid grid-cols-2 gap-2.5 rounded-2xl p-3"
        style={{ background: "#F0FAF4", border: "1px solid #D8EFE0" }}
      >
        <div className="flex items-center gap-2">
          <div className="shrink-0 h-9 w-9 rounded-xl grid place-items-center" style={{ background: "#E7F7EE" }}>
            <ShieldCheck className="h-4 w-4" style={{ color: "#16A34A" }} strokeWidth={2.4} />
          </div>
          <div className="text-right min-w-0">
            <div className="pri-heading text-[11.5px]" style={{ color: "#16A34A" }}>بياناتك محمية</div>
            <div className="text-[9.5px] text-neutral-500 leading-snug mt-0.5">نحن لا نشارك بياناتك مع أي جهة</div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="shrink-0 h-9 w-9 rounded-xl grid place-items-center" style={{ background: "#E7F7EE" }}>
            <Lock className="h-4 w-4" style={{ color: "#16A34A" }} strokeWidth={2.4} />
          </div>
          <div className="text-right min-w-0">
            <div className="pri-heading text-[11.5px]" style={{ color: "#16A34A" }}>دفع بمراجعة آمنة</div>
            <div className="text-[9.5px] text-neutral-500 leading-snug mt-0.5">تحويل بنكي بمراجعة يدوية — ليس مزود دفع مدمجاً بعد</div>
          </div>
        </div>
      </div>
      <div className="mt-3 flex items-center justify-center gap-1.5 text-[10.5px] text-neutral-500">
        <Lock className="h-3 w-3 shrink-0" />
        <span>كل خطط التدريب والتغذية خاصة بك وحدك</span>
      </div>
    </div>
  );
}

function PricingPriceRing({ tier, mounted, className = "" }: { tier: PricingTier; mounted: boolean; className?: string }) {
  return (
    <div className={`relative shrink-0 h-[96px] w-[96px] -translate-y-3 ${className}`}>
      <svg viewBox="0 0 120 120" className="absolute inset-0 pri-ring -rotate-90">
        <circle cx="60" cy="60" r="54" fill="white" stroke={`${tier.primary}22`} strokeWidth="3" />
        {mounted && (
          <circle
            className="anim"
            cx="60" cy="60" r="54" fill="none"
            stroke={tier.primary} strokeWidth="3" strokeLinecap="round"
            style={{ animationDelay: "0.15s" }}
          />
        )}
      </svg>
      <div className="relative h-full grid place-items-center text-center">
        <div>
          <div className="flex items-baseline justify-center gap-0.5" dir="ltr">
            <span className="pri-heading text-[13px]" style={{ color: tier.primary }}>$</span>
            <span className="pri-heading text-[22px] leading-none" style={{ color: tier.primary }}>{tier.totalPrice}</span>
          </div>
          <div className="text-[9px] text-neutral-500 font-bold mt-0.5">الإجمالي · 3 أشهر</div>
          <div className="mt-0.5 text-[8px] font-medium text-neutral-400">
            {formatIllustrativeDaily(Number(tier.totalPrice), 90)}
          </div>
        </div>
      </div>
    </div>
  );
}

function PricingValueCompare({ tier }: { tier: PricingTier }) {
  const snackApprox = tier.id === "transform" ? "3" : tier.id === "pro" ? "5" : "11";
  const compareBg = tier.id === "transform" ? "#FFF4EB" : "#F7F1FF";

  return (
    <div className="mt-2 relative" dir="rtl">
      <svg
        className="pointer-events-none absolute -top-5 left-3 h-[36px] w-[48px] text-neutral-800/75 z-[1]"
        viewBox="0 0 54 42"
        fill="none"
        aria-hidden
      >
        <path
          d="M50 8 C36 8 26 18 16 34"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <path d="M21 31 L14 36 L18 28" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>

      <div
        className="relative rounded-[18px] px-2.5 py-2.5 min-h-[118px]"
        style={{ background: compareBg, border: `1px solid ${tier.primary}22` }}
      >
        <div className="flex h-full items-stretch gap-2">
          <div className="shrink-0 flex flex-col items-center justify-center gap-1 px-1 w-[58px]">
            <img
              src={pricingSnackCompare}
              alt=""
              className="h-[46px] w-full max-w-[54px] object-contain object-bottom"
            />
            <span className="text-[10px] font-extrabold text-neutral-600">≈ {snackApprox}$</span>
          </div>

          <div className="flex-1 text-right min-w-0 flex flex-col justify-center">
            <div className="pri-heading text-[11px] leading-snug" style={{ color: tier.primary }}>
              {formatIllustrativeDaily(Number(tier.totalPrice), 90)}...
            </div>
            <p className="mt-1 text-[9px] text-neutral-600 leading-[1.55]">
              أقل من ثمن كوب قهوة ووجبة خفيفة، استثمار في برنامجك لمدة{" "}
              <span className="font-extrabold" style={{ color: tier.primary }}>3 أشهر</span>.
            </p>
          </div>

          <div className="shrink-0 flex flex-col items-center justify-center gap-1">
            <div className="relative flex items-center gap-0.5">
              <img src={pricingCompareBefore} alt="" className="h-[52px] w-[38px] rounded-lg object-cover object-top" />
              <span className="text-[#22C55E] text-[11px] font-black leading-none">←</span>
              <img src={pricingCompareAfter} alt="" className="h-[52px] w-[38px] rounded-lg object-cover object-top" />
            </div>
            <span
              className="rounded-md px-2 py-0.5 text-[8px] font-extrabold text-white whitespace-nowrap"
              style={{ background: "#22C55E" }}
            >
              تغيير حقيقي يدوم
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

function PricingFeaturesList({
  features,
  primary,
  textColor,
  mountDelayMs = 0,
}: {
  features: string[];
  primary: string;
  textColor: string;
  mountDelayMs?: number;
}) {
  const [revealedCount, setRevealedCount] = useState(0);

  useEffect(() => {
    setRevealedCount(0);
    const timers: number[] = [];
    features.forEach((_, i) => {
      timers.push(
        window.setTimeout(() => setRevealedCount(i + 1), mountDelayMs + i * 500),
      );
    });
    return () => timers.forEach(clearTimeout);
  }, [features, mountDelayMs]);

  return (
    <ul dir="rtl" className="mt-4 space-y-2.5">
      {features.map((f, i) => {
        const isChecked = i < revealedCount;
        return (
          <li key={i} className="flex items-center gap-2.5 text-[13px]" style={{ color: textColor }}>
            <span
              className={`pri-feat-icon shrink-0 h-5 w-5 rounded-full grid place-items-center ${isChecked ? "pri-feat-icon--checked" : "pri-feat-icon--pending"}`}
              style={{ "--feat-primary": primary } as React.CSSProperties}
            >
              {isChecked ? (
                <Check className="h-3 w-3 text-white pri-feat-check" strokeWidth={3.5} />
              ) : (
                <span className="pri-feat-dot" aria-hidden="true" />
              )}
            </span>
            <span className="flex-1 text-right leading-tight">{f}</span>
          </li>
        );
      })}
    </ul>
  );
}

function PricingScreen({ name, total = 14, onBack, onSelectTier }: { name: string; total?: number; onBack: () => void; onSelectTier: (id: PricingTier["id"]) => void }) {
  const ORANGE = "#FF6B00";
  const TEXT = "#0F172A";
  const HEADING_FONT = "'Cairo','Tajawal',sans-serif";
  const [selected, setSelected] = useState<PricingTier["id"] | null>("pro");
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => setMounted(true), 30);
    return () => clearTimeout(t);
  }, []);

  void name;

  const handleChoose = (tier: PricingTier) => {
    setSelected(tier.id);
    triggerSelectionHaptic();
    window.setTimeout(() => onSelectTier(tier.id), HAPTIC_NAV_DELAY_MS);
  };

  const handleTabSelect = (id: PricingTier["id"]) => {
    if (selected === id) return;
    setSelected(id);
    triggerSelectionHaptic();
  };

  const activeTier = PUBLIC_PRICING_TIERS.find((t) => t.id === selected) ?? PUBLIC_PRICING_TIERS[1];

  return (
    <div className="relative h-full w-full overflow-y-auto" dir="rtl" style={{ background: "#FFFFFF", fontFamily: FONT }}>
      <style>{`
        @keyframes pri-in { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: translateY(0); } }
        @keyframes pri-in-fade { from { opacity: 0; } to { opacity: 1; } }
        @keyframes pri-ring { from { stroke-dashoffset: 360; } to { stroke-dashoffset: 0; } }
        .pri-in { animation: pri-in .45s cubic-bezier(.2,.8,.2,1) both; }
        .pri-glass-wrap--pro.pri-in { animation: pri-in-fade .45s cubic-bezier(.2,.8,.2,1) both; }
        .pri-ring circle.anim { stroke-dasharray: 360; animation: pri-ring 1.2s ease-out forwards; }
        .pri-heading { font-family: ${HEADING_FONT}; font-weight: 900; letter-spacing: -0.01em; }

        @keyframes pri-glass-shine {
          0% { transform: translateX(-145%) skewX(-14deg); opacity: 0; }
          14% { opacity: 0.28; }
          100% { transform: translateX(145%) skewX(-14deg); opacity: 0; }
        }
        @keyframes pri-glass-glow-pro {
          0%, 100% {
            box-shadow:
              0 24px 52px -20px rgba(37,99,235,0.42),
              0 10px 28px -14px rgba(37,99,235,0.2),
              0 0 0 1px rgba(147,197,253,0.35),
              inset 0 1px 0 rgba(255,255,255,0.92),
              inset 0 -1px 0 rgba(37,99,235,0.06);
          }
          50% {
            box-shadow:
              0 30px 64px -16px rgba(37,99,235,0.55),
              0 14px 32px -12px rgba(59,130,246,0.28),
              0 0 0 1px rgba(96,165,250,0.5),
              inset 0 1px 0 rgba(255,255,255,0.98),
              inset 0 -1px 0 rgba(37,99,235,0.1);
          }
        }

        .pri-glass-wrap {
          position: relative;
          z-index: 1;
        }
        .pri-glass-wrap--pro {
          z-index: 2;
          padding-top: 12px;
        }
        .pri-glass-wrap--badge {
          padding-top: 4px;
        }
        .pri-glass-badge {
          top: 12px;
          transform: translateY(-50%);
        }

        .pri-glass-card {
          position: relative;
          border-radius: 28px;
          overflow: hidden;
          padding: 18px 16px;
          backdrop-filter: blur(14px) saturate(1.15);
          -webkit-backdrop-filter: blur(14px) saturate(1.15);
          isolation: isolate;
          transition: box-shadow .25s ease, border-color .25s ease;
        }
        .pri-glass-card--badge {
          padding-top: 28px;
        }

        .pri-glass-shine {
          pointer-events: none;
          position: absolute;
          inset: 0;
          z-index: 0;
          border-radius: 28px;
          background: linear-gradient(105deg, transparent 44%, rgba(255,255,255,0.16) 50%, transparent 56%);
        }
        .pri-glass-shine--pro {
          background: linear-gradient(105deg, transparent 44%, rgba(255,255,255,0.32) 50%, transparent 56%);
          animation: pri-glass-shine 5.2s ease-in-out infinite;
          will-change: transform;
        }

        .pri-glass-edge {
          pointer-events: none;
          position: absolute;
          inset-inline: 20px;
          top: 0;
          z-index: 1;
          height: 1px;
          background: linear-gradient(90deg, transparent 12%, rgba(255,255,255,0.45) 50%, transparent 88%);
        }
        .pri-glass-edge--pro {
          background: linear-gradient(90deg, transparent 8%, rgba(255,255,255,0.55) 28%, rgba(255,255,255,0.95) 50%, rgba(255,255,255,0.55) 72%, transparent 92%);
        }

        .pri-glass-inner-glow {
          pointer-events: none;
          position: absolute;
          inset: 0;
          z-index: 0;
          border-radius: 28px;
        }
        .pri-glass-inner-glow--pro {
          background: radial-gradient(ellipse 85% 55% at 50% -8%, rgba(59,130,246,0.14) 0%, transparent 68%);
        }
        .pri-glass-inner-glow--transform {
          background: radial-gradient(ellipse 80% 50% at 50% -6%, rgba(255,107,0,0.08) 0%, transparent 65%);
        }
        .pri-glass-inner-glow--vip {
          background: radial-gradient(ellipse 80% 50% at 50% -6%, rgba(124,58,237,0.1) 0%, transparent 65%);
        }

        .pri-glass-transform {
          background: linear-gradient(155deg, rgba(255,255,255,0.97) 0%, rgba(255,248,240,0.91) 48%, rgba(255,230,210,0.84) 100%);
          border: 1.5px solid rgba(255,107,0,0.24);
          box-shadow:
            0 10px 28px -18px rgba(255,107,0,0.16),
            inset 0 1px 0 rgba(255,255,255,0.84),
            inset 0 -1px 0 rgba(255,107,0,0.04);
        }
        .pri-glass-transform.pri-glass-selected {
          border-color: rgba(255,107,0,0.52);
          box-shadow:
            0 16px 36px -16px rgba(255,107,0,0.28),
            inset 0 1px 0 rgba(255,255,255,0.9),
            inset 0 -1px 0 rgba(255,107,0,0.06);
        }

        .pri-glass-pro {
          background: linear-gradient(155deg, rgba(255,255,255,0.98) 0%, rgba(245,249,255,0.93) 42%, rgba(224,236,255,0.86) 100%);
          backdrop-filter: blur(20px) saturate(1.35);
          -webkit-backdrop-filter: blur(20px) saturate(1.35);
          border: 1.5px solid rgba(96,165,250,0.48);
          animation: pri-glass-glow-pro 3.4s ease-in-out infinite;
        }
        .pri-glass-pro.pri-glass-selected {
          border-color: rgba(37,99,235,0.72);
        }

        .pri-glass-vip {
          background: linear-gradient(155deg, rgba(255,255,255,0.97) 0%, rgba(249,245,255,0.91) 48%, rgba(237,227,255,0.84) 100%);
          border: 1.5px solid rgba(124,58,237,0.28);
          box-shadow:
            0 12px 30px -18px rgba(124,58,237,0.2),
            inset 0 1px 0 rgba(255,255,255,0.84),
            inset 0 -1px 0 rgba(124,58,237,0.05);
        }
        .pri-glass-vip.pri-glass-selected {
          border-color: rgba(124,58,237,0.55);
          box-shadow:
            0 18px 40px -16px rgba(124,58,237,0.32),
            inset 0 1px 0 rgba(255,255,255,0.9),
            inset 0 -1px 0 rgba(124,58,237,0.07);
        }

        @keyframes pri-cta-pulse {
          0%, 100% { box-shadow: 0 10px 22px -10px var(--cta-glow), 0 0 0 0 var(--cta-ring); }
          50% { box-shadow: 0 14px 28px -8px var(--cta-glow), 0 0 0 4px var(--cta-ring); }
        }
        @keyframes pri-cta-shimmer {
          0% { transform: translateX(120%) skewX(-12deg); opacity: 0; }
          18% { opacity: 0.45; }
          100% { transform: translateX(-120%) skewX(-12deg); opacity: 0; }
        }
        .pri-cta-btn {
          position: relative;
          overflow: hidden;
          isolation: isolate;
          animation: pri-cta-pulse 2.8s ease-in-out infinite;
        }
        .pri-cta-btn::after {
          content: "";
          pointer-events: none;
          position: absolute;
          inset: 0;
          background: linear-gradient(105deg, transparent 40%, rgba(255,255,255,0.28) 50%, transparent 60%);
          animation: pri-cta-shimmer 3.6s ease-in-out infinite;
        }
        .pri-cta-arrow {
          transition: transform .2s ease;
        }
        .pri-cta-btn:active .pri-cta-arrow {
          transform: translateX(-3px);
        }

        @keyframes pri-feat-pop {
          0% { transform: scale(0.5); opacity: 0; }
          60% { transform: scale(1.12); opacity: 1; }
          100% { transform: scale(1); opacity: 1; }
        }
        @keyframes pri-feat-pulse-dot {
          0%, 100% { transform: scale(1); opacity: 0.55; }
          50% { transform: scale(1.15); opacity: 0.85; }
        }
        .pri-feat-icon {
          transition: background-color .35s ease, box-shadow .35s ease;
        }
        .pri-feat-icon--pending {
          background: color-mix(in srgb, var(--feat-primary) 14%, transparent);
          border: 1.5px solid color-mix(in srgb, var(--feat-primary) 38%, transparent);
        }
        .pri-feat-icon--checked {
          background: var(--feat-primary);
          box-shadow: 0 4px 10px -4px var(--feat-primary);
          animation: pri-feat-pop .45s cubic-bezier(.2,.8,.2,1) both;
        }
        .pri-feat-dot {
          display: block;
          width: 6px;
          height: 6px;
          border-radius: 9999px;
          background: var(--feat-primary);
          animation: pri-feat-pulse-dot 1.8s ease-in-out infinite;
        }
        .pri-feat-check {
          animation: pri-feat-pop .4s cubic-bezier(.2,.8,.2,1) both;
        }

        @keyframes pri-rate-shimmer {
          0% { transform: translateX(130%) skewX(-14deg); opacity: 0; }
          16% { opacity: 0.65; }
          100% { transform: translateX(-130%) skewX(-14deg); opacity: 0; }
        }
        @keyframes pri-rate-glow {
          0%, 100% {
            box-shadow:
              0 0 0 1px rgba(255,255,255,0.7) inset,
              0 4px 14px -6px var(--rate-glow);
          }
          50% {
            box-shadow:
              0 0 0 1px rgba(255,255,255,0.95) inset,
              0 6px 20px -4px var(--rate-glow),
              0 0 18px -2px var(--rate-glow-soft);
          }
        }
        .pri-rate-badge {
          position: relative;
          overflow: hidden;
          isolation: isolate;
          animation: pri-rate-glow 2.6s ease-in-out infinite;
        }
        .pri-rate-badge::after {
          content: "";
          pointer-events: none;
          position: absolute;
          inset: 0;
          background: linear-gradient(105deg, transparent 36%, rgba(255,255,255,0.72) 50%, transparent 64%);
          animation: pri-rate-shimmer 3.4s ease-in-out infinite;
        }

        @keyframes pri-tab-panel-in {
          from { opacity: 0; transform: translateY(10px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .pri-tier-tabs {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 0;
          border-radius: 0;
          background: transparent;
          border: none;
          box-shadow: none;
        }
        .pri-tier-tab {
          position: relative;
          border-radius: 0;
          padding: 10px 4px 8px;
          text-align: center;
          background: transparent;
          border: none;
          border-top: 2.5px solid transparent;
          border-bottom: 2.5px solid transparent;
          transition: border-color .22s ease, color .22s ease;
        }
        .pri-tier-tab--active {
          background: transparent;
          box-shadow: none;
        }
        .pri-plan-card {
          position: relative;
          border-radius: 20px;
          overflow: hidden;
          padding: 16px 14px 14px;
          background: #fff;
          box-shadow: 0 10px 28px -16px rgba(15, 23, 42, 0.12);
          transition: border-color .25s ease, box-shadow .25s ease;
        }
        .pri-tab-panel {
          animation: pri-tab-panel-in .35s cubic-bezier(.2,.8,.2,1) both;
        }
        .pri-sticky-cta {
          backdrop-filter: blur(14px);
          -webkit-backdrop-filter: blur(14px);
        }
      `}</style>

      {/* Header */}
      <div className="px-5 pt-5 pb-3 max-w-md mx-auto md:max-w-none">
        <div className="flex items-center justify-between">
          <button onClick={onBack} className="flex items-center gap-1 text-neutral-500 text-[13px] font-bold active:scale-95">
            <ChevronRight className="h-4 w-4" />
            رجوع
          </button>
          <div className="text-[12px] font-extrabold" style={{ color: ORANGE }}>{total} من {total}</div>
          <div className="w-12" />
        </div>
        <div className="mt-3 flex gap-1.5">
          {Array.from({ length: total }).map((_, i) => (
            <div key={i} className="flex-1 h-1.5 rounded-full" style={{ background: ORANGE }} />
          ))}
        </div>
      </div>

      <div className="px-5 pb-28 max-w-md mx-auto md:max-w-none">
        {/* Title */}
        <div className="pri-in mt-4 w-full text-center">
          <h1
            className="pri-heading text-[24px] leading-snug"
            style={{ color: TEXT, fontFamily: "'Tajawal', 'Cairo', sans-serif" }}
          >
            اختر مستوى <span style={{ color: ORANGE }}>المتابعة</span> المناسب لك
          </h1>
        </div>
        <p className="pri-in mt-2 text-center text-[12.5px] text-neutral-500 leading-relaxed" style={{ animationDelay: ".08s" }}>
          الباقات الرسمية الرقمية: PLUS وPRO وVIP لمدة 3 أو 6 أشهر. النتائج تختلف من شخص لآخر.
        </p>

        {/* Tier switcher */}
        <div className="pri-in mt-5 border-b border-neutral-200/80" style={{ animationDelay: ".12s" }}>
          <div dir="rtl" className="pri-tier-tabs" role="tablist" aria-label="اختر الباقة">
            {PRICING_TIER_TABS.map((tab) => {
              const tierMeta = PUBLIC_PRICING_TIERS.find((t) => t.id === tab.id)!;
              const TabIcon = tierMeta.Icon;
              const isActive = selected === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => handleTabSelect(tab.id)}
                  className={`pri-tier-tab ${isActive ? "pri-tier-tab--active" : ""} active:scale-[0.98]`}
                  style={{
                    borderTopColor: isActive ? tierMeta.primary : "transparent",
                    borderBottomColor: isActive ? tierMeta.primary : "transparent",
                  }}
                >
                  <div
                    className="flex items-center justify-center gap-1 pri-heading text-[13px]"
                    style={{ color: isActive ? tierMeta.primary : TEXT }}
                  >
                    {tab.id !== "transform" && (
                      <TabIcon
                        className="h-3.5 w-3.5"
                        style={{ color: tab.id === "pro" ? "#F59E0B" : tierMeta.primary }}
                        strokeWidth={2.3}
                        fill={tab.id === "vip" ? `${tierMeta.primary}33` : tab.id === "pro" ? "#F59E0B" : "none"}
                      />
                    )}
                    <span>{tab.label}</span>
                  </div>
                  <div className="mt-0.5 text-[10px] font-bold text-neutral-500">
                    ${tierMeta.totalPrice} · 3 أشهر
                  </div>
                  <div className="text-[9px] font-medium text-neutral-400">
                    أقل من ${tierMeta.pricePerDay}/يوم
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Active tier card */}
        <div className="mt-3">
          {(() => {
            const tier = activeTier;

            return (
              <div key={tier.id} className="pri-tab-panel relative">
                {tier.topBadge && selected === "pro" && (
                  <div
                    className="absolute -top-3 right-5 z-20 flex items-center gap-1.5 px-3 py-1 rounded-full text-white text-[11px] font-extrabold"
                    style={{ background: tier.primary, boxShadow: `0 6px 14px -6px ${tier.primary}88` }}
                  >
                    <span>{tier.topBadge}</span>
                    <Star className="h-3 w-3" fill="#fff" strokeWidth={0} />
                  </div>
                )}

                <div
                  className="pri-plan-card"
                  style={{
                    border: `1.5px solid ${tier.primary}${selected === tier.id ? "88" : "33"}`,
                  }}
                >
                  <div className="flex items-start gap-2">
                    <div className="flex-1 text-right min-w-0">
                      <div className="flex items-center gap-2">
                        <tier.Icon className="h-6 w-6 shrink-0" style={{ color: tier.primary }} strokeWidth={2.4} fill={tier.id === "vip" ? `${tier.primary}33` : "none"} />
                        <PricingTierTitle tier={tier} color={TEXT} />
                      </div>
                      {tier.id === "vip" && (
                        <div className="mt-1 text-[11.5px] font-extrabold" style={{ color: tier.primary }}>عدد محدود جداً</div>
                      )}
                      <p className="mt-1.5 text-[12px] text-neutral-500 leading-relaxed">{tier.tagline}</p>
                    </div>
                    <PricingPriceRing tier={tier} mounted={mounted} />
                  </div>

                  <div className="mt-2 flex justify-center">
                    <div
                      className="pri-rate-badge inline-flex rounded-full px-3 py-1 text-[10.5px] font-bold"
                      style={{
                        background: `${tier.primary}16`,
                        color: tier.primary,
                        border: `1px solid ${tier.primary}33`,
                        ["--rate-glow" as string]: `${tier.primary}44`,
                        ["--rate-glow-soft" as string]: `${tier.primary}22`,
                      }}
                    >
                      <span className="relative z-[1]">السعر الرسمي ${tier.totalPrice} لمدة 3 أشهر</span>
                    </div>
                  </div>

                  <PricingValueCompare tier={tier} />

                  <PricingFeaturesList
                    features={tier.features}
                    primary={tier.primary}
                    textColor={TEXT}
                    mountDelayMs={300}
                  />

                  <PricingTrustInline />
                </div>
              </div>
            );
          })()}
        </div>
      </div>

      {/* Sticky CTA */}
      <div
        className="pri-sticky-cta fixed inset-x-0 bottom-0 z-30 border-t border-black/[0.06] bg-white/88 md:inset-x-auto md:left-1/2 md:w-full md:max-w-lg md:-translate-x-1/2 lg:max-w-xl"
        style={{ boxShadow: "0 -12px 32px -16px rgba(15,23,42,0.18)" }}
      >
        <div className="mx-auto max-w-md px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
          <button
            onClick={() => handleChoose(activeTier)}
            className="pri-cta-btn w-full flex items-center justify-center gap-2.5 active:scale-[0.98] transition-transform"
            style={{
              height: 56,
              borderRadius: 16,
              background: activeTier.primary,
              color: "#fff",
              fontFamily: HEADING_FONT,
              fontWeight: 900,
              fontSize: 15.5,
              ["--cta-glow" as string]: `${activeTier.primary}88`,
              ["--cta-ring" as string]: `${activeTier.primary}33`,
            }}
          >
            <span className="relative z-[1] tracking-tight">{PRICING_CTA_COPY[activeTier.id]}</span>
            <span
              className="pri-cta-arrow relative z-[1] h-7 w-7 rounded-full grid place-items-center"
              style={{ background: "rgba(255,255,255,.22)" }}
            >
              <ChevronLeft className="h-4 w-4 text-white" strokeWidth={3} />
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}

function PaymentScreen({ name, tierId, total = 14, onBack }: { name: string; tierId: PricingTier["id"]; total?: number; onBack: () => void }) {
  if (tierId === "vip") {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center" dir="rtl">
        <p className="text-sm font-black text-[#0F172A]">VIP غير متاح للبيع العام</p>
        <p className="text-xs text-neutral-500">اختر PLUS أو PRO للمتابعة.</p>
        <button type="button" onClick={onBack} className="rounded-full bg-[#FF6B00] px-5 py-2.5 text-sm font-black text-white">
          العودة للباقات
        </button>
      </div>
    );
  }
  const tier = PUBLIC_PRICING_TIERS.find((t) => t.id === tierId) ?? PUBLIC_PRICING_TIERS[0];
  return (
    <CheckoutScreen
      name={name}
      tier={{
        id: tier.id,
        name: tier.name,
        pricePerDay: tier.pricePerDay,
        totalPrice: tier.totalPrice,
        billingPeriodMonths: 3,
        topBadge: tier.topBadge,
      }}
      total={total}
      onBack={onBack}
    />
  );
}
