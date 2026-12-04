import { cn } from "@/lib/utils";
import type { SessionAnatomyArtKey } from "@/lib/platform/session-muscle-presentation";

/** Same body in every illustration (front + back); only the session's target muscles are red. */
const MALE_ART = import.meta.glob<string>("../../../assets/session-anatomy/*.webp", {
  eager: true,
  import: "default",
});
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
  const female = FEMALE_ART[`../../../assets/session-anatomy/female/${artKey}.webp`];
  const male = MALE_ART[`../../../assets/session-anatomy/${artKey}.webp`];
  return gender === "female" ? (female ?? male) : (male ?? female);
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
