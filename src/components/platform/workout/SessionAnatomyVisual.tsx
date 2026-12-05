import { cn } from "@/lib/utils";
import type { SessionAnatomyArtKey } from "@/lib/platform/session-muscle-presentation";

import characterNeutral from "@/assets/session-anatomy/character-neutral.webp";

/**
 * Men: only the coach's own character images (2026-12-06). The old built-in illustrations were removed; rest
 * days and sessions without an uploaded image show the same character with no target muscles.
 * Women keep the earlier female illustrations until a female character is uploaded.
 */
const FEMALE_ART = import.meta.glob<string>("../../../assets/session-anatomy/female/*.webp", {
  eager: true,
  import: "default",
});

/** Coach-uploaded image (art value `img:session-art/…`) — public file in the program-covers bucket. */
export function sessionArtImageUrl(path: string) {
  const base = String(import.meta.env.VITE_SUPABASE_URL ?? "").replace(/\/+$/, "");
  return `${base}/storage/v1/object/public/program-covers/${path.split("/").map(encodeURIComponent).join("/")}`;
}

/** artKey: a built-in illustration key, or `img:<path>` for an image the coach uploaded (2026-12-06). */
export function sessionArtSrc(artKey: SessionAnatomyArtKey | string, gender: "male" | "female" | null | undefined) {
  if (artKey.startsWith("img:")) return sessionArtImageUrl(artKey.slice(4));
  if (gender === "female") {
    return FEMALE_ART[`../../../assets/session-anatomy/female/${artKey}.webp`] ?? characterNeutral;
  }
  return characterNeutral;
}

export function SessionAnatomyVisual({
  artKey,
  gender,
  isRestDay,
  className,
}: {
  artKey: SessionAnatomyArtKey | string;
  /** Client gender — female clients see the female figure. */
  gender?: "male" | "female" | null;
  isRestDay?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("relative h-full w-full overflow-hidden", className)}>
      <img
        src={sessionArtSrc(isRestDay ? "rest" : artKey, gender)}
        alt={isRestDay ? "يوم راحة" : "العضلات المستهدفة في الحصة"}
        width={640}
        height={565}
        decoding="async"
        className={cn(
          "absolute inset-0 h-full w-full object-contain object-center mix-blend-multiply",
          isRestDay && "opacity-60",
        )}
      />
    </div>
  );
}
