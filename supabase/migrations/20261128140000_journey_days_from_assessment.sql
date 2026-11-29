-- Training days chosen in the assessment chat (answers.trainingDaysPerWeek, 2–6) become the
-- journey's preferred days automatically, so the client is not asked again after the
-- preparation window. Level is already read from answers.trainingLevel by
-- `_finalize_customer_journey` (v2).

BEGIN;

CREATE OR REPLACE FUNCTION public.client_get_or_start_customer_journey()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_user UUID := auth.uid();
  v_settings public.product_runtime_settings%ROWTYPE;
  v_profile_created TIMESTAMPTZ;
  v_existing BOOLEAN;
  v_has_assignment BOOLEAN;
  v_journey public.client_customer_journeys%ROWTYPE;
  v_assessed_days INTEGER;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE='42501'; END IF;
  SELECT * INTO v_settings FROM public.product_runtime_settings WHERE singleton=true;
  SELECT created_at INTO v_profile_created FROM public.profiles WHERE id=v_user;
  IF v_profile_created IS NULL THEN RAISE EXCEPTION 'profile_required' USING ERRCODE='22023'; END IF;
  SELECT EXISTS(SELECT 1 FROM public.client_program_assignments WHERE client_id=v_user AND status IN ('active','scheduled')) INTO v_has_assignment;
  v_existing := v_profile_created < v_settings.rollout_started_at OR v_has_assignment;
  INSERT INTO public.client_customer_journeys(user_id,status,preparation_started_at,preparation_ready_at,completed_at,grandfathered)
  VALUES(v_user,CASE WHEN v_existing THEN 'ready' ELSE 'preparing' END,now(),
    CASE WHEN v_existing THEN now() ELSE now()+make_interval(mins=>v_settings.first_app_preparation_minutes) END,
    CASE WHEN v_existing THEN now() ELSE NULL END,v_existing)
  ON CONFLICT(user_id) DO NOTHING;
  SELECT * INTO v_journey FROM public.client_customer_journeys WHERE user_id=v_user FOR UPDATE;
  IF v_journey.preferred_training_days IS NULL THEN
    SELECT CASE WHEN (tp.answers->>'trainingDaysPerWeek') ~ '^[2-6]$'
                THEN (tp.answers->>'trainingDaysPerWeek')::INT END
    INTO v_assessed_days
    FROM public.training_profiles tp WHERE tp.user_id=v_user;
    IF v_assessed_days IS NOT NULL THEN
      UPDATE public.client_customer_journeys
      SET preferred_training_days=v_assessed_days, normalized_training_days=GREATEST(3,v_assessed_days)
      WHERE user_id=v_user;
      SELECT * INTO v_journey FROM public.client_customer_journeys WHERE user_id=v_user FOR UPDATE;
    END IF;
  END IF;
  IF v_has_assignment THEN
    UPDATE public.client_customer_journeys SET status='ready',completed_at=COALESCE(completed_at,now()) WHERE user_id=v_user;
  ELSIF v_journey.status<>'ready' AND now()>=v_journey.preparation_ready_at THEN
    IF v_journey.preferred_training_days IS NOT NULL THEN
      PERFORM public._finalize_customer_journey(v_user);
    ELSE
      UPDATE public.client_customer_journeys SET
        extra_window_ends_at=COALESCE(extra_window_ends_at,preparation_ready_at+make_interval(mins=>v_settings.missing_input_window_minutes)),
        status=CASE WHEN now()<COALESCE(extra_window_ends_at,preparation_ready_at+make_interval(mins=>v_settings.missing_input_window_minutes)) THEN 'needs_training_days' ELSE 'complete_setup' END
      WHERE user_id=v_user;
    END IF;
  END IF;
  UPDATE public.profiles SET first_login_seen_at=COALESCE(first_login_seen_at,now()) WHERE id=v_user;
  RETURN public._customer_journey_json(v_user);
END;
$function$;

COMMIT;
