import { supabase } from "@/integrations/supabase/client";
import { createStableSignedUrlCache, type BatchSigner } from "./stable-signed-url";

const signer: BatchSigner = async (bucket, paths, ttlSeconds) => {
  const out: Record<string, string> = {};
  for (let i = 0; i < paths.length; i += 100) {
    const chunk = paths.slice(i, i + 100);
    const { data, error } = await supabase.storage.from(bucket).createSignedUrls(chunk, ttlSeconds);
    if (error || !data) continue;
    data.forEach((row, index) => {
      const path = row.path ?? chunk[index];
      if (path && row.signedUrl) out[path] = row.signedUrl;
    });
  }
  return out;
};

/** App-wide cache of stable signed URLs for private buckets (exercise videos, thumbnails, avatars). */
export const signedMedia = createStableSignedUrlCache({ signer });

if (typeof window !== "undefined") {
  supabase.auth.onAuthStateChange((event) => {
    if (event === "SIGNED_OUT") signedMedia.clear();
  });
}
