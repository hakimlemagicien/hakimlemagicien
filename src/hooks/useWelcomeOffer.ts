import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { PROFILE_DETAILS_KEY } from "@/hooks/useProfileExperience";
import { useMembership } from "@/hooks/useMembership";
import { fetchMyProfileDetails } from "@/lib/platform/profile-api";
import { welcomeOfferEndsAt } from "@/lib/pricing-presentation";

/** 48h welcome offer for free accounts, counted from signup. Real deadline, never resets. */
export function useWelcomeOffer() {
  const { tier } = useMembership();
  const details = useQuery({
    queryKey: PROFILE_DETAILS_KEY,
    queryFn: fetchMyProfileDetails,
    staleTime: 60_000,
  });
  const endsAt = welcomeOfferEndsAt(details.data?.createdAt);
  const [now, setNow] = useState(() => Date.now());
  const eligible = tier === "free" && endsAt != null && endsAt > now;
  useEffect(() => {
    if (!eligible) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [eligible]);
  const ms = eligible && endsAt ? endsAt - now : 0;
  const clock = [ms / 3600e3, (ms % 3600e3) / 60e3, (ms % 60e3) / 1e3]
    .map((v) => String(Math.floor(v)).padStart(2, "0"))
    .join(":");
  return { active: eligible, endsAt, clock, email: details.data?.email ?? null };
}
