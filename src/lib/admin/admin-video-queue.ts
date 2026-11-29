/**
 * Exercise video production queue — which real videos to film first.
 * Priority = number of published templates that use the exercise (each video improves the most
 * programs first). "Ready" = real video bundled in the app (manifest) or Storage status `ready`.
 */
import { supabase } from "@/integrations/supabase/client";
import { bundledExerciseMedia } from "@/lib/platform/exercise-media-manifest.generated";

export type VideoTaskStatus = "needed" | "filming" | "filmed" | "uploaded";
export type VideoVariant = "standard" | "female";
export type VideoTier = "p1" | "p2" | "p3";

type QueueRow = {
  id: string;
  external_id: string;
  name_ar: string;
  name_en: string | null;
  muscle: string | null;
  locations: string[] | null;
  video_status: string | null;
  female_video?: string | null;
  templates: number;
  slots: number;
  in_glute: boolean;
  tasks: Partial<
    Record<VideoVariant, { status: VideoTaskStatus; note: string | null; updated_at: string }>
  > | null;
};

export type VideoQueueItem = QueueRow & {
  tier: VideoTier;
  hasVideo: boolean;
  hasFemaleVideo: boolean;
  hasStills: boolean;
  ready: boolean;
  /** Female demo matters most for glute programs (female media preference). */
  needsFemale: boolean;
  thumb: string | null;
  standardTask: VideoTaskStatus;
  femaleTask: VideoTaskStatus;
};

type Rpc = {
  rpc: (
    name: string,
    args?: Record<string, unknown>,
  ) => Promise<{ data: unknown; error: { message?: string } | null }>;
};
const db = supabase as unknown as Rpc;

export function videoTier(templates: number): VideoTier {
  if (templates >= 20) return "p1";
  if (templates >= 10) return "p2";
  return "p3";
}

export const VIDEO_TIER_LABEL: Record<VideoTier, string> = {
  p1: "أولوية قصوى",
  p2: "أولوية عالية",
  p3: "لاحقاً",
};

export const VIDEO_TASK_LABEL: Record<VideoTaskStatus, string> = {
  needed: "مطلوب",
  filming: "قيد التصوير",
  filmed: "تم التصوير",
  uploaded: "مرفوع",
};

export async function fetchVideoQueue(): Promise<VideoQueueItem[]> {
  const { data, error } = await db.rpc("admin_get_video_queue");
  if (error) throw new Error(error.message || "video_queue_failed");
  return ((data ?? []) as QueueRow[]).map((row) => {
    const media = bundledExerciseMedia(row.external_id);
    const dbReady = String(row.video_status ?? "").toLowerCase() === "ready";
    const hasVideo = media.video || dbReady;
    const hasFemaleVideo =
      media.femaleVideo || String(row.female_video ?? "").toUpperCase() === "READY";
    const id = row.external_id.toUpperCase();
    return {
      ...row,
      tier: videoTier(row.templates),
      hasVideo,
      hasFemaleVideo,
      hasStills: media.stills || media.femaleStills,
      ready: hasVideo || hasFemaleVideo,
      needsFemale: Boolean(row.in_glute),
      thumb: media.stills
        ? `/exercises/${id}/stages/stage-b-thumb.webp`
        : media.femaleStills
          ? `/exercises/${id}/female/stages/stage-b-thumb.webp`
          : null,
      standardTask: row.tasks?.standard?.status ?? "needed",
      femaleTask: row.tasks?.female?.status ?? "needed",
    };
  });
}

export async function setVideoTask(input: {
  exerciseId: string;
  variant: VideoVariant;
  status: VideoTaskStatus;
  note?: string | null;
}) {
  const { error } = await db.rpc("admin_set_video_task", {
    p_exercise_id: input.exerciseId,
    p_variant: input.variant,
    p_status: input.status,
    p_note: input.note ?? null,
  });
  if (error) throw new Error(error.message || "video_task_failed");
}
