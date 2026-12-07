import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { X } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import coachAvatar from "@/assets/coach-avatar-320.webp";
import { supabase } from "@/integrations/supabase/client";
import { useWorkoutIdentity } from "@/hooks/useWorkoutIdentity";
import {
  dayMomentKey,
  pickCoachMoment,
  readMomentHistory,
  rememberMoment,
  type CoachAppContext,
  type CoachAppMessage,
} from "@/lib/platform/coach-moments";

function useCoachAppLibrary() {
  return useQuery({
    queryKey: ["coach-app-messages"],
    staleTime: 60 * 60_000,
    queryFn: async (): Promise<CoachAppMessage[]> => {
      const { data, error } = await supabase
        .from("coach_app_messages" as never)
        .select("id, text_ar, audience, context, condition")
        .eq("is_active" as never, true as never);
      if (error) throw error;
      return ((data ?? []) as unknown as Array<Record<string, string>>).map((row) => ({
        id: row.id,
        text: row.text_ar,
        audience: row.audience as CoachAppMessage["audience"],
        context: row.context as CoachAppContext,
        condition: row.condition,
      }));
    },
  });
}

/**
 * Coach Hakim on a page (Training V2 phase 07): one message that matches what the client
 * is doing there, in the same card style as his other messages. Same message all day on
 * that page (no flicker), dismissible, and not repeated soon.
 */
export function CoachMomentNote({
  context,
  condition,
  className,
}: {
  context: CoachAppContext;
  /** Real state of the page, e.g. "some_meals". Null = wait (data still loading). */
  condition: string | null;
  className?: string;
}) {
  const library = useCoachAppLibrary();
  const identity = useWorkoutIdentity();
  const [dismissed, setDismissed] = useState(false);

  const message = useMemo(() => {
    if (!condition || !library.data?.length || !identity.ready) return null;
    return pickCoachMoment(library.data, {
      context,
      condition,
      gender: identity.gender,
      name: identity.name,
      recentIds: readMomentHistory(),
      dayKey: dayMomentKey(context, condition),
    });
  }, [condition, context, identity.gender, identity.name, identity.ready, library.data]);

  useEffect(() => {
    if (!message) return;
    rememberMoment(message.id, dayMomentKey(context, condition ?? ""));
    setDismissed(Boolean(message.dismissed));
  }, [condition, context, message]);

  return (
    <AnimatePresence>
      {message && !dismissed ? (
        <motion.div
          key={message.id}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, height: 0, marginTop: 0 }}
          transition={{ duration: 0.3, delay: 0.25 }}
          className={
            className ??
            "flex items-start gap-2.5 rounded-2xl border border-border/60 bg-card p-2.5"
          }
          dir="rtl"
          role="note"
        >
          <img
            src={coachAvatar}
            alt="الكوتش حكيم"
            width={36}
            height={36}
            className="size-9 shrink-0 rounded-full object-cover"
          />
          <p className="min-w-0 flex-1 text-[12px] font-bold leading-relaxed text-foreground">
            {message.text}
          </p>
          <button
            type="button"
            aria-label="إخفاء رسالة الكوتش"
            onClick={() => {
              setDismissed(true);
              rememberMoment(message.id, dayMomentKey(context, condition ?? ""), true);
            }}
            className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-muted-foreground"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
