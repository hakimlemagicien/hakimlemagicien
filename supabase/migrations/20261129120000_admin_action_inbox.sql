-- Admin action inbox (owner request 2026-11-29): one place that lists everything needing the coach,
-- ordered by urgency, with one-tap actions.
--   * client_upgrade_requests: logged when a client taps a WhatsApp activation button
--     (plan + term + price), so the admin can activate in one tap after payment.
--   * admin_inbox_dismissals: "done" marks for informational items (new member welcomed, renewal sent).
--   * admin_get_action_inbox(): everything in one call.

BEGIN;

CREATE TABLE IF NOT EXISTS public.client_upgrade_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tier TEXT NOT NULL CHECK (tier IN ('essential', 'premium', 'vip')),
  months INTEGER NOT NULL CHECK (months IN (1, 3, 6)),
  price_usd NUMERIC(10, 2),
  welcome_offer BOOLEAN NOT NULL DEFAULT false,
  source TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'activated', 'dismissed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at TIMESTAMPTZ,
  resolved_by UUID REFERENCES auth.users(id)
);
CREATE INDEX IF NOT EXISTS client_upgrade_requests_open_idx
  ON public.client_upgrade_requests (status, created_at DESC);
ALTER TABLE public.client_upgrade_requests ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS client_upgrade_requests_admin_all ON public.client_upgrade_requests;
CREATE POLICY client_upgrade_requests_admin_all ON public.client_upgrade_requests
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE TABLE IF NOT EXISTS public.admin_inbox_dismissals (
  item_key TEXT PRIMARY KEY,
  dismissed_by UUID REFERENCES auth.users(id),
  dismissed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.admin_inbox_dismissals ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS admin_inbox_dismissals_admin_all ON public.admin_inbox_dismissals;
CREATE POLICY admin_inbox_dismissals_admin_all ON public.admin_inbox_dismissals
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- Client: record an activation request (one open request per client; latest choice wins).
CREATE OR REPLACE FUNCTION public.client_log_upgrade_request(
  p_tier TEXT,
  p_months INTEGER,
  p_price_usd NUMERIC DEFAULT NULL,
  p_welcome_offer BOOLEAN DEFAULT false,
  p_source TEXT DEFAULT NULL
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_user UUID := auth.uid();
  v_id UUID;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;
  IF p_tier NOT IN ('essential', 'premium', 'vip') OR p_months NOT IN (1, 3, 6)
     OR (p_months = 1 AND p_tier <> 'essential') THEN
    RAISE EXCEPTION 'invalid_upgrade_request' USING ERRCODE = '22023';
  END IF;
  SELECT id INTO v_id FROM public.client_upgrade_requests
  WHERE user_id = v_user AND status = 'open' ORDER BY created_at DESC LIMIT 1;
  IF v_id IS NULL THEN
    INSERT INTO public.client_upgrade_requests (user_id, tier, months, price_usd, welcome_offer, source)
    VALUES (v_user, p_tier, p_months, p_price_usd, COALESCE(p_welcome_offer, false), left(p_source, 40))
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.client_upgrade_requests
    SET tier = p_tier, months = p_months, price_usd = p_price_usd,
        welcome_offer = COALESCE(p_welcome_offer, false), source = left(p_source, 40), updated_at = now()
    WHERE id = v_id;
  END IF;
  RETURN jsonb_build_object('id', v_id);
END;
$$;
REVOKE ALL ON FUNCTION public.client_log_upgrade_request(TEXT, INTEGER, NUMERIC, BOOLEAN, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.client_log_upgrade_request(TEXT, INTEGER, NUMERIC, BOOLEAN, TEXT) TO authenticated;

-- Admin: close an activation request.
CREATE OR REPLACE FUNCTION public.admin_resolve_upgrade_request(p_id UUID, p_status TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public._require_admin();
  IF p_status NOT IN ('activated', 'dismissed') THEN
    RAISE EXCEPTION 'invalid_status' USING ERRCODE = '22023';
  END IF;
  UPDATE public.client_upgrade_requests
  SET status = p_status, resolved_at = now(), resolved_by = auth.uid(), updated_at = now()
  WHERE id = p_id;
END;
$$;
REVOKE ALL ON FUNCTION public.admin_resolve_upgrade_request(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_resolve_upgrade_request(UUID, TEXT) TO authenticated;

-- Admin: mark an informational inbox item as done.
CREATE OR REPLACE FUNCTION public.admin_dismiss_inbox_item(p_key TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public._require_admin();
  INSERT INTO public.admin_inbox_dismissals (item_key, dismissed_by)
  VALUES (left(p_key, 120), auth.uid())
  ON CONFLICT (item_key) DO UPDATE SET dismissed_at = now(), dismissed_by = auth.uid();
END;
$$;
REVOKE ALL ON FUNCTION public.admin_dismiss_inbox_item(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_dismiss_inbox_item(TEXT) TO authenticated;

-- Admin: everything that needs the coach, in one call.
CREATE OR REPLACE FUNCTION public.admin_get_action_inbox()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public._require_admin();
  RETURN jsonb_build_object(
    'upgrade_requests', COALESCE((
      SELECT jsonb_agg(row_to_json(r) ORDER BY r.created_at DESC) FROM (
        SELECT q.id, q.user_id, q.tier, q.months, q.price_usd, q.welcome_offer, q.source, q.created_at,
               p.full_name, p.phone, p.email,
               (SELECT m.tier FROM public.memberships m WHERE m.user_id = q.user_id AND m.is_active
                ORDER BY m.updated_at DESC LIMIT 1) AS current_tier
        FROM public.client_upgrade_requests q
        LEFT JOIN public.profiles p ON p.id = q.user_id
        WHERE q.status = 'open'
        LIMIT 50
      ) r), '[]'::jsonb),
    'new_members', COALESCE((
      SELECT jsonb_agg(row_to_json(r) ORDER BY r.created_at DESC) FROM (
        SELECT p.id AS user_id, p.full_name, p.phone, p.email, p.created_at, tp.goal
        FROM public.profiles p
        LEFT JOIN public.training_profiles tp ON tp.user_id = p.id
        WHERE p.created_at > now() - interval '72 hours'
          AND NOT EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = p.id AND ur.role::text <> 'user')
          AND NOT EXISTS (SELECT 1 FROM public.admin_inbox_dismissals d WHERE d.item_key = 'welcome:' || p.id)
        LIMIT 50
      ) r), '[]'::jsonb),
    'paid_without_program', COALESCE((
      SELECT jsonb_agg(row_to_json(r) ORDER BY r.since) FROM (
        SELECT m.user_id, m.tier, m.updated_at AS since, p.full_name, p.phone, p.email,
               j.status AS journey_status, j.failure_code
        FROM public.memberships m
        LEFT JOIN public.profiles p ON p.id = m.user_id
        LEFT JOIN public.client_customer_journeys j ON j.user_id = m.user_id
        WHERE m.is_active AND m.tier IN ('essential', 'premium', 'vip')
          AND NOT EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = m.user_id AND ur.role::text <> 'user')
          AND NOT EXISTS (
            SELECT 1 FROM public.client_program_assignments a
            WHERE a.client_id = m.user_id AND a.status IN ('active', 'scheduled')
          )
        LIMIT 50
      ) r), '[]'::jsonb),
    'expiring_soon', COALESCE((
      SELECT jsonb_agg(row_to_json(r) ORDER BY r.ends_at) FROM (
        SELECT m.user_id, m.tier, m.ends_at, m.billing_period_months, p.full_name, p.phone, p.email
        FROM public.memberships m
        LEFT JOIN public.profiles p ON p.id = m.user_id
        WHERE m.is_active AND m.tier IN ('essential', 'premium', 'vip')
          AND m.ends_at BETWEEN now() AND now() + interval '7 days'
          AND NOT EXISTS (
            SELECT 1 FROM public.admin_inbox_dismissals d
            WHERE d.item_key = 'renewal:' || m.user_id || ':' || to_char(m.ends_at, 'YYYY-MM-DD')
          )
        LIMIT 50
      ) r), '[]'::jsonb),
    'program_reviews', COALESCE((
      SELECT jsonb_agg(row_to_json(r) ORDER BY r.created_at DESC) FROM (
        SELECT v.id, v.client_id AS user_id, v.decision_state, v.reason_summary, v.created_at,
               p.full_name
        FROM public.training_assignment_reviews v
        LEFT JOIN public.profiles p ON p.id = v.client_id
        WHERE NOT COALESCE(v.is_reviewed, false)
          AND v.decision_state IN ('REVIEW_REQUIRED', 'BLOCKED_NO_EXACT_MATCH')
        LIMIT 30
      ) r), '[]'::jsonb)
  );
END;
$$;
REVOKE ALL ON FUNCTION public.admin_get_action_inbox() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_action_inbox() TO authenticated;

COMMIT;
