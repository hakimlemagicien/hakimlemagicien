import { supabase } from "@/integrations/supabase/client";
import { syncErrorAr, type SyncCandidates } from "@/lib/admin/template-client-sync";

type Rpc = {
  rpc: (
    name: string,
    args?: Record<string, unknown>,
  ) => Promise<{ data: unknown; error: { message?: string } | null }>;
};
const db = supabase as unknown as Rpc;

/** Clients who already have a program from this template, with what the owner needs to choose. */
export async function fetchSyncCandidates(templateId: string, day: number): Promise<SyncCandidates> {
  const { data, error } = await db.rpc("admin_program_sync_candidates", {
    p_template_id: templateId,
    p_day_number: day,
  });
  if (error) throw new Error(syncErrorAr(error.message ?? ""));
  const out = data as SyncCandidates;
  return { ...out, clients: out?.clients ?? [] };
}

/** Copies the saved session to the chosen clients, all or nothing; the rest keep their program. */
export async function syncTemplateToClients(input: {
  templateId: string;
  day: number;
  assignmentIds: string[];
  keptAssignmentIds: string[];
  confirmOverwriteCustom: boolean;
}): Promise<{ updated: number; overwrote_custom: number }> {
  const { data, error } = await db.rpc("admin_program_sync_clients", {
    p_template_id: input.templateId,
    p_day_number: input.day,
    p_assignment_ids: input.assignmentIds,
    p_kept_assignment_ids: input.keptAssignmentIds,
    p_confirm_overwrite_custom: input.confirmOverwriteCustom,
  });
  if (error) throw new Error(syncErrorAr(error.message ?? ""));
  return data as { updated: number; overwrote_custom: number };
}
