import { cn } from "@/lib/utils";

/**
 * «MAAKFIT [PRO]» wordmark (owner request 2026-12-10). Both parts use the same Latin display
 * stack (the Arabic UI font has tall ascenders/descenders that push Latin caps off-centre), and
 * the PRO badge is exactly the cap height of MAAKFIT plus even padding, so the two sit on one
 * optical line.
 */
const LATIN_DISPLAY =
  '"SF Pro Display", -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

const SIZES = {
  lg: { word: 34, badge: 16, height: 27, radius: 7, padX: 8, gap: 9 },
  md: { word: 22, badge: 11, height: 18, radius: 5, padX: 6, gap: 6 },
} as const;

export function MaakfitProMark({
  label = "PRO",
  size = "lg",
  className,
}: {
  label?: string;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  const s = SIZES[size];
  return (
    <span
      dir="ltr"
      className={cn("inline-flex items-center", className)}
      style={{ gap: s.gap, fontFamily: LATIN_DISPLAY }}
      aria-label={`MAAKFIT ${label}`}
    >
      <span
        className="font-black text-[#141414]"
        style={{ fontSize: s.word, lineHeight: 1, letterSpacing: "0.02em" }}
      >
        MAAKFIT
      </span>
      <span
        className="inline-flex items-center justify-center font-extrabold text-white"
        style={{
          height: s.height,
          padding: `0 ${s.padX}px`,
          borderRadius: s.radius,
          fontSize: s.badge,
          lineHeight: 1,
          letterSpacing: "0.06em",
          background: "linear-gradient(180deg, #F08A3A 0%, #E2691C 100%)",
          boxShadow: "0 6px 14px -6px rgba(226,105,28,0.65), inset 0 1px 0 rgba(255,255,255,0.25)",
        }}
      >
        {label}
      </span>
    </span>
  );
}
