import { handleCors, jsonResponse } from "../_shared/cors.ts";
import { ensureAuthUser, pickLinkType } from "../_shared/client-access-email.ts";
import { sendAdminNotificationEmail } from "../_shared/send-email.ts";
import { authRedirectUrl, normalizeActionLink } from "../_shared/site-url.ts";
import { createSupabaseAdmin, createSupabaseUserClient } from "../_shared/supabase-admin.ts";

/**
 * Add a team member to the admin (owner request 2026-11-29).
 * - Caller must hold staff.manage (checked through their own session).
 * - Creates the auth user if needed, assigns the ready role through admin_update_staff_role
 *   (permission-checked + audited + escalation trigger), sets the display name,
 *   then emails the person a link to set their password. The link is never returned to the caller.
 */

const ROLES = ["super_admin", "coach", "nutrition", "support", "finance", "read_only"] as const;
type Role = (typeof ROLES)[number];

const ROLE_AR: Record<Role, string> = {
  super_admin: "مدير كامل",
  coach: "مدرب",
  nutrition: "مختص تغذية",
  support: "دعم العملاء",
  finance: "المالية",
  read_only: "قراءة فقط",
};

type RequestBody = { email?: string; displayName?: string; staffRole?: string };

Deno.serve(async (req) => {
  const cors = handleCors(req);
  if (cors) return cors;
  if (req.method !== "POST") return jsonResponse({ error: "method_not_allowed" }, 405);

  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) return jsonResponse({ error: "unauthenticated" }, 401);

  let body: RequestBody;
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ error: "invalid_json" }, 400);
  }

  const email = body.email?.trim().toLowerCase() ?? "";
  const displayName = body.displayName?.trim().slice(0, 80) || null;
  const staffRole = body.staffRole as Role;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return jsonResponse({ error: "invalid_email" }, 400);
  if (!ROLES.includes(staffRole)) return jsonResponse({ error: "invalid_role" }, 400);

  const userClient = createSupabaseUserClient(authHeader);
  const { data: session, error: sessionError } = await userClient.rpc("admin_get_staff_session");
  const permissions = ((session as { permissions?: string[] } | null)?.permissions ?? []) as string[];
  if (sessionError || !permissions.includes("staff.manage")) {
    return jsonResponse({ error: "forbidden" }, 403);
  }

  const admin = createSupabaseAdmin();
  try {
    const user = await ensureAuthUser(admin, email, displayName);

    const { error: roleError } = await userClient.rpc("admin_update_staff_role", {
      p_user_id: user.id,
      p_staff_role: staffRole,
      p_reason: `إضافة عضو للفريق بدور ${ROLE_AR[staffRole]}`,
    });
    if (roleError) {
      const msg = roleError.message ?? "";
      return jsonResponse(
        { error: msg.includes("forbidden") ? "forbidden" : "role_assign_failed", detail: msg },
        msg.includes("forbidden") ? 403 : 400,
      );
    }
    if (displayName) {
      await userClient.rpc("admin_set_staff_display_name", { p_user_id: user.id, p_display_name: displayName });
    }

    const linkType = pickLinkType(user);
    const { data: linkData, error: linkError } = await admin.auth.admin.generateLink({
      type: linkType,
      email,
      options: { redirectTo: authRedirectUrl() },
    });
    if (linkError || !linkData?.properties?.action_link) {
      return jsonResponse({ ok: true, userId: user.id, emailSent: false, reason: "link_generation_failed" });
    }
    const actionLink = normalizeActionLink(linkData.properties.action_link);
    const sent = await sendAdminNotificationEmail({
      to: email,
      subject: "MAAKFIT — تمت إضافتك إلى فريق الإدارة",
      html: `
        <div dir="rtl" style="font-family: Tajawal, Arial, sans-serif; max-width: 560px; margin: 0 auto;">
          <h2 style="color: #1F1A14;">مرحباً ${displayName ?? ""} 👋</h2>
          <p style="color: #4A4037; line-height: 1.8;">
            أضافك الكوتش حكيم إلى فريق إدارة MAAKFIT بدور <b>${ROLE_AR[staffRole]}</b>.
            اضغط الزر لإنشاء كلمة المرور والدخول إلى لوحة الإدارة.
          </p>
          <p style="text-align: center; margin: 28px 0;">
            <a href="${actionLink}" style="display: inline-block; background: #F26B1D; color: #fff; text-decoration: none; padding: 14px 28px; border-radius: 14px; font-weight: 700;">
              ${linkType === "recovery" ? "تعيين كلمة المرور" : "إنشاء كلمة المرور والدخول"}
            </a>
          </p>
          <p style="color: #8C8173; font-size: 12px;">بعد الدخول افتح maakfit.com/admin · الرابط صالح لمدة محدودة.</p>
        </div>
      `,
    });

    return jsonResponse({ ok: true, userId: user.id, emailSent: sent.sent, linkType, reason: sent.sent ? undefined : sent.reason });
  } catch (err) {
    const detail = err instanceof Error ? err.message : "invite_failed";
    console.error("[admin-invite-staff]", detail);
    return jsonResponse({ error: "invite_failed", detail }, 500);
  }
});
