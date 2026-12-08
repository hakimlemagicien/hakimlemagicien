import { createFileRoute, notFound } from "@tanstack/react-router";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, Minus, Plus, RotateCcw } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import coachPortrait from "@/assets/Coach_Hakim_Branded_Profile_PNG/03_Black_Guidance.png";
import { cn } from "@/lib/utils";

/**
 * Live preview (dev only, 2026-12-07): 5 layouts of the set-report window for the owner to
 * pick from. Same glass blur background in all of them. Static sample data, nothing saved.
 */
export const Route = createFileRoute("/dev/report-variants")({
  head: () => ({ meta: [{ title: "نماذج نافذة التقرير | MAAKFIT" }] }),
  beforeLoad: () => {
    if (!import.meta.env.DEV) throw notFound();
  },
  component: ReportVariantsPage,
});

const ORANGE = "#EE7620";
const DARK = "#18181A";
const MESSAGE =
  "ياسين، تسجيل أدائك الحقيقي بعد كل جولة يساعدني على متابعة تطورك وتطوير برنامجك التدريبي بدقة.";
const EFFORTS = ["أسهل من المطلوب", "مناسب", "صعب جداً", "لم أستطع الإكمال كما طُلب"];

const VARIANTS = [
  { id: 1, name: "الرسالة فوق البطاقة" },
  { id: 2, name: "الرسالة داخل البطاقة" },
  { id: 3, name: "لوحة من الأسفل" },
  { id: 4, name: "مضغوطة" },
  { id: 5, name: "رسالة علوية مؤقتة" },
] as const;

type Draft = { weight: number; reps: number; effort: number; pain: boolean; notes: string };

function useDraft() {
  const [draft, setDraft] = useState<Draft>({
    weight: 20,
    reps: 12,
    effort: 1,
    pain: false,
    notes: "",
  });
  return { draft, setDraft };
}

/* ───────────── background: the exercise screen, blurred ───────────── */

function ExerciseBackdrop() {
  return (
    <div className="absolute inset-0 bg-[#F8F5F1] p-4" aria-hidden>
      <div className="text-center">
        <p className="text-[15px] font-black">سكول كرشر</p>
        <p className="text-[10px] font-bold text-neutral-500">
          مقاومة بالأوزان · 12 من 16 · الجولة 1 من 3
        </p>
      </div>
      <div className="mt-2 flex h-1.5 gap-[3px]">
        {Array.from({ length: 16 }).map((_, i) => (
          <div
            key={i}
            className="h-full flex-1 rounded-full"
            style={{ background: i < 11 ? ORANGE : "#e5e1db" }}
          />
        ))}
      </div>
      <div className="mt-3 aspect-square w-full overflow-hidden rounded-[24px] bg-neutral-300">
        <img src={coachPortrait} alt="" className="h-full w-full object-cover" />
      </div>
      <div className="mt-3 grid grid-cols-4 gap-2 rounded-[20px] bg-neutral-200/80 p-3 text-center text-[11px] font-bold">
        <span>3 مجموعات</span>
        <span>8–12</span>
        <span>20 كغ</span>
        <span>180 ث</span>
      </div>
      <div className="mt-3 h-24 rounded-[24px] bg-white" />
    </div>
  );
}

function Blur({ onClick }: { onClick?: () => void }) {
  return (
    <button
      type="button"
      aria-label="إغلاق"
      onClick={onClick}
      className="absolute inset-0 bg-[#18181A]/25 backdrop-blur-[8px]"
    />
  );
}

/* ───────────── shared form pieces (current design) ───────────── */

function Stepper({
  label,
  value,
  onChange,
  step,
  small,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  step: number;
  small?: boolean;
}) {
  const btn = small ? "h-9 w-9" : "h-11 w-11";
  return (
    <div className={cn("flex items-center justify-center", small ? "gap-1.5" : "gap-3")}>
      <button
        type="button"
        aria-label={`تقليل ${label}`}
        onClick={() => onChange(Math.max(0, value - step))}
        className={cn(
          "grid place-items-center rounded-xl border border-black/5 bg-white/60 active:scale-95",
          btn,
        )}
      >
        <Minus className="h-4 w-4" />
      </button>
      <p
        className={cn(
          "rounded-xl bg-white/70 px-2 py-1.5 text-center font-black tabular-nums",
          small ? "min-w-[44px] text-xl" : "min-w-[72px] text-2xl",
        )}
      >
        {value}
      </p>
      <button
        type="button"
        aria-label={`زيادة ${label}`}
        onClick={() => onChange(value + step)}
        className={cn(
          "grid place-items-center rounded-xl border border-black/5 bg-white/60 active:scale-95",
          btn,
        )}
      >
        <Plus className="h-4 w-4" />
      </button>
    </div>
  );
}

function Field({
  title,
  hint,
  children,
  compact,
}: {
  title: string;
  hint?: string;
  children: ReactNode;
  compact?: boolean;
}) {
  return (
    <div className={cn("rounded-2xl border border-black/5 bg-white/35", compact ? "p-2.5" : "p-3")}>
      <p className="text-center text-xs font-bold text-neutral-500">{title}</p>
      {hint ? <p className="mt-0.5 text-center text-[11px] text-neutral-500">{hint}</p> : null}
      <div className="mt-2">{children}</div>
    </div>
  );
}

function EffortGrid({
  value,
  onChange,
  row,
}: {
  value: number;
  onChange: (i: number) => void;
  row?: boolean;
}) {
  return (
    <div className={cn("grid gap-2", row ? "grid-cols-4" : "grid-cols-2")}>
      {EFFORTS.map((label, i) => (
        <button
          key={label}
          type="button"
          onClick={() => onChange(i)}
          className={cn(
            "rounded-xl border px-1.5 font-bold leading-tight transition-colors",
            row ? "min-h-12 text-[10px]" : "min-h-11 text-[11px]",
            value === i
              ? "border-[#EE7620] bg-[#EE7620]/15 text-[#EE7620]"
              : "border-black/5 bg-white/40 text-neutral-500",
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function ReportBody({
  draft,
  setDraft,
  compact = false,
}: {
  draft: Draft;
  setDraft: (fn: (d: Draft) => Draft) => void;
  compact?: boolean;
}) {
  const [notesOpen, setNotesOpen] = useState(false);
  return (
    <div className={cn(compact ? "space-y-3" : "space-y-4")}>
      <div className="text-center">
        <p className="text-xs font-bold text-neutral-500">تقرير الجولة</p>
        <p className="mt-0.5 text-lg font-black">1 من 3</p>
      </div>
      {compact ? (
        <div className="grid grid-cols-2 gap-2">
          <Field title="الحمل (كغ)" compact>
            <Stepper
              small
              label="الحمل"
              value={draft.weight}
              step={2}
              onChange={(v) => setDraft((d) => ({ ...d, weight: v }))}
            />
          </Field>
          <Field title="التكرارات" compact>
            <Stepper
              small
              label="التكرارات"
              value={draft.reps}
              step={1}
              onChange={(v) => setDraft((d) => ({ ...d, reps: v }))}
            />
          </Field>
        </div>
      ) : (
        <>
          <Field title="الحمل المستخدم (كجم)" hint="خطوة 2 كجم · أو اكتب مباشرة">
            <Stepper
              label="الحمل"
              value={draft.weight}
              step={2}
              onChange={(v) => setDraft((d) => ({ ...d, weight: v }))}
            />
          </Field>
          <Field title="التكرارات المنفَّذة" hint="الهدف: 8–12">
            <Stepper
              label="التكرارات"
              value={draft.reps}
              step={1}
              onChange={(v) => setDraft((d) => ({ ...d, reps: v }))}
            />
          </Field>
        </>
      )}
      <div>
        <p className="mb-2 text-center text-xs font-bold text-neutral-500">مستوى الجهد</p>
        <EffortGrid
          value={draft.effort}
          onChange={(i) => setDraft((d) => ({ ...d, effort: i }))}
          row={compact}
        />
      </div>
      <label className="flex min-h-11 items-center gap-2 rounded-2xl border border-black/5 bg-white/35 px-3 text-xs font-bold text-neutral-500">
        <input
          type="checkbox"
          checked={draft.pain}
          onChange={(e) => setDraft((d) => ({ ...d, pain: e.target.checked }))}
          className="h-4 w-4 accent-[#EE7620]"
        />
        شعرت بألم أو تنفيذ غير آمن
      </label>
      {compact && !notesOpen ? (
        <button
          type="button"
          onClick={() => setNotesOpen(true)}
          className="w-full text-center text-[12px] font-bold text-neutral-500"
        >
          + إضافة ملاحظة (اختياري)
        </button>
      ) : (
        <div>
          <p className="mb-2 text-center text-xs font-bold text-neutral-500">ملاحظات (اختياري)</p>
          <textarea
            rows={2}
            value={draft.notes}
            onChange={(e) => setDraft((d) => ({ ...d, notes: e.target.value }))}
            placeholder="أضف ملاحظة عن الأداء..."
            className="w-full resize-none rounded-2xl border border-black/5 bg-white/40 px-3 py-2 text-sm outline-none"
          />
        </div>
      )}
      <div className="space-y-2 pt-1">
        <button
          type="button"
          className="h-12 w-full rounded-2xl text-sm font-black text-white"
          style={{ backgroundColor: ORANGE }}
        >
          حفظ المجموعة
        </button>
        <button
          type="button"
          className="h-11 w-full rounded-2xl border border-black/5 bg-white/40 text-sm font-bold text-neutral-500"
        >
          تخطي
        </button>
      </div>
    </div>
  );
}

const glassCard =
  "overflow-hidden rounded-[28px] border border-white/40 bg-white/70 shadow-[0_24px_60px_-24px_rgba(15,23,42,0.45)] backdrop-blur-xl";

function CoachBubble({ className }: { className?: string }) {
  return (
    <motion.div
      initial={{ opacity: 0, x: 60, scale: 0.6, filter: "blur(6px)" }}
      animate={{ opacity: 1, x: 0, scale: 1, filter: "blur(0px)" }}
      transition={{ type: "spring", stiffness: 380, damping: 22, delay: 0.6 }}
      className={cn(
        "rounded-2xl border border-white/55 bg-white/95 p-3 shadow-[0_14px_36px_-14px_rgba(15,23,42,0.5)]",
        className,
      )}
    >
      <div className="flex items-start gap-2.5">
        <img src={coachPortrait} alt="" className="size-9 shrink-0 rounded-full object-cover" />
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-black">الكوتش حكيم</p>
          <p className="mt-1 text-[12px] font-medium leading-relaxed text-neutral-800">{MESSAGE}</p>
        </div>
      </div>
    </motion.div>
  );
}

/* ───────────── the 5 variants ───────────── */

/** 1 — message in the layout above the card (the fix now in the app). */
function VariantAbove() {
  const { draft, setDraft } = useDraft();
  return (
    <div className="absolute inset-0 overflow-y-auto">
      <Blur />
      <div className="pointer-events-none relative mx-auto flex min-h-full max-w-[26rem] flex-col justify-center gap-2 px-4 py-4">
        <CoachBubble className="pointer-events-auto mr-0 ml-auto max-w-[20rem]" />
        <div className={cn(glassCard, "pointer-events-auto px-4 py-4")}>
          <ReportBody draft={draft} setDraft={setDraft} />
        </div>
      </div>
    </div>
  );
}

/** 2 — Hakim is the first row inside the glass card. */
function VariantInside() {
  const { draft, setDraft } = useDraft();
  return (
    <div className="absolute inset-0 overflow-y-auto">
      <Blur />
      <div className="pointer-events-none relative mx-auto flex min-h-full max-w-[26rem] flex-col justify-center px-4 py-4">
        <div className={cn(glassCard, "pointer-events-auto")}>
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            transition={{ duration: 0.45, delay: 0.6 }}
            className="flex items-start gap-2.5 border-b border-black/5 bg-white/60 px-4 py-3"
          >
            <img
              src={coachPortrait}
              alt=""
              className="size-10 shrink-0 rounded-full object-cover ring-2"
              style={{ ["--tw-ring-color" as string]: ORANGE }}
            />
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-black" style={{ color: ORANGE }}>
                الكوتش حكيم
              </p>
              <p className="mt-0.5 text-[12px] font-medium leading-relaxed text-neutral-800">
                {MESSAGE}
              </p>
            </div>
          </motion.div>
          <div className="px-4 py-4">
            <ReportBody draft={draft} setDraft={setDraft} />
          </div>
        </div>
      </div>
    </div>
  );
}

/** 3 — bottom sheet: the card rises from the bottom, message floats above it. */
function VariantSheet() {
  const { draft, setDraft } = useDraft();
  return (
    <div className="absolute inset-0 flex flex-col justify-end">
      <Blur />
      <div className="pointer-events-none relative flex max-h-full flex-col gap-2">
        <div className="px-4">
          <CoachBubble className="pointer-events-auto mr-0 ml-auto max-w-[20rem]" />
        </div>
        <motion.div
          initial={{ y: 80, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ type: "spring", stiffness: 300, damping: 30 }}
          className="pointer-events-auto overflow-y-auto rounded-t-[30px] border border-white/40 bg-white/75 px-4 pb-6 pt-2 shadow-[0_-20px_50px_-24px_rgba(15,23,42,0.45)] backdrop-blur-xl"
        >
          <div className="mx-auto mb-3 h-1.5 w-11 rounded-full bg-black/15" />
          <ReportBody draft={draft} setDraft={setDraft} />
        </motion.div>
      </div>
    </div>
  );
}

/** 4 — compact: one-line message chip (tap to read), tighter form fits without scrolling. */
function VariantCompact() {
  const { draft, setDraft } = useDraft();
  const [open, setOpen] = useState(false);
  return (
    <div className="absolute inset-0 overflow-y-auto">
      <Blur />
      <div className="pointer-events-none relative mx-auto flex min-h-full max-w-[26rem] flex-col justify-center gap-2 px-4 py-4">
        <motion.button
          type="button"
          onClick={() => setOpen((v) => !v)}
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.6 }}
          className="pointer-events-auto flex w-full items-start gap-2 rounded-2xl border border-white/55 bg-white/95 px-2.5 py-2 text-right shadow-[0_10px_26px_-14px_rgba(15,23,42,0.45)]"
        >
          <img src={coachPortrait} alt="" className="size-8 shrink-0 rounded-full object-cover" />
          <p
            className={cn(
              "min-w-0 flex-1 text-[12px] font-bold leading-relaxed text-neutral-800",
              !open && "line-clamp-1",
            )}
          >
            {MESSAGE}
          </p>
          <ChevronDown
            className={cn(
              "mt-1 h-4 w-4 shrink-0 text-neutral-400 transition-transform",
              open && "rotate-180",
            )}
          />
        </motion.button>
        <div className={cn(glassCard, "pointer-events-auto px-4 py-3.5")}>
          <ReportBody draft={draft} setDraft={setDraft} compact />
        </div>
      </div>
    </div>
  );
}

/** 5 — dark coach toast at the top for 5 s (with a timer line), card uses the full height. */
function VariantToast() {
  const { draft, setDraft } = useDraft();
  const [show, setShow] = useState(true);
  const [run, setRun] = useState(0);
  useEffect(() => {
    setShow(true);
    const id = window.setTimeout(() => setShow(false), 5600);
    return () => window.clearTimeout(id);
  }, [run]);
  return (
    <div className="absolute inset-0 overflow-y-auto">
      <Blur />
      <AnimatePresence>
        {show ? (
          <motion.div
            key={run}
            initial={{ y: -90, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -90, opacity: 0 }}
            transition={{ type: "spring", stiffness: 320, damping: 28, delay: 0.5 }}
            className="absolute inset-x-3 top-3 z-20 overflow-hidden rounded-2xl text-white shadow-2xl"
            style={{ backgroundColor: DARK }}
          >
            <div className="flex items-start gap-2.5 p-3">
              <img
                src={coachPortrait}
                alt=""
                className="size-9 shrink-0 rounded-full object-cover"
              />
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-black" style={{ color: ORANGE }}>
                  الكوتش حكيم
                </p>
                <p className="mt-0.5 text-[12px] font-medium leading-relaxed text-white/90">
                  {MESSAGE}
                </p>
              </div>
            </div>
            <motion.div
              className="h-1"
              style={{ backgroundColor: ORANGE, originX: 1 }}
              initial={{ scaleX: 1 }}
              animate={{ scaleX: 0 }}
              transition={{ duration: 5, ease: "linear", delay: 0.5 }}
            />
          </motion.div>
        ) : null}
      </AnimatePresence>
      <div className="pointer-events-none relative mx-auto flex min-h-full max-w-[26rem] flex-col justify-center px-4 py-4">
        <div className={cn(glassCard, "pointer-events-auto px-4 py-4")}>
          <ReportBody draft={draft} setDraft={setDraft} />
        </div>
        {!show ? (
          <button
            type="button"
            onClick={() => setRun((v) => v + 1)}
            className="pointer-events-auto mx-auto mt-2 inline-flex items-center gap-1 rounded-full bg-white/80 px-3 py-1.5 text-[11px] font-bold"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            أعد عرض الرسالة
          </button>
        ) : null}
      </div>
    </div>
  );
}

function ReportVariantsPage() {
  const [active, setActive] = useState<(typeof VARIANTS)[number]["id"]>(1);
  const [key, setKey] = useState(0);
  const Variant = {
    1: VariantAbove,
    2: VariantInside,
    3: VariantSheet,
    4: VariantCompact,
    5: VariantToast,
  }[active];
  return (
    <div className="flex min-h-dvh flex-col bg-neutral-900 font-[Tajawal]" dir="rtl">
      <div className="z-30 flex gap-1.5 overflow-x-auto bg-[#18181A] px-2 py-2">
        {VARIANTS.map((variant) => (
          <button
            key={variant.id}
            type="button"
            onClick={() => {
              setActive(variant.id);
              setKey((k) => k + 1);
            }}
            className={cn(
              "shrink-0 rounded-full px-3 py-1.5 text-[12px] font-black",
              active === variant.id ? "text-white" : "bg-white/10 text-white/70",
            )}
            style={active === variant.id ? { backgroundColor: ORANGE } : undefined}
          >
            {variant.id}. {variant.name}
          </button>
        ))}
      </div>
      <div className="relative mx-auto w-full max-w-[430px] flex-1 overflow-hidden">
        <ExerciseBackdrop />
        <Variant key={key} />
      </div>
    </div>
  );
}
