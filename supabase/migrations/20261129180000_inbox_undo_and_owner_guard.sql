-- Inbox undo + platform owner protection (owner request 2026-11-29).
--   * admin_restore_inbox_item: undo a mistaken «تم» (deletes the dismissal) from «أنجزت اليوم».
--   * Platform owner: one account (claimed once by a super admin from the team page) that cannot be
--     deactivated, demoted or removed from the admin UI/RPCs by anyone — not even another super admin.
--     Recovery stays possible from the database console (auth.uid() is NULL there).

BEGIN;

CREATE OR REPLACE FUNCTION public.admin_restore_inbox_item(p_key TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public._require_admin();
  DELETE FROM public.admin_inbox_dismissals WHERE item_key = p_key;
  IF p_key LIKE 'safety:%' THEN
    UPDATE public.assignment_safety_changes SET reviewed = false
    WHERE assignment_id::text = substr(p_key, 8);
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.admin_restore_inbox_item(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_restore_inbox_item(TEXT) TO authenticated;

CREATE TABLE IF NOT EXISTS public.platform_owner (
  singleton BOOLEAN PRIMARY KEY DEFAULT true CHECK (singleton),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  claimed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.platform_owner ENABLE ROW LEVEL SECURITY;
-- no policies: only SECURITY DEFINER functions read/write it.

CREATE OR REPLACE FUNCTION public._is_platform_owner(p_user_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.platform_owner WHERE user_id = p_user_id);
$$;
REVOKE ALL ON FUNCTION public._is_platform_owner(UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.prevent_staff_role_escalation()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_actor UUID := auth.uid();
  v_actor_role public.staff_role;
  v_super_admin_count INTEGER;
BEGIN
  IF v_actor IS NULL THEN
    RETURN NEW;
  END IF;

  v_actor_role := public.resolve_staff_role(v_actor);

  -- Block any self role escalation / self role change
  -- (owner claim inserts the caller's own super_admin row through admin_claim_platform_owner only)
  IF NEW.user_id = v_actor AND (TG_OP = 'INSERT' OR NEW.staff_role IS DISTINCT FROM OLD.staff_role)
     AND COALESCE(current_setting('app.owner_claim', true), '') <> 'on' THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  -- Only staff managers can change others
  IF NEW.user_id IS DISTINCT FROM v_actor AND NOT public.staff_has_permission(v_actor, 'staff.manage') THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  -- Prevent removing last active super_admin
  IF TG_OP = 'UPDATE' AND OLD.staff_role = 'super_admin' AND NEW.staff_role IS DISTINCT FROM 'super_admin' THEN
    SELECT COUNT(*)::int INTO v_super_admin_count
    FROM public.staff_members
    WHERE staff_role = 'super_admin' AND status = 'active' AND user_id <> OLD.user_id;
    IF v_super_admin_count < 1 THEN
      RAISE EXCEPTION 'last_super_admin' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.staff_role = 'super_admin' AND NEW.status = 'inactive' THEN
    SELECT COUNT(*)::int INTO v_super_admin_count
    FROM public.staff_members
    WHERE staff_role = 'super_admin' AND status = 'active' AND user_id <> OLD.user_id;
    IF v_super_admin_count < 1 THEN
      RAISE EXCEPTION 'last_super_admin' USING ERRCODE = '22023';
    END IF;
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$function$;

-- Guard: the owner's staff row can never be deactivated, demoted or deleted through the app.
CREATE OR REPLACE FUNCTION public.protect_platform_owner_staff()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN COALESCE(NEW, OLD);
  END IF;
  IF public._is_platform_owner(OLD.user_id) AND (
       TG_OP = 'DELETE'
       OR NEW.status IS DISTINCT FROM 'active'
       OR NEW.staff_role IS DISTINCT FROM 'super_admin'::public.staff_role
     ) THEN
    RAISE EXCEPTION 'owner_protected' USING ERRCODE = '42501';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;
DROP TRIGGER IF EXISTS trg_protect_platform_owner_staff ON public.staff_members;
CREATE TRIGGER trg_protect_platform_owner_staff
  BEFORE UPDATE OR DELETE ON public.staff_members
  FOR EACH ROW EXECUTE FUNCTION public.protect_platform_owner_staff();

-- Guard: the owner's admin role row can never be removed or changed through the app.
CREATE OR REPLACE FUNCTION public.protect_platform_owner_role()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN COALESCE(NEW, OLD);
  END IF;
  IF public._is_platform_owner(OLD.user_id) AND lower(OLD.role::text) = 'admin'
     AND (TG_OP = 'DELETE' OR NEW.role::text IS DISTINCT FROM OLD.role::text OR NEW.user_id IS DISTINCT FROM OLD.user_id) THEN
    RAISE EXCEPTION 'owner_protected' USING ERRCODE = '42501';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;
DROP TRIGGER IF EXISTS trg_protect_platform_owner_role ON public.user_roles;
CREATE TRIGGER trg_protect_platform_owner_role
  BEFORE UPDATE OR DELETE ON public.user_roles
  FOR EACH ROW EXECUTE FUNCTION public.protect_platform_owner_role();

-- Team page: who is the owner (and is it me).
CREATE OR REPLACE FUNCTION public.admin_get_platform_owner()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_owner UUID;
BEGIN
  PERFORM public._require_staff_permission('staff.manage');
  SELECT user_id INTO v_owner FROM public.platform_owner;
  RETURN jsonb_build_object('owner_id', v_owner, 'is_me', v_owner IS NOT NULL AND v_owner = auth.uid());
END;
$$;
REVOKE ALL ON FUNCTION public.admin_get_platform_owner() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_platform_owner() TO authenticated;

-- Claim once: a super admin makes their own account the platform owner (only while no owner exists).
CREATE OR REPLACE FUNCTION public.admin_claim_platform_owner()
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_admin UUID;
BEGIN
  v_admin := public._require_staff_permission('staff.manage');
  IF public.resolve_staff_role(v_admin) IS DISTINCT FROM 'super_admin'::public.staff_role THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM public.platform_owner) THEN
    RAISE EXCEPTION 'owner_exists' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.platform_owner (singleton, user_id) VALUES (true, v_admin);
  -- make sure the owner has an active super_admin staff row (protected from now on)
  PERFORM set_config('app.owner_claim', 'on', true);
  INSERT INTO public.staff_members (user_id, staff_role, status, granted_by, granted_at, updated_at)
  VALUES (v_admin, 'super_admin', 'active', v_admin, now(), now())
  ON CONFLICT (user_id) DO UPDATE SET staff_role = 'super_admin', status = 'active', updated_at = now();
  PERFORM set_config('app.owner_claim', 'off', true);
  PERFORM public._write_audit_event(v_admin, v_admin, 'platform_owner_claimed', '{}'::jsonb);
  RETURN jsonb_build_object('ok', true, 'owner_id', v_admin);
END;
$$;
REVOKE ALL ON FUNCTION public.admin_claim_platform_owner() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_claim_platform_owner() TO authenticated;

COMMIT;
