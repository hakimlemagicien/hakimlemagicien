import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  applyTrainingAssignmentDecision,
  resolveDecisionForClient,
} from "@/lib/platform/training-auto-assign";

type Props = {
  clientId: string;
  hasActiveProgram: boolean;
  coachManaged: boolean;
  /** Template of the current active program, to skip a pointless replace. */
  activeTemplateId?: string | null;
  onDone?: () => Promise<void> | void;
};

type Resolved = Awaited<ReturnType<typeof resolveDecisionForClient>>;

async function templateNameAr(templateId: string): Promise<string | null> {
  const { data } = await (
    supabase as unknown as {
      from: (t: string) => {
        select: (c: string) => {
          eq: (k: string, v: string) => {
            maybeSingle: () => Promise<{ data: { name_ar?: string | null } | null }>;
          };
        };
      };
    }
  )
    .from("program_templates")
    .select("name_ar")
    .eq("id", templateId)
    .maybeSingle();
  return data?.name_ar ?? null;
}

/**
 * Shown after the coach changes goal / place / days / injuries. Never runs on its own:
 * the coach presses it. Uses the same auto-assign path as «مركز تحكم التعيين»
 * (goal matrix, gender media rule, replacement starts on the next safe day).
 * When the library has no exact match, the proposed program is shown first and
 * applied only on a second press.
 */
export function ClientProgramRefreshCard({
  clientId,
  hasActiveProgram,
  coachManaged,
  activeTemplateId,
  onDone,
}: Props) {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<{ resolved: Resolved; name: string } | null>(null);
  const [done, setDone] = useState(false);
  const clientKind = hasActiveProgram ? "EXISTING" : "NEW";

  const apply = async (resolved: Resolved) => {
    const { decision, resolver, context, contextFingerprint } = resolved;
    const result = await applyTrainingAssignmentDecision({
      clientId,
      clientKind,
      decision: { ...decision, should_replace: hasActiveProgram },
      resolver,
      context,
      contextFingerprint,
    });
    setPending(null);
    setDone(true);
    setMessage(
      result.assigned
        ? hasActiveProgram
          ? "تم تحديث البرنامج. يبدأ البرنامج الجديد من اليوم التالي."
          : "تم تعيين برنامج مناسب للبيانات الجديدة."
        : "البرنامج الحالي مناسب — لا تغيير مطلوب.",
    );
    await queryClient.invalidateQueries({ queryKey: ["client-training-assignment-review", clientId] });
    await onDone?.();
  };

  const run = async () => {
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      const resolved = await resolveDecisionForClient({ clientId, clientKind, activeAssignment: null });
      const { decision, resolver, context, contextFingerprint } = resolved;
      if (
        decision.decision_state === "NO_CHANGE_REQUIRED" ||
        (activeTemplateId && decision.recommended_template_id === activeTemplateId)
      ) {
        setDone(true);
        setMessage("البرنامج الحالي مناسب للبيانات الجديدة — لا تغيير مطلوب.");
        return;
      }
      if (!decision.should_assign || !decision.recommended_template_id) {
        await applyTrainingAssignmentDecision({ clientId, clientKind, decision, resolver, context, contextFingerprint });
        setError("لا يوجد برنامج منشور مناسب لهذه البيانات بعد. البرنامج الحالي باقٍ كما هو.");
        return;
      }
      if (decision.reason_code === "EXACT_SAFE_MATCH") {
        await apply(resolved);
        return;
      }
      const name =
        (await templateNameAr(decision.recommended_template_id)) ??
        decision.recommended_template_slug ??
        "برنامج مقترح";
      setPending({ resolved, name });
    } catch (err) {
      console.error(err);
      setError("تعذر تحديث البرنامج. حاول مرة أخرى أو استعمل تبويب التدريب.");
    } finally {
      setBusy(false);
    }
  };

  const confirmPending = async () => {
    if (!pending) return;
    setBusy(true);
    setError(null);
    try {
      await apply(pending.resolved);
    } catch (err) {
      console.error(err);
      setError("تعذر تحديث البرنامج. حاول مرة أخرى أو استعمل تبويب التدريب.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="cc-ci-refresh" role="status">
      <div className="cc-ci-refresh__text">
        <b>{done ? "تم" : "البيانات تغيّرت"}</b>
        {!done ? (
          <span>
            {coachManaged
              ? "البرنامج الحالي تحت إدارة المدرب يدوياً — حدّثه من تبويب التدريب."
              : "حدّث البرنامج ليتوافق مع البيانات الجديدة. لن يتغيّر شيء قبل أن تضغط."}
          </span>
        ) : null}
      </div>

      {pending ? (
        <div className="cc-ci-refresh__warn">
          <b>لا يوجد برنامج مطابق تماماً لهذه البيانات.</b>
          <span>
            أقرب برنامج منشور: <bdi>{pending.name}</bdi>. قد يختلف في الهدف أو عدد الأيام.
          </span>
          <div className="cc-ci-actions">
            <button type="button" className="cc-btn cc-btn--primary" disabled={busy} onClick={() => void confirmPending()}>
              {busy ? "جاري التعيين…" : "عيّن هذا البرنامج"}
            </button>
            <button type="button" className="cc-btn" disabled={busy} onClick={() => setPending(null)}>
              إبقاء الحالي
            </button>
          </div>
        </div>
      ) : !coachManaged && !done ? (
        <button type="button" className="cc-btn cc-btn--primary" disabled={busy} onClick={() => void run()}>
          <RefreshCw aria-hidden size={16} />
          {busy ? "جاري التحقق…" : "تحديث البرنامج"}
        </button>
      ) : null}
      {message ? <p className="cc-ci-refresh__ok">{message}</p> : null}
      {error ? (
        <p className="cc-ci-refresh__err" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
