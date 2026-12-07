import { signedMedia } from "@/lib/storage/signed-media";
import { supabase } from "@/integrations/supabase/client";
import { productionCanonicalUrl } from "@/lib/env/assert-environment";
import type { Json } from "@/integrations/supabase/types";
import { markPasswordRequiredIfUnset, markPasswordRequiredLocally, clearPasswordRequiredLocally, PASSWORD_SET_META_KEY } from "@/lib/auth-password-gate";
import { clearLeadCredentials } from "@/lib/lead-storage";
import { clearQuizProgress } from "@/lib/quiz-progress-storage";

/** OTP length sent by Supabase Auth (production currently uses 8). */
export const QUIZ_EMAIL_OTP_LENGTH = 8;

const AVATARS_BUCKET = "avatars";
const DRAFT_TOKEN_KEY = "hakim_onboarding_draft_token_v1";

export type OnboardingDraftPayload = {
  email: string;
  full_name: string;
  phone?: string;
  country?: string;
  city?: string;
  goal?: string;
  training_type?: string;
  location_preference?: string;
  answers?: Json;
};

type CreateDraftResponse = {
  draft_token?: string;
};

function readDraftToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(DRAFT_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function persistDraftToken(token: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(DRAFT_TOKEN_KEY, token);
  } catch {
    // no-op
  }
}

export function clearDraftToken(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(DRAFT_TOKEN_KEY);
  } catch {
    // no-op
  }
}

export function getStoredDraftToken(): string | null {
  return readDraftToken();
}

/** Drop local quiz/onboarding leftovers so a new account can start from the first step. */
export function clearOnboardingClientState(): void {
  clearQuizProgress();
  clearDraftToken();
  clearLeadCredentials();
}

export async function signOutAndResetClient(scope: "local" | "global" = "local"): Promise<void> {
  clearOnboardingClientState();
  clearPasswordRequiredLocally();
  const { error } = await supabase.auth.signOut({ scope });
  if (error) throw error;
}

export async function createOnboardingDraft(payload: OnboardingDraftPayload): Promise<string> {
  const { data, error } = await supabase.rpc("create_onboarding_draft", {
    p_payload: payload as Json,
  });

  if (error) throw error;

  const record = data as CreateDraftResponse | null;
  const token = record?.draft_token;
  if (!token) throw new Error("لم يتم إنشاء مسودة التسجيل.");

  persistDraftToken(token);
  return token;
}

export function getQuizVerifyEmailRedirectUrl(): string {
  if (typeof window !== "undefined") {
    return `${window.location.origin}/quiz?step=createPassword`;
  }
  return `${productionCanonicalUrl("/quiz")}?step=createPassword`;
}

function hasAuthCallbackParams(searchParams: URLSearchParams, hashParams: URLSearchParams): boolean {
  return (
    searchParams.has("code") ||
    searchParams.has("token_hash") ||
    hashParams.has("access_token") ||
    hashParams.has("token_hash")
  );
}

function cleanAuthCallbackParams(): void {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  url.searchParams.delete("code");
  url.searchParams.delete("token_hash");
  url.searchParams.delete("type");
  url.hash = "";
  window.history.replaceState(null, "", url.toString());
}

/** Returns true when the user is authenticated via magic link / OTP callback. */
export async function consumeQuizAuthCallback(): Promise<boolean> {
  if (typeof window === "undefined") return false;

  const searchParams = new URLSearchParams(window.location.search);
  const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const hadAuthParams = hasAuthCallbackParams(searchParams, hashParams);

  const code = searchParams.get("code");
  if (code) {
    markPasswordRequiredLocally();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    cleanAuthCallbackParams();
    if (error) {
      clearPasswordRequiredLocally();
      throw error;
    }
    await markPasswordRequiredIfUnset();
    return true;
  }

  const tokenHash = searchParams.get("token_hash") ?? hashParams.get("token_hash");
  const type = searchParams.get("type") ?? hashParams.get("type");
  if (tokenHash && type === "email") {
    markPasswordRequiredLocally();
    const { error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: "email",
    });
    cleanAuthCallbackParams();
    if (error) {
      clearPasswordRequiredLocally();
      throw error;
    }
    await markPasswordRequiredIfUnset();
    return true;
  }

  if (hashParams.has("access_token")) {
    markPasswordRequiredLocally();
    const { data, error } = await supabase.auth.getSession();
    if (error) {
      clearPasswordRequiredLocally();
      throw error;
    }
    if (data.session) {
      cleanAuthCallbackParams();
      await markPasswordRequiredIfUnset();
      return true;
    }
    clearPasswordRequiredLocally();
  }

  if (hadAuthParams) {
    markPasswordRequiredLocally();
    const { data, error } = await supabase.auth.getSession();
    if (error) {
      clearPasswordRequiredLocally();
      throw error;
    }
    if (data.session) {
      cleanAuthCallbackParams();
      await markPasswordRequiredIfUnset();
      return true;
    }
    clearPasswordRequiredLocally();
  }

  return false;
}

export function isQuizEmailOtpComplete(value: string): boolean {
  const digits = value.replace(/\D/g, "");
  return digits.length === QUIZ_EMAIL_OTP_LENGTH;
}

export async function sendEmailVerificationOtp(email: string): Promise<void> {
  const { error } = await supabase.auth.signInWithOtp({
    email: email.trim().toLowerCase(),
    options: {
      shouldCreateUser: true,
      emailRedirectTo: getQuizVerifyEmailRedirectUrl(),
      // Persist the gate in Auth so verification on a different phone/device
      // cannot enter /app before the password-creation step.
      data: { [PASSWORD_SET_META_KEY]: false },
    },
  });
  if (error) throw error;
}

export async function verifyEmailOtp(email: string, token: string): Promise<void> {
  markPasswordRequiredLocally();
  const { error } = await supabase.auth.verifyOtp({
    email: email.trim().toLowerCase(),
    token: token.trim(),
    type: "email",
  });
  if (error) {
    clearPasswordRequiredLocally();
    throw error;
  }
  await markPasswordRequiredIfUnset();
}

export async function setUserPassword(password: string, fullName?: string): Promise<void> {
  const { error } = await supabase.auth.updateUser({
    password,
    data: {
      ...(fullName ? { full_name: fullName } : {}),
      [PASSWORD_SET_META_KEY]: true,
    },
  });
  if (error) throw error;
  clearPasswordRequiredLocally();
}

/** Persist quiz display name for OAuth users (no password step). Prefer this over Google/Apple account name. */
export async function syncOnboardingDisplayName(fullName: string): Promise<void> {
  const trimmed = fullName.trim();
  if (!trimmed) return;

  const { data: authData, error: authError } = await supabase.auth.updateUser({
    data: { full_name: trimmed },
  });
  if (authError) throw authError;

  const userId = authData.user?.id;
  if (!userId) return;

  const { error: profileError } = await supabase
    .from("profiles")
    .update({ full_name: trimmed })
    .eq("id", userId);
  if (profileError) {
    console.error("[onboarding] failed to sync quiz display name to profiles:", profileError);
  }
}

function getFileExtension(file: File): string {
  const fromName = file.name.split(".").pop()?.toLowerCase();
  if (fromName && ["jpg", "jpeg", "png", "webp"].includes(fromName)) return fromName === "jpeg" ? "jpg" : fromName;
  if (file.type === "image/png") return "png";
  if (file.type === "image/webp") return "webp";
  return "jpg";
}

/**
 * Profile photos are shown at most ~200px wide, but phone photos arrive at 2–4 MB. Downscale to 512px JPEG
 * before upload (Supabase egress + speed, 2026-12-07). Falls back to the original file if the browser
 * cannot decode it.
 */
async function compressAvatar(file: File): Promise<File> {
  if (typeof document === "undefined" || typeof createImageBitmap !== "function") return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 512 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], "avatar.jpg", { type: "image/jpeg" });
  } catch {
    return file;
  }
}

export async function uploadUserAvatar(file: File, userId: string): Promise<string> {
  const upload = await compressAvatar(file);
  const ext = getFileExtension(upload);
  const path = `${userId}/avatar.${ext}`;

  const { error: uploadError } = await supabase.storage
    .from(AVATARS_BUCKET)
    .upload(path, upload, { upsert: true, contentType: upload.type || undefined });

  if (uploadError) throw uploadError;
  // Same path, new picture: drop the cached link so the new photo shows at once.
  signedMedia.forget(AVATARS_BUCKET, path);
  return path;
}

export async function updateDraftEmail(draftToken: string, email: string): Promise<void> {
  const { error } = await supabase.rpc("update_onboarding_draft", {
    p_draft_token: draftToken,
    p_payload: { email: email.trim().toLowerCase() } as Json,
  });
  if (error) throw error;
}

export async function updateDraftAvatar(draftToken: string, avatarPath: string): Promise<void> {
  const { error } = await supabase.rpc("update_onboarding_draft", {
    p_draft_token: draftToken,
    p_payload: { avatar_path: avatarPath } as Json,
  });
  if (error) throw error;
}

export async function finalizeOnboarding(draftToken: string): Promise<void> {
  const { error } = await supabase.rpc("finalize_onboarding", {
    p_draft_token: draftToken,
  });
  if (error) throw error;
}
