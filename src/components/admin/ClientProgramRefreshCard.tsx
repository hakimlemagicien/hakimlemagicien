import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import {
  applyTrainingAssignmentDecision,
  resolveDecisionForClient,
} from "@/lib/platform/training-auto-assign";

type Props = {
  clientId: string;
  hasActiveProgram: boolean;
  coachManaged: boolean;
  onDone?: () => Promise<void> | void;
};

/**
 * Shown after the coach changes goal / place / days / injuries. Never runs on its own:
 * the coach presses it. Uses the same auto-assign path as «مركز تحكم التعيين»
 * (goal matrix, gender media rule, replacement starts on the next safe day).
 */
export function ClientProgramRefreshCard({ clientId, hasActiveProgram, coachManaged, onDone }: Props) {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setBusy(true);
    setMessage(null);
    setError(null);
    const clientKind = hasActiveProgram ? "EXISTING" : "NEW";
    try {
      const { decision, resolver, context, contextFingerprint } = await resolveDecisionForClient({
        clientId,
        clientKind,
        activeAssignment: null,
      });
      if (!decision.should_assign || !decision.recommended_template_id) {
        await applyTrainingAssignmentDecision({
          clientId,
          clientKind,
          decision,
          resolver,
          context,
          contextFingerprint,
        });
        setError(decision.reason_summary || "لا يوجد برنامج منشور مناسب لهذه البيانات بعد.");
        return;
      }
      const result = await applyTrainingAssignmentDecision({
        clientId,
        clientKind,
        decision: { ...decision, should_replace: hasActiveProgram },
        resolver,
        context,
        contextFingerprint,
      });
      setMessage(
        result.assigned
          ? hasActiveProgram
            ? "تم تحديث البرنامج. يبدأ البرنامج الجديد من اليوم التالي."
            : "تم تعيين برنامج مناسب للبيانات الجديدة."
          : decision.reason_summary || "البرنامج الحالي مناسب — لا تغيير مطلوب.",
      );
      await queryClient.invalidateQueries({ queryKey: ["client-training-assignment-review", clientId] });
      await onDone?.();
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
        <b>البيانات تغيّرت</b>
        <span>
          {coachManaged
            ? "البرنامج الحالي تحت إدارة المدرب يدوياً — حدّثه من تبويب التدريب."
            : "حدّث البرنامج ليتوافق مع البيانات الجديدة. لن يتغيّر شيء قبل أن تضغط."}
        </span>
      </div>
      {!coachManaged ? (
        <button type="button" className="cc-btn cc-btn--primary" disabled={busy} onClick={() => void run()}>
          <RefreshCw aria-hidden size={16} />
          {busy ? "جاري التحديث…" : "تحديث البرنامج"}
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
