import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { ProPaywall } from "@/components/platform/upgrade/ProPaywall";
import { useUpgradeFlow } from "./UpgradeContext";

/**
 * Paywall bottom sheet (2026-12-10): one membership (PRO), three durations. Every upgrade
 * entry point of the app opens this sheet through UpgradeContext.
 */
export function MembershipUpgradeSheet() {
  const { open, reason, surface, closeUpgrade } = useUpgradeFlow();

  if (typeof document === "undefined") return null;

  return createPortal(
    <AnimatePresence>
      {open ? (
        <motion.div
          key="membership-upgrade"
          className="workout-v2 fixed inset-0 z-[120] flex items-end justify-center"
          role="presentation"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
        >
          <button
            type="button"
            aria-label="إغلاق نافذة الاشتراك"
            className="absolute inset-0 bg-black/50"
            onClick={closeUpgrade}
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            dir="rtl"
            aria-label="اشتراك MAAKFIT PRO"
            className="relative w-full max-w-[var(--platform-frame-w,430px)] overflow-hidden rounded-t-[28px] shadow-[0_-20px_60px_-20px_rgba(0,0,0,0.45)]"
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", stiffness: 380, damping: 36 }}
          >
            <ProPaywall surface={surface} reason={reason} onClose={closeUpgrade} />
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}
