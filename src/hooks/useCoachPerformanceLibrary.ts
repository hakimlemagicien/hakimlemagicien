import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type {
  PerformanceCategory,
  PerformanceMessage,
} from "@/lib/platform/workout-runtime/performance-feedback";

type Row = {
  id: string;
  text_ar: string;
  audience: "all" | "male" | "female";
  category: PerformanceCategory;
  requires_load: boolean;
};

/** Active coach performance messages, loaded once per session (small table, ~100 rows). */
export function useCoachPerformanceLibrary(enabled = true) {
  return useQuery({
    queryKey: ["coach-performance-messages"],
    enabled,
    staleTime: 30 * 60_000,
    queryFn: async (): Promise<PerformanceMessage[]> => {
      const { data, error } = await supabase
        .from("coach_performance_messages" as never)
        .select("id, text_ar, audience, category, requires_load")
        .eq("is_active" as never, true as never);
      if (error) throw error;
      return ((data ?? []) as unknown as Row[]).map((row) => ({
        id: row.id,
        text: row.text_ar,
        audience: row.audience,
        category: row.category,
        requiresLoad: row.requires_load,
      }));
    },
  });
}
