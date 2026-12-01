import { motion } from "framer-motion";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";

/** iPhone-style bottom sheet used by the exercise library (filters, exercise page, add wizard). */
export function LibrarySheet({
  label,
  title,
  subtitle,
  onClose,
  children,
  footer,
  z = 81,
  height = "92dvh",
}: {
  label: string;
  title: ReactNode;
  subtitle?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  z?: number;
  height?: string;
}) {
  // Rendered on <body> so a sheet opened from inside another (animated, transformed) sheet still covers the
  // whole screen instead of being trapped inside its parent.
  const sheet = (
    <>
      <motion.div
        className="fixed inset-0 bg-black/40"
        style={{ zIndex: z - 1 }}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
      />
      <motion.div
        dir="rtl"
        role="dialog"
        aria-modal="true"
        aria-label={label}
        className="cc-xl-sheet"
        style={{ zIndex: z, height }}
        initial={{ y: "100%" }}
        animate={{ y: 0 }}
        exit={{ y: "100%" }}
        transition={{ type: "spring", stiffness: 300, damping: 32 }}
      >
        <header className="cc-xl-sheet__head">
          <span className="cc-xl-sheet__grab" aria-hidden />
          <div className="cc-xl-sheet__titles">
            <h2>{title}</h2>
            {subtitle ? <p>{subtitle}</p> : null}
          </div>
          <button type="button" className="cc-xl-sheet__close" aria-label="إغلاق" onClick={onClose}>
            <X aria-hidden />
          </button>
        </header>
        <div className="cc-xl-sheet__scroll">{children}</div>
        {footer ? <footer className="cc-xl-sheet__foot">{footer}</footer> : null}
      </motion.div>
    </>
  );
  return typeof document === "undefined" ? sheet : createPortal(<div className="cc-shell cc-xl-portal">{sheet}</div>, document.body);
}

/** Tappable chip (single or multi select). */
export function Chip({
  on,
  onClick,
  children,
  count,
  disabled,
}: {
  on: boolean;
  onClick: () => void;
  children: ReactNode;
  count?: number;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className={`cc-xl-chip${on ? " is-on" : ""}`}
      aria-pressed={on}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
      {count != null ? <small>{count}</small> : null}
    </button>
  );
}
