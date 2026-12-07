-- 2026-12-07: VIP (and any tier whose daily_swap_limit is JSON null = unlimited) got
-- 'meal_swap_not_allowed' on every meal swap: `v_ent->'nutrition'->'daily_swap_limit' IS NULL`
-- is false for a JSON null value, so the limit fell to 0. Body copied from Production
-- (md5 60454e665108bc6d9b81f2d22515dc68, same on Staging) with only that check changed.

BEGIN;

CREATE OR REPLACE FUNCTION public.record_nutrition_meal_swap(p_from_meal_id uuid DEFAULT NULL::uuid, p_to_meal_id uuid DEFAULT NULL::uuid, p_swap_date date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_user UUID := auth.uid();
  v_ent JSONB;
  v_limit INT;
  v_used INT;
  v_day DATE := COALESCE(p_swap_date, public._utc_membership_day());
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'unauthenticated' USING ERRCODE = '42501';
  END IF;

  v_ent := public.get_my_entitlements();
  IF COALESCE((v_ent->'nutrition'->>'full_day')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'nutrition_not_entitled' USING ERRCODE = '42501';
  END IF;

  -- JSON null (VIP/PREMIUM) means unlimited; '->' returns jsonb 'null', not SQL NULL.
  IF COALESCE(jsonb_typeof(v_ent->'nutrition'->'daily_swap_limit'), 'null') = 'null' THEN
    INSERT INTO public.nutrition_meal_swaps (user_id, swap_date, from_meal_id, to_meal_id)
    VALUES (v_user, v_day, p_from_meal_id, p_to_meal_id);
    RETURN jsonb_build_object('ok', true, 'unlimited', true, 'swap_date', v_day);
  END IF;

  v_limit := COALESCE((v_ent->'nutrition'->>'daily_swap_limit')::int, 0);
  IF v_limit <= 0 THEN
    RAISE EXCEPTION 'meal_swap_not_allowed' USING ERRCODE = '42501';
  END IF;

  SELECT count(*) INTO v_used
  FROM public.nutrition_meal_swaps
  WHERE user_id = v_user AND swap_date = v_day;

  IF v_used >= v_limit THEN
    RAISE EXCEPTION 'daily_meal_swap_limit_reached' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.nutrition_meal_swaps (user_id, swap_date, from_meal_id, to_meal_id)
  VALUES (v_user, v_day, p_from_meal_id, p_to_meal_id);

  RETURN jsonb_build_object(
    'ok', true,
    'swap_date', v_day,
    'swaps_used_today', v_used + 1,
    'swaps_remaining_today', GREATEST(0, v_limit - v_used - 1)
  );
END;
$function$;

COMMIT;
