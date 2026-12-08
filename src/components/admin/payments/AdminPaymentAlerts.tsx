import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BellRing, X } from "lucide-react";
import { useCanAdmin } from "@/components/admin/StaffPermissionsContext";
import { fetchAdminPaymentPulse } from "@/lib/payments/manual-payments-api";

/** Two short rising tones. Browsers allow audio once the admin has interacted with the page. */
function playChime() {
  try {
    const AudioCtx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    [880, 1320].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      const t = ctx.currentTime + i * 0.18;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.17);
    });
    window.setTimeout(() => void ctx.close(), 800);
  } catch {
    /* audio blocked — the visual alert still shows */
  }
}

/**
 * Sound + visual alert when a client sends a payment request for review.
 * Polls a tiny RPC; the first poll only sets the baseline (no alert on page load).
 */
export function AdminPaymentAlerts() {
  const canRead = useCanAdmin("payments.read");
  const pulse = useQuery({
    queryKey: ["admin", "payment-pulse"],
    queryFn: fetchAdminPaymentPulse,
    enabled: canRead,
    refetchInterval: 20_000,
    refetchIntervalInBackground: true,
  });
  const baseline = useRef<string | null | undefined>(undefined);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (!pulse.data) return;
    const latest = pulse.data.latestSubmittedAt;
    if (baseline.current === undefined) {
      baseline.current = latest;
      return;
    }
    if (latest && latest !== baseline.current && (!baseline.current || latest > baseline.current)) {
      baseline.current = latest;
      setToast(pulse.data.latestReference ?? "");
      playChime();
    }
  }, [pulse.data]);

  // Pending-review count in the tab title so it is visible from other tabs.
  useEffect(() => {
    const count = pulse.data?.reviewCount ?? 0;
    const base = document.title.replace(/^\(\d+\)\s*/, "");
    document.title = count > 0 ? `(${count}) ${base}` : base;
  }, [pulse.data?.reviewCount]);

  if (toast === null) return null;
  return (
    <div
      role="alert"
      dir="rtl"
      className="fixed inset-x-3 top-3 z-[60] mx-auto flex max-w-md items-center gap-3 rounded-2xl border border-orange-200 bg-white p-3 shadow-[0_18px_40px_-18px_rgba(249,115,22,0.6)]"
    >
      <span className="grid h-10 w-10 shrink-0 animate-pulse place-items-center rounded-full bg-orange-100 text-orange-600">
        <BellRing className="h-5 w-5" />
      </span>
      <a
        href="/admin/payments?section=requests"
        className="min-w-0 flex-1 text-right"
        onClick={() => setToast(null)}
      >
        <p className="text-[14px] font-black text-neutral-900">طلب دفع جديد بانتظار المراجعة</p>
        <p className="font-mono text-[12px] text-neutral-500" dir="ltr">
          {toast}
        </p>
      </a>
      <button
        type="button"
        aria-label="إغلاق"
        onClick={() => setToast(null)}
        className="cc-btn cc-btn--compact cc-btn--ghost"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
