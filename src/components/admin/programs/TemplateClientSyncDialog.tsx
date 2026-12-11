import { useEffect, useId, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { presentClientTrainingGoal } from "@/lib/admin/admin-client-goal";
import {
  blockedReasonAr,
  canSelect,
  customOverwrites,
  defaultSelection,
  GENDER_AR,
  isInactiveClient,
  progressAr,
  splitSelection,
  type SyncCandidates,
} from "@/lib/admin/template-client-sync";
import { fetchSyncCandidates, syncTemplateToClients } from "@/lib/admin/template-client-sync-api";

type Step = "ask" | "list" | "confirm" | "done";

/**
 * After a template session is saved (owner request 2026-12-11):
 * «للجدد فقط» → nothing else changes; «الجميع» → pick which current clients get the update.
 * Rendered on <body> because the editor lives inside bottom sheets.
 */
export function TemplateClientSyncDialog({
  templateId,
  day,
  sessionTitle,
  onClose,
}: {
  templateId: string;
  day: number;
  sessionTitle: string | null;
  onClose: () => void;
}) {
  const titleId = useId();
  const [step, setStep] = useState<Step>("ask");
  const [data, setData] = useState<SyncCandidates | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [overwriteOk, setOverwriteOk] = useState(false);
  const [result, setResult] = useState<{ updated: string[]; kept: string[] } | null>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !submitting) onClose();
    };
    window.addEventListener("keydown", onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose, submitting]);

  const clients = data?.clients ?? [];
  const overwrites = useMemo(() => customOverwrites(clients, selected), [clients, selected]);
  const label = sessionTitle?.trim() || `الحصة ${day}`;

  const openList = async () => {
    setLoading(true);
    setError(null);
    try {
      const next = await fetchSyncCandidates(templateId, day);
      setData(next);
      setSelected(defaultSelection(next.clients));
      setStep("list");
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر تحميل العملاء.");
    } finally {
      setLoading(false);
    }
  };

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setOverwriteOk(false);
  };

  const apply = async () => {
    const { update, keep } = splitSelection(clients, selected);
    if (!update.length) return;
    setSubmitting(true);
    setError(null);
    try {
      await syncTemplateToClients({
        templateId,
        day,
        assignmentIds: update.map((c) => c.assignment_id),
        keptAssignmentIds: keep.map((c) => c.assignment_id),
        confirmOverwriteCustom: overwrites.length > 0 && overwriteOk,
      });
      setResult({ updated: update.map((c) => c.client_name), kept: keep.map((c) => c.client_name) });
      setStep("done");
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر تحديث العملاء.");
    } finally {
      setSubmitting(false);
    }
  };

  const chosen = splitSelection(clients, selected).update.length;

  const dialog = (
    <div className="cc-dialog-scrim" role="presentation" onClick={() => !submitting && onClose()}>
      <div
        className="cc-dialog cc-sync-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        dir="rtl"
        onClick={(event) => event.stopPropagation()}
      >
        {step === "ask" ? (
          <>
            <h2 id={titleId} className="cc-dialog__title">
              حُفظ تعديل «{label}»
            </h2>
            <p className="cc-dialog__body">
              هل هذا التعديل لجميع العملاء الذين يستعملون هذا القالب، أم للعملاء الجدد فقط؟
            </p>
            {error ? <p className="cc-sync-error" role="alert">{error}</p> : null}
            <div className="cc-sync-actions">
              <button type="button" className="cc-btn" onClick={onClose} disabled={loading}>
                للجدد فقط
              </button>
              <button type="button" className="cc-btn cc-btn--primary" onClick={() => void openList()} disabled={loading}>
                {loading ? "جارٍ التحميل…" : "الجميع"}
              </button>
            </div>
            <p className="cc-sync-hint">«للجدد فقط»: العملاء الحاليون يبقون على برنامجهم كما هو.</p>
          </>
        ) : null}

        {step === "list" && data ? (
          <>
            <h2 id={titleId} className="cc-dialog__title">
              من يحصل على تعديل «{label}»؟
            </h2>
            {clients.length === 0 ? (
              <p className="cc-dialog__body">لا يوجد عملاء حاليون على هذا القالب. التعديل سيصل للعملاء الجدد فقط.</p>
            ) : (
              <>
                <p className="cc-dialog__body">
                  تتغيّر هذه الحصة فقط. تقدّم العميل وسجلّه وباقي حصصه لا تتغيّر. غير المحدَّد يبقى على برنامجه.
                </p>
                <ul className="cc-sync-list">
                  {clients.map((c) => {
                    const blocked = blockedReasonAr(c.blocked_reason);
                    const checked = selected.has(c.assignment_id);
                    return (
                      <li key={c.assignment_id} className="cc-sync-row" data-custom={c.custom_this_session || undefined} data-blocked={!canSelect(c) || undefined}>
                        <label>
                          <input
                            type="checkbox"
                            checked={checked && canSelect(c)}
                            disabled={!canSelect(c) || submitting}
                            onChange={() => toggle(c.assignment_id)}
                            aria-label={`تحديث برنامج ${c.client_name}`}
                          />
                          <span className="cc-sync-row__main">
                            <strong>{c.client_name}</strong>
                            <small>
                              {c.gender ? GENDER_AR[c.gender] ?? c.gender : "الجنس غير معروف"} ·{" "}
                              {presentClientTrainingGoal(c.goal).displayAr}
                            </small>
                            <small>
                              {c.assigned_at ? `منذ ${new Date(c.assigned_at).toLocaleDateString("ar-MA")}` : ""}
                              {c.assigned_at ? " · " : ""}
                              {progressAr(c)}
                            </small>
                            <span className="cc-sync-tags">
                              {c.custom_this_session ? <em data-tone="warn">عدّلتَ هذه الحصة له يدوياً</em> : null}
                              {!c.custom_this_session && c.custom_other_sessions ? (
                                <em>له تعديل خاص في حصص أخرى (يبقى)</em>
                              ) : null}
                              {c.safety_alternative ? <em data-tone="warn">بديل آمن لإصابة</em> : null}
                              {isInactiveClient(c) ? <em>اشتراك غير نشط أو حساب موقوف</em> : null}
                              {c.assignment_status === "scheduled" ? <em>برنامج مجدول</em> : null}
                              {blocked ? <em data-tone="bad">{blocked}</em> : null}
                            </span>
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
            {error ? <p className="cc-sync-error" role="alert">{error}</p> : null}
            <div className="cc-sync-actions">
              <button type="button" className="cc-btn" onClick={onClose} disabled={submitting}>
                إلغاء (للجدد فقط)
              </button>
              <button
                type="button"
                className="cc-btn cc-btn--primary"
                disabled={!chosen || submitting}
                onClick={() => (overwrites.length ? setStep("confirm") : void apply())}
              >
                {submitting ? "جارٍ التحديث…" : `تحديث المحددين (${chosen})`}
              </button>
            </div>
          </>
        ) : null}

        {step === "confirm" ? (
          <>
            <h2 id={titleId} className="cc-dialog__title">
              استبدال تعديلك الخاص؟
            </h2>
            <p className="cc-dialog__body">
              عدّلتَ «{label}» يدوياً لهؤلاء العملاء. إذا تابعت سيُستبدل تعديلك الخاص بنسخة القالب:
            </p>
            <ul className="cc-sync-names">
              {overwrites.map((c) => (
                <li key={c.assignment_id}>{c.client_name}</li>
              ))}
            </ul>
            <label className="cc-sync-confirm">
              <input type="checkbox" checked={overwriteOk} onChange={(e) => setOverwriteOk(e.target.checked)} />
              <span>نعم، استبدل تعديلي الخاص لهؤلاء</span>
            </label>
            {error ? <p className="cc-sync-error" role="alert">{error}</p> : null}
            <div className="cc-sync-actions">
              <button type="button" className="cc-btn" onClick={() => setStep("list")} disabled={submitting}>
                رجوع
              </button>
              <button
                type="button"
                className="cc-btn cc-btn--primary"
                disabled={!overwriteOk || submitting}
                onClick={() => void apply()}
              >
                {submitting ? "جارٍ التحديث…" : `تحديث (${chosen})`}
              </button>
            </div>
          </>
        ) : null}

        {step === "done" && result ? (
          <>
            <h2 id={titleId} className="cc-dialog__title">
              تم التحديث
            </h2>
            <p className="cc-dialog__body">
              حصل {result.updated.length} على التعديل: {result.updated.join("، ")}.
            </p>
            {result.kept.length ? (
              <p className="cc-dialog__body">بقي على برنامجه: {result.kept.join("، ")}.</p>
            ) : null}
            <div className="cc-sync-actions">
              <button type="button" className="cc-btn cc-btn--primary" onClick={onClose}>
                تم
              </button>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );

  return typeof document === "undefined" ? null : createPortal(dialog, document.body);
}
