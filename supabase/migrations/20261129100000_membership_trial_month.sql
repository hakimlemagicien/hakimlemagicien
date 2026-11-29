-- One-month PLUS trial (owner-approved 2026-11-27/28): $39, PLUS (essential) only, activated
-- manually by the admin after WhatsApp payment. PRO / VIP stay 3 or 6 months.
-- Online checkout (provider_product_map, product_prices, payments) keeps 3/6 until Stripe ships.

BEGIN;

ALTER TABLE public.memberships DROP CONSTRAINT IF EXISTS memberships_billing_period_months_chk;
ALTER TABLE public.memberships
  ADD CONSTRAINT memberships_billing_period_months_chk
  CHECK (billing_period_months IS NULL OR billing_period_months = ANY (ARRAY[1, 3, 6]));

DO $$
DECLARE
  v_def TEXT;
  v_new TEXT;
BEGIN
  v_def := pg_get_functiondef('public.admin_apply_membership_override(uuid,text,smallint,text)'::regprocedure);
  IF v_def LIKE '%trial month%' THEN
    RETURN;
  END IF;
  v_new := replace(
    v_def,
    $s$IF v_tier <> 'free' AND COALESCE(p_billing_period_months, 0) NOT IN (3, 6) THEN$s$,
    $s$-- trial month: 1 month allowed for PLUS (essential) only
  IF v_tier <> 'free' AND NOT (
    COALESCE(p_billing_period_months, 0) IN (3, 6)
    OR (v_tier = 'essential' AND p_billing_period_months = 1)
  ) THEN$s$
  );
  IF v_new = v_def THEN
    RAISE EXCEPTION 'admin_apply_membership_override: period check anchor not found';
  END IF;
  EXECUTE v_new;
END $$;

COMMIT;
