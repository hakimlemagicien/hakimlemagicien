import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeftRight, ChevronDown, Loader2, Search, Trash2, X } from "lucide-react";
import { AdminExercisePicker } from "@/components/admin/AdminExercisePicker";
import { ExerciseListThumb } from "@/components/admin/libraries/ExerciseListThumb";
import { useExerciseThumbs } from "@/components/admin/useExerciseThumbs";
import { equipmentLabelAr } from "@/lib/admin/exercise-library-index";
import { supabase } from "@/integrations/supabase/client";
import type { ExerciseMediaVariant } from "@/lib/platform/exercise-media-variants/types";
import {
  getAdminClientAssignment,
  listAdminClientAssignments,
  listClientExerciseAlternatives,
  quickEditClientProgramExercise,
  quickEditErrorMessage,
  type AdminAssignmentDetail,
  type AdminAssignmentExercise,
  type ClientExerciseAlternative,
} from "@/lib/admin/admin-client-training-api";
import { cn } from "@/lib/utils";

/**
 * Quick per-client program edit: change or remove ONE exercise for THIS client only.
 * Edits the client's current program in place — the template and other clients are untouched,
 * no draft or new version, progress and history kept. Server: admin_client_program_quick_edit.
 */

type Target = { exercise: AdminAssignmentExercise; dayTitle: string };
type Step =
  | { kind: "replace-pick"; target: Target }
  | {
      kind: "confirm";
      target: Target;
      action: "replace" | "remove";
      newExercise?: { id: string; name_ar: string };
    };

const MATCH_LABEL: Record<ClientExerciseAlternative["match"], string> = {
  same_group: "بديل مباشر",
  same_name: "نفس التمرين بأداة أخرى",
  same_pattern_muscle: "نفس الحركة والعضلة",
  same_pattern: "نفس نوع الحركة",
  same_muscle: "نفس العضلة",
  same_area: "نفس المنطقة",
};

function prescription(x: AdminAssignmentExercise): string {
  const reps =
    x.reps_label ||
    (x.reps_min && x.reps_max && x.reps_min !== x.reps_max
      ? `${x.reps_min}-${x.reps_max}`
      : String(x.reps_min ?? x.reps_max ?? "—"));
  return `${x.sets} × ${reps} · راحة ${x.rest_seconds}ث`;
}

export function ClientProgramQuickEdit({
  clientId,
  onChanged,
}: {
  clientId: string;
  onChanged?: () => void;
}) {
  const [detail, setDetail] = useState<AdminAssignmentDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [weekIdx, setWeekIdx] = useState(0);
  const [openDay, setOpenDay] = useState<string | null>(null);
  const [step, setStep] = useState<Step | null>(null);
  const [alts, setAlts] = useState<ClientExerciseAlternative[] | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [scope, setScope] = useState<"this" | "all">("this");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [variant, setVariant] = useState<ExerciseMediaVariant>("STANDARD");

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const list = await listAdminClientAssignments(clientId, 0);
      const current =
        list.rows.find((r) => r.status === "active") ??
        list.rows.find((r) => r.status === "scheduled");
      setDetail(current ? await getAdminClientAssignment(current.id) : null);
      if (current) {
        // Show the same picture the client sees (men never see women's media and vice versa).
        const { data } = await supabase
          .from("client_program_assignments")
          .select("preferred_media_variant")
          .eq("id", current.id)
          .maybeSingle();
        const v = (data as { preferred_media_variant?: string } | null)?.preferred_media_variant;
        setVariant(v === "FEMALE" ? "FEMALE" : "STANDARD");
      }
    } catch (e) {
      console.error(e);
      setLoadError("تعذر تحميل برنامج العميل.");
    } finally {
      setLoading(false);
    }
  }, [clientId]);

  useEffect(() => {
    void load();
  }, [load]);

  const week = detail?.weeks[Math.min(weekIdx, (detail?.weeks.length ?? 1) - 1)];

  const thumbs = useExerciseThumbs(
    [
      ...(week?.days.flatMap((d) => d.exercises.map((x) => x.exercise_id)) ?? []),
      ...(alts?.map((a) => a.id) ?? []),
      step?.kind === "confirm" ? step.newExercise?.id : null,
    ],
    variant,
  );

  const Thumb = ({
    id,
    name,
    size = 48,
  }: {
    id: string | null | undefined;
    name: string;
    size?: number;
  }) => {
    const t = id ? thumbs[id] : undefined;
    return (
      <span
        className="block shrink-0 overflow-hidden rounded-lg bg-neutral-100 [&>*]:!h-full [&>*]:!w-full [&>*]:!flex-none [&>*]:object-cover"
        style={{ width: size, height: size }}
      >
        <ExerciseListThumb
          name={name}
          src={t?.src}
          videoSrc={t?.videoSrc}
          loading={Boolean(id) && !t}
        />
      </span>
    );
  };

  /** How many times the target exercise appears in the whole program. */
  const occurrences = useMemo(() => {
    if (!detail || !step) return 0;
    const x = step.target.exercise;
    return detail.weeks
      .flatMap((w) => w.days.flatMap((d) => d.exercises))
      .filter((e) =>
        x.exercise_id
          ? e.exercise_id === x.exercise_id
          : e.exercise_external_id === x.exercise_external_id,
      ).length;
  }, [detail, step]);

  const openReplace = (target: Target) => {
    setStep({ kind: "replace-pick", target });
    setAlts(null);
    setError(null);
    void listClientExerciseAlternatives(target.exercise.id)
      .then(setAlts)
      .catch(() => setAlts([]));
  };

  const openRemove = (target: Target) => {
    setStep({ kind: "confirm", target, action: "remove" });
    setScope("this");
    setReason("");
    setError(null);
  };

  const choose = (target: Target, ex: { id: string; name_ar: string }) => {
    setStep({ kind: "confirm", target, action: "replace", newExercise: ex });
    setScope("this");
    setReason("");
    setError(null);
  };

  const close = () => {
    if (busy) return;
    setStep(null);
    setPickerOpen(false);
  };

  const confirm = async () => {
    if (!step || step.kind !== "confirm") return;
    setBusy(true);
    setError(null);
    try {
      const res = await quickEditClientProgramExercise({
        clientExerciseId: step.target.exercise.id,
        action: step.action,
        newExerciseId: step.newExercise?.id,
        scope,
        reason,
      });
      const where = res.rows > 1 ? ` في ${res.rows} أيام` : "";
      setNotice(
        step.action === "replace"
          ? `تم تغيير «${step.target.exercise.exercise_name_ar}» إلى «${step.newExercise?.name_ar}»${where} لهذا العميل فقط.`
          : `تم حذف «${step.target.exercise.exercise_name_ar}»${where} من برنامج هذا العميل فقط.`,
      );
      setStep(null);
      await load();
      onChanged?.();
    } catch (e) {
      setError(quickEditErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-2xl border border-neutral-200 bg-white p-3 text-right" dir="rtl">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-[15px] font-black text-neutral-900">تعديل سريع لبرنامج هذا العميل</h3>
          <p className="mt-0.5 text-[12px] leading-relaxed text-neutral-500">
            غيّر أو احذف تمريناً لهذا العميل فقط. القالب والعملاء الآخرون لا يتأثرون، وتقدّم العميل
            وسجله يبقيان كما هما.
          </p>
        </div>
      </div>

      {notice ? (
        <p className="cc-notice mt-3" role="status">
          {notice}
        </p>
      ) : null}

      {loading ? (
        <div className="mt-3 space-y-2">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-12 animate-pulse rounded-xl bg-neutral-100" />
          ))}
        </div>
      ) : loadError ? (
        <p className="mt-3 text-[13px] font-bold text-red-700">{loadError}</p>
      ) : !detail ? (
        <p className="mt-3 text-[13px] text-neutral-500">لا يوجد برنامج حالي لهذا العميل.</p>
      ) : (
        <>
          <p className="mt-3 text-[12px] font-bold text-neutral-700">
            {detail.name_ar || "البرنامج الحالي"}
            {detail.status === "scheduled" ? (
              <span className="text-neutral-400"> · مجدول</span>
            ) : null}
          </p>

          {detail.weeks.length > 1 ? (
            <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1">
              {detail.weeks.map((w, i) => (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => {
                    setWeekIdx(i);
                    setOpenDay(null);
                  }}
                  className={cn(
                    "shrink-0 rounded-full border px-3 py-1.5 text-[12px] font-bold",
                    i === weekIdx
                      ? "border-neutral-900 bg-neutral-900 text-white"
                      : "border-neutral-200 text-neutral-600",
                  )}
                >
                  {w.title_ar || `الأسبوع ${w.week_number}`}
                </button>
              ))}
            </div>
          ) : null}

          <ul className="mt-2 divide-y divide-neutral-100 rounded-xl border border-neutral-200">
            {week?.days
              .filter((d) => d.exercises.length > 0)
              .map((d) => {
                const isOpen = openDay === d.id;
                return (
                  <li key={d.id}>
                    <button
                      type="button"
                      onClick={() => setOpenDay(isOpen ? null : d.id)}
                      className="flex min-h-12 w-full items-center justify-between gap-2 px-3 py-2 text-right"
                      aria-expanded={isOpen}
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-[13px] font-extrabold text-neutral-900">
                          يوم {d.day_number} · {d.title_ar}
                        </span>
                        <span className="text-[11px] text-neutral-500">
                          {d.exercises.length} تمارين
                        </span>
                      </span>
                      <ChevronDown
                        className={cn(
                          "h-4 w-4 shrink-0 text-neutral-400 transition",
                          isOpen && "rotate-180",
                        )}
                      />
                    </button>
                    {isOpen ? (
                      <ul className="space-y-1.5 px-3 pb-3">
                        {d.exercises.map((x) => (
                          <li
                            key={x.id}
                            className="flex items-center gap-2 rounded-xl bg-neutral-50 p-2"
                          >
                            <Thumb id={x.exercise_id} name={x.exercise_name_ar} />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-[13px] font-bold text-neutral-900">
                                {x.exercise_name_ar}
                              </p>
                              <p className="text-[11px] text-neutral-500" dir="rtl">
                                {prescription(x)}
                              </p>
                            </div>
                            <button
                              type="button"
                              className="cc-btn cc-btn--compact"
                              onClick={() => openReplace({ exercise: x, dayTitle: d.title_ar })}
                            >
                              <ArrowLeftRight className="h-4 w-4" />
                              تغيير
                            </button>
                            <button
                              type="button"
                              aria-label={`حذف ${x.exercise_name_ar}`}
                              className="cc-btn cc-btn--compact cc-btn--ghost"
                              onClick={() => openRemove({ exercise: x, dayTitle: d.title_ar })}
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </li>
                );
              })}
          </ul>
        </>
      )}

      {step && !pickerOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) close();
          }}
        >
          <div
            className="max-h-[88dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-4 text-right sm:rounded-3xl"
            dir="rtl"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[16px] font-black text-neutral-900">
                  {step.kind === "replace-pick"
                    ? "تغيير التمرين"
                    : step.action === "replace"
                      ? "تأكيد التغيير"
                      : "تأكيد الحذف"}
                </p>
                <p className="mt-0.5 truncate text-[12px] text-neutral-500">
                  {step.target.exercise.exercise_name_ar} · {step.target.dayTitle}
                </p>
              </div>
              <button
                type="button"
                aria-label="إغلاق"
                onClick={close}
                className="cc-btn cc-btn--compact cc-btn--ghost"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {step.kind === "replace-pick" ? (
              <>
                <p className="mt-3 text-[12px] font-bold text-neutral-700">بدائل مقترحة</p>
                {alts === null ? (
                  <div className="mt-2 space-y-2">
                    {[0, 1, 2].map((i) => (
                      <div key={i} className="h-12 animate-pulse rounded-xl bg-neutral-100" />
                    ))}
                  </div>
                ) : alts.length === 0 ? (
                  <p className="mt-2 text-[12px] text-neutral-500">
                    لا توجد بدائل مقترحة. ابحث في المكتبة.
                  </p>
                ) : (
                  <ul className="mt-2 space-y-1.5">
                    {alts.map((a) => (
                      <li key={a.id}>
                        <button
                          type="button"
                          onClick={() => choose(step.target, a)}
                          className="flex min-h-12 w-full items-center justify-between gap-2.5 rounded-xl border border-neutral-200 p-2 text-right hover:border-neutral-400"
                        >
                          <Thumb id={a.id} name={a.name_ar} size={56} />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[13px] font-bold text-neutral-900">
                              {a.name_ar}
                            </span>
                            <span className="text-[11px] text-neutral-500">
                              {MATCH_LABEL[a.match]}
                              {a.equipment ? ` · ${equipmentLabelAr(a.equipment)}` : ""}
                              {a.has_video ? "" : " · بدون فيديو"}
                            </span>
                          </span>
                          <ArrowLeftRight className="h-4 w-4 shrink-0 text-neutral-400" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <button
                  type="button"
                  onClick={() => setPickerOpen(true)}
                  className="cc-btn mt-3 w-full justify-center"
                >
                  <Search className="h-4 w-4" />
                  بحث في كل المكتبة
                </button>
              </>
            ) : (
              <>
                {step.action === "remove" ? (
                  <div className="mt-3 flex items-center gap-3 rounded-xl bg-neutral-50 p-3">
                    <Thumb
                      id={step.target.exercise.exercise_id}
                      name={step.target.exercise.exercise_name_ar}
                      size={56}
                    />
                    <span className="text-[13px] font-bold text-neutral-900">
                      {step.target.exercise.exercise_name_ar}
                    </span>
                  </div>
                ) : null}
                {step.action === "replace" ? (
                  <div className="mt-3 rounded-xl bg-neutral-50 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 flex-1 flex-col items-center gap-1 text-center">
                        <Thumb
                          id={step.target.exercise.exercise_id}
                          name={step.target.exercise.exercise_name_ar}
                          size={72}
                        />
                        <span className="line-clamp-2 text-[12px] text-neutral-500 line-through">
                          {step.target.exercise.exercise_name_ar}
                        </span>
                      </div>
                      <ArrowLeftRight className="h-5 w-5 shrink-0 text-neutral-400" />
                      <div className="flex min-w-0 flex-1 flex-col items-center gap-1 text-center">
                        <Thumb
                          id={step.newExercise?.id}
                          name={step.newExercise?.name_ar ?? ""}
                          size={72}
                        />
                        <span className="line-clamp-2 text-[12px] font-bold text-neutral-900">
                          {step.newExercise?.name_ar}
                        </span>
                      </div>
                    </div>
                    <p className="mt-2 text-center text-[11px] text-neutral-500">
                      المجموعات والتكرارات والراحة تبقى كما هي.
                    </p>
                  </div>
                ) : null}

                <fieldset className="mt-3 space-y-1.5">
                  <legend className="mb-1 text-[12px] font-bold text-neutral-700">أين يطبق؟</legend>
                  <label className="flex items-center gap-2 rounded-xl border border-neutral-200 px-3 py-2.5 text-[13px]">
                    <input
                      className="!h-4 !w-4 shrink-0"
                      type="radio"
                      checked={scope === "this"}
                      onChange={() => setScope("this")}
                    />
                    في هذا اليوم فقط
                  </label>
                  {occurrences > 1 ? (
                    <label className="flex items-center gap-2 rounded-xl border border-neutral-200 px-3 py-2.5 text-[13px]">
                      <input
                        className="!h-4 !w-4 shrink-0"
                        type="radio"
                        checked={scope === "all"}
                        onChange={() => setScope("all")}
                      />
                      في كل البرنامج ({occurrences} مرات)
                    </label>
                  ) : null}
                </fieldset>

                <label className="mt-3 block">
                  <span className="text-[12px] font-bold text-neutral-700">
                    السبب (اختياري — يُحفظ في السجل)
                  </span>
                  <input
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="مثال: ألم في الركبة"
                    className="mt-1 min-h-10 w-full rounded-xl border border-neutral-200 px-3 text-[13px]"
                  />
                </label>

                <p className="mt-3 text-[11px] text-neutral-500">
                  يُطبق فوراً على برنامج هذا العميل فقط. القالب الأصلي لا يتغير.
                </p>

                {error ? (
                  <p role="alert" className="mt-2 text-[12px] font-bold text-red-700">
                    {error}
                  </p>
                ) : null}

                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void confirm()}
                    className={cn(
                      "cc-btn flex-1 justify-center",
                      step.action === "remove" ? "cc-btn--danger" : "cc-btn--primary",
                    )}
                  >
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                    {step.action === "remove" ? "حذف التمرين" : "تأكيد التغيير"}
                  </button>
                  {step.action === "replace" ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => openReplace(step.target)}
                      className="cc-btn"
                    >
                      رجوع
                    </button>
                  ) : null}
                </div>
              </>
            )}
          </div>
        </div>
      ) : null}

      <AdminExercisePicker
        open={pickerOpen}
        title="اختيار التمرين البديل"
        onClose={() => setPickerOpen(false)}
        onPick={(ex) => {
          setPickerOpen(false);
          if (step) choose(step.target, { id: ex.id, name_ar: ex.name_ar });
        }}
      />
    </section>
  );
}
