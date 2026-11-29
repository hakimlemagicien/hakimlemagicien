-- Team management (owner request 2026-11-29): add staff by email with a ready role, and
-- activate / deactivate members. Roles and the permission matrix stay as defined in A7
-- (staff_has_permission); the invite itself runs in the admin-invite-staff edge function
-- (creates the auth user + emails an access link) and assigns the role through
-- admin_update_staff_role so it is permission-checked and audited.

BEGIN;

CREATE OR REPLACE FUNCTION public.admin_set_staff_status(
  p_user_id UUID,
  p_status TEXT,
  p_reason TEXT DEFAULT NULL
)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_admin UUID;
  v_reason TEXT := NULLIF(btrim(COALESCE(p_reason, '')), '');
  v_before TEXT;
BEGIN
  v_admin := public._require_staff_permission('staff.manage');
  IF p_status NOT IN ('active', 'inactive') THEN
    RAISE EXCEPTION 'invalid_status' USING ERRCODE = '22023';
  END IF;
  IF v_reason IS NULL OR char_length(v_reason) < 5 THEN
    RAISE EXCEPTION 'reason_required' USING ERRCODE = '22023';
  END IF;
  IF p_user_id = v_admin THEN
    RAISE EXCEPTION 'cannot_change_self' USING ERRCODE = '42501';
  END IF;

  SELECT status INTO v_before FROM public.staff_members WHERE user_id = p_user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;

  -- trg_prevent_staff_role_escalation blocks deactivating the last active super admin.
  UPDATE public.staff_members SET status = p_status, updated_at = now() WHERE user_id = p_user_id;

  PERFORM public._write_audit_event(
    v_admin, p_user_id, 'staff_status_changed',
    jsonb_build_object('before_status', v_before, 'after_status', p_status, 'reason', v_reason)
  );
END;
$$;
REVOKE ALL ON FUNCTION public.admin_set_staff_status(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_staff_status(UUID, TEXT, TEXT) TO authenticated;

-- Display name shown in the team list (set by the invite, editable later).
CREATE OR REPLACE FUNCTION public.admin_set_staff_display_name(p_user_id UUID, p_display_name TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public._require_staff_permission('staff.manage');
  UPDATE public.staff_members
  SET display_name = NULLIF(left(btrim(COALESCE(p_display_name, '')), 80), ''), updated_at = now()
  WHERE user_id = p_user_id;
END;
$$;
REVOKE ALL ON FUNCTION public.admin_set_staff_display_name(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_staff_display_name(UUID, TEXT) TO authenticated;

-- Add an EXISTING account (the person signed up on the site) to the team by email.
-- Works without the edge function; the role goes through admin_update_staff_role (checked + audited).
CREATE OR REPLACE FUNCTION public.admin_add_staff_by_email(p_email TEXT, p_staff_role public.staff_role, p_display_name TEXT DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth AS $$
DECLARE
  v_user UUID;
BEGIN
  PERFORM public._require_staff_permission('staff.manage');
  SELECT id INTO v_user FROM auth.users WHERE lower(email) = lower(btrim(p_email)) LIMIT 1;
  IF v_user IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'no_account');
  END IF;
  PERFORM public.admin_update_staff_role(v_user, p_staff_role, 'إضافة عضو للفريق: ' || p_staff_role::text);
  IF NULLIF(btrim(COALESCE(p_display_name, '')), '') IS NOT NULL THEN
    PERFORM public.admin_set_staff_display_name(v_user, p_display_name);
  END IF;
  RETURN jsonb_build_object('ok', true, 'user_id', v_user);
END;
$$;
REVOKE ALL ON FUNCTION public.admin_add_staff_by_email(TEXT, public.staff_role, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_add_staff_by_email(TEXT, public.staff_role, TEXT) TO authenticated;

COMMIT;
