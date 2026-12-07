-- Automatic activation + nutrition fixes (owner request 2026-12-07).
--
-- 1) _finalize_customer_journey: Training V2 canonical goal ids (MUSCLE_GROWTH, GLUTE_GROWTH, ...) are
--    mapped to quiz goal ids; they used to stop activation with "missing_profile_goal".
-- 2) client_get_or_start_customer_journey: a «ready» client with no active program is assigned again
--    automatically (it used to wait for the coach).
-- 3) client_log_nutrition_meal: the eaten-today counter uses the meal planned for the logged cycle day
--    (scaled portion) instead of the day-1 slot row.
-- 4) Allergen matching tolerates name variants (peanut/peanuts, almond/tree_nuts, wheat/gluten, ...);
--    the client form saved «peanut» while meals use «peanuts», so the match silently failed.
-- 5) Backfill: every client without an active program gets one now; stored allergens are normalised.
-- Function bodies are the current Production definitions (identical on Staging) with only these changes.

BEGIN;

CREATE OR REPLACE FUNCTION public._allergen_key(p_value text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE lower(btrim(COALESCE(p_value, '')))
    WHEN 'peanut' THEN 'peanuts'
    WHEN 'tree_nut' THEN 'tree_nuts' WHEN 'tree_nut_almond' THEN 'tree_nuts' WHEN 'nuts' THEN 'tree_nuts' WHEN 'almond' THEN 'tree_nuts'
    WHEN 'wheat' THEN 'gluten' WHEN 'oats_gluten_cross_contact' THEN 'gluten'
    WHEN 'dairy' THEN 'milk' WHEN 'lactose' THEN 'milk'
    WHEN 'eggs' THEN 'egg'
    ELSE lower(btrim(COALESCE(p_value, ''))) END
$$;

CREATE OR REPLACE FUNCTION public._allergen_overlap(p_left text[], p_right text[])
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM unnest(COALESCE(p_left, '{}')) AS l(val)
    JOIN unnest(COALESCE(p_right, '{}')) AS r(val)
      ON public._allergen_key(l.val) = public._allergen_key(r.val)
     AND btrim(l.val) <> ''
  );
$function$;

CREATE OR REPLACE FUNCTION public._finalize_customer_journey(p_user_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_journey public.client_customer_journeys%ROWTYPE;
  v_answers JSONB := '{}'::jsonb;
  v_profile_goal TEXT;
  v_training_type TEXT;
  v_location_pref TEXT;
  v_gender TEXT;
  v_goal TEXT;
  v_goal_key TEXT;
  v_strategy TEXT;
  v_related TEXT[];
  v_env TEXT;
  v_injuries TEXT[];
  v_template_id UUID;
  v_assignment_id UUID;
  v_has_managed_rules BOOLEAN := false;
  v_requested_days INTEGER;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext(p_user_id::text));
  SELECT * INTO v_journey FROM public.client_customer_journeys WHERE user_id = p_user_id FOR UPDATE;
  IF NOT FOUND OR v_journey.status = 'ready' OR v_journey.preferred_training_days IS NULL THEN RETURN; END IF;

  SELECT id INTO v_assignment_id FROM public.client_program_assignments
  WHERE client_id = p_user_id AND status IN ('active','scheduled')
  ORDER BY CASE status WHEN 'active' THEN 0 ELSE 1 END, assigned_at DESC LIMIT 1;
  IF v_assignment_id IS NOT NULL THEN
    UPDATE public.client_customer_journeys SET status='ready', assignment_id=v_assignment_id,
      completed_at=COALESCE(completed_at,now()), failure_code=NULL WHERE user_id=p_user_id;
    RETURN;
  END IF;

  SELECT tp.goal, tp.training_type, tp.location_preference, COALESCE(tp.answers, '{}'::jsonb)
  INTO v_profile_goal, v_training_type, v_location_pref, v_answers
  FROM public.training_profiles tp WHERE tp.user_id = p_user_id;

  v_gender := lower(COALESCE(v_answers->>'gender',''));

  v_goal_key := lower(COALESCE(NULLIF(v_profile_goal,''), v_answers->>'goalId', v_answers->>'goal_id', ''));
  -- Training V2 canonical ids (e.g. MUSCLE_GROWTH) → quiz goal ids (2026-12-07: they blocked activation).
  v_goal_key := CASE v_goal_key
    WHEN 'muscle_growth' THEN 'muscle' WHEN 'glute_growth' THEN 'glutes' WHEN 'slim_toned_waist' THEN 'waist'
    WHEN 'toned_arms_upper_body' THEN 'tone' WHEN 'feminine_balanced_body' THEN 'body'
    WHEN 'fitness_energy' THEN CASE WHEN lower(COALESCE(v_answers->>'gender','')) = 'female' THEN 'fit' ELSE 'fitness' END
    WHEN 'athletic_physique' THEN 'athletic'
    WHEN 'body_reshape' THEN CASE WHEN lower(COALESCE(v_answers->>'gender','')) = 'female' THEN 'body' ELSE 'shape' END
    WHEN 'healthy_weight_gain' THEN 'gain'
    WHEN 'posture_toned_back' THEN CASE WHEN lower(COALESCE(v_answers->>'gender','')) = 'female' THEN 'fit' ELSE 'fitness' END
    ELSE v_goal_key END;
  -- Legacy bucket (admin automation rules are keyed by it).
  v_goal := CASE v_goal_key
    WHEN 'fat' THEN 'cut' WHEN 'waist' THEN 'cut' WHEN 'cut' THEN 'cut' WHEN 'fat_loss' THEN 'cut'
    WHEN 'muscle' THEN 'bulk' WHEN 'gain' THEN 'bulk' WHEN 'muscle_gain' THEN 'bulk'
    WHEN 'glutes' THEN 'bulk' WHEN 'tone' THEN 'bulk' WHEN 'bulk' THEN 'bulk'
    WHEN 'recomp' THEN 'recomp' WHEN 'body_recomposition' THEN 'recomp'
    WHEN 'fitness' THEN 'fitness' WHEN 'fit' THEN 'fitness' WHEN 'athletic' THEN 'fitness'
    WHEN 'shape' THEN 'fitness' WHEN 'body' THEN 'fitness' ELSE NULL END;
  -- Primary training strategy (template contract identity).
  v_strategy := CASE v_goal_key
    WHEN 'fat' THEN 'FAT_LOSS' WHEN 'fat_loss' THEN 'FAT_LOSS' WHEN 'cut' THEN 'FAT_LOSS'
    WHEN 'muscle' THEN 'MUSCLE_GAIN' WHEN 'gain' THEN 'MUSCLE_GAIN' WHEN 'muscle_gain' THEN 'MUSCLE_GAIN' WHEN 'bulk' THEN 'MUSCLE_GAIN'
    WHEN 'fitness' THEN 'GENERAL_FITNESS' WHEN 'fit' THEN 'GENERAL_FITNESS'
    WHEN 'athletic' THEN 'ATHLETIC_PERFORMANCE'
    WHEN 'shape' THEN 'BODY_RECOMPOSITION' WHEN 'body' THEN 'BODY_RECOMPOSITION'
    WHEN 'waist' THEN 'BODY_RECOMPOSITION' WHEN 'tone' THEN 'BODY_RECOMPOSITION'
    WHEN 'recomp' THEN 'BODY_RECOMPOSITION' WHEN 'body_recomposition' THEN 'BODY_RECOMPOSITION'
    WHEN 'glutes' THEN 'GLUTE_FOCUS'
    ELSE NULL END;
  v_related := CASE v_strategy
    WHEN 'GLUTE_FOCUS' THEN ARRAY['BODY_RECOMPOSITION','GENERAL_FITNESS']
    WHEN 'BODY_RECOMPOSITION' THEN ARRAY['FAT_LOSS','GENERAL_FITNESS']
    WHEN 'FAT_LOSS' THEN ARRAY['BODY_RECOMPOSITION','GENERAL_FITNESS']
    WHEN 'MUSCLE_GAIN' THEN ARRAY['BODY_RECOMPOSITION','STRENGTH']
    WHEN 'ATHLETIC_PERFORMANCE' THEN ARRAY['GENERAL_FITNESS']
    WHEN 'GENERAL_FITNESS' THEN ARRAY['BODY_RECOMPOSITION']
    ELSE ARRAY[]::TEXT[] END;

  v_env := upper(COALESCE(NULLIF(v_answers->>'trainingEnvironment',''), NULLIF(v_answers->>'trainingType',''),
    NULLIF(v_training_type,''), NULLIF(v_location_pref,''), ''));
  v_env := CASE WHEN v_env IN ('HOME','HOUSE','MANZIL') THEN 'HOME' WHEN v_env IN ('GYM','CLUB') THEN 'GYM' ELSE 'HOME' END;

  SELECT COALESCE(array_agg(lower(x)), '{}') INTO v_injuries
  FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(v_answers->'injuryIds')='array' THEN v_answers->'injuryIds' ELSE '[]'::jsonb END) x
  WHERE lower(x) NOT IN ('none','');

  IF v_gender NOT IN ('male','female') OR v_goal IS NULL OR v_strategy IS NULL THEN
    UPDATE public.client_customer_journeys SET status='complete_setup',
      failure_code=CASE WHEN v_gender NOT IN ('male','female') THEN 'missing_profile_gender' ELSE 'missing_profile_goal' END
    WHERE user_id=p_user_id;
    RETURN;
  END IF;

  v_requested_days := COALESCE(v_journey.preferred_training_days, v_journey.normalized_training_days);

  -- Coach mode (2026-11-29): the template comes ONLY from the coach's goal mapping
  -- (gender × quiz goal × place × days — no level since 2026-12-04). No automatic substitute: an unmapped cell waits for the coach.
  SELECT m.template_id INTO v_template_id
  FROM public.goal_template_assignments m
  JOIN public.program_templates t ON t.id = m.template_id
  WHERE m.gender = v_gender
    -- legacy goal keys → quiz goal ids
    AND m.goal_id = CASE v_goal_key
      WHEN 'fat_loss' THEN 'fat' WHEN 'cut' THEN 'fat'
      WHEN 'muscle_gain' THEN 'muscle' WHEN 'bulk' THEN 'muscle'
      WHEN 'recomp' THEN CASE WHEN v_gender = 'female' THEN 'body' ELSE 'shape' END
      WHEN 'body_recomposition' THEN CASE WHEN v_gender = 'female' THEN 'body' ELSE 'shape' END
      WHEN 'fitness' THEN CASE WHEN v_gender = 'female' THEN 'fit' ELSE 'fitness' END
      WHEN 'fit' THEN CASE WHEN v_gender = 'male' THEN 'fitness' ELSE 'fit' END
      ELSE v_goal_key END
    AND m.environment = v_env
    AND t.is_published IS TRUE AND t.archived_at IS NULL
    AND EXISTS (SELECT 1 FROM public.program_template_weeks w WHERE w.template_id = t.id)
  -- Phase 3 (2026-12-01): a cell may hold several versions by training days. Take the version with the
  -- client's days; otherwise the closest one below; otherwise the smallest above.
  ORDER BY CASE WHEN m.days <= COALESCE(v_requested_days, 0) THEN 0 ELSE 1 END,
           CASE WHEN m.days <= COALESCE(v_requested_days, 0) THEN -m.days ELSE m.days END,
           m.level
  LIMIT 1;

  IF v_template_id IS NULL THEN
    UPDATE public.client_customer_journeys SET status='failed', failure_code='awaiting_coach_template'
    WHERE user_id=p_user_id;
    RETURN;
  END IF;

  PERFORM public.client_auto_assign_program_template(v_template_id, CURRENT_DATE, false);
  SELECT id INTO v_assignment_id FROM public.client_program_assignments
  WHERE client_id=p_user_id AND status='active' ORDER BY assigned_at DESC LIMIT 1;

  IF v_assignment_id IS NOT NULL THEN
    PERFORM public._apply_assignment_safety(v_assignment_id, v_injuries, v_env);
  END IF;

  UPDATE public.client_customer_journeys SET status='ready', matched_template_id=v_template_id,
    assignment_id=v_assignment_id, completed_at=now(), failure_code=NULL WHERE user_id=p_user_id;
END;
$function$;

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
  ELSIF v_journey.status='ready' THEN
    -- 2026-12-07: «ready» without an active program (ended, removed or never created) used to stay empty until
    -- the coach acted. Re-run the automatic goal × place × days assignment; without training days the app asks.
    IF v_journey.preferred_training_days IS NOT NULL THEN
      UPDATE public.client_customer_journeys SET status='preparing', failure_code=NULL WHERE user_id=v_user;
      PERFORM public._finalize_customer_journey(v_user);
    ELSE
      UPDATE public.client_customer_journeys SET status='needs_training_days', failure_code=NULL,
        extra_window_ends_at=now()+make_interval(mins=>v_settings.missing_input_window_minutes)
      WHERE user_id=v_user;
    END IF;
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

CREATE OR REPLACE FUNCTION public.client_log_nutrition_meal(p_slot_id uuid, p_status text, p_session_date date DEFAULT CURRENT_DATE, p_consumed_servings numeric DEFAULT NULL::numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_user UUID := auth.uid();
  v_slot public.client_nutrition_slots%ROWTYPE;
  v_assignment public.client_nutrition_assignments%ROWTYPE;
  v_planned NUMERIC;
  v_consumed NUMERIC;
  v_macros JSONB;
  v_cycle JSONB;
  v_day_slot JSONB;
  v_day_servings NUMERIC;
  v_fraction NUMERIC;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  IF p_status NOT IN ('completed', 'skipped', 'partial', 'swapped') THEN
    RAISE EXCEPTION 'invalid_assignment_status' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_slot FROM public.client_nutrition_slots WHERE id = p_slot_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'invalid_slot' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_assignment FROM public.client_nutrition_assignments WHERE id = v_slot.assignment_id;
  IF v_assignment.client_id IS DISTINCT FROM v_user OR v_assignment.status <> 'active' THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  v_planned := COALESCE(v_slot.planned_servings, v_slot.servings, 1);
  v_consumed := CASE
    WHEN p_status = 'completed' THEN v_planned
    WHEN p_status = 'skipped' THEN 0
    WHEN p_status = 'partial' THEN COALESCE(p_consumed_servings, 0)
    ELSE 0
  END;

  IF p_status = 'partial' AND (v_consumed <= 0 OR v_consumed >= v_planned) THEN
    RAISE EXCEPTION 'invalid_servings' USING ERRCODE = '22023';
  END IF;

  -- 2026-12-07: the slot rows hold day 1 of the 7-day plan. Count the meal actually planned for the logged
  -- day (same cycle-day rule as the app), at the client's scaled portion; fall back to the slot row.
  v_cycle := v_assignment.resolved_snapshot->'seven_day_cycle';
  IF jsonb_typeof(v_cycle) = 'array' AND jsonb_array_length(v_cycle) > 0 AND v_assignment.starts_on IS NOT NULL THEN
    SELECT s INTO v_day_slot
    FROM jsonb_array_elements(v_cycle -> (mod(GREATEST(0, p_session_date - v_assignment.starts_on::date), jsonb_array_length(v_cycle)))::int -> 'slots') s
    WHERE s->>'slot_key' = v_slot.slot_key
    LIMIT 1;
  END IF;
  v_fraction := CASE WHEN v_planned > 0 THEN v_consumed / v_planned ELSE 0 END;
  IF v_day_slot IS NOT NULL AND (v_day_slot->'meal_snapshot'->>'calories') IS NOT NULL THEN
    v_day_servings := COALESCE((v_day_slot->>'planned_servings')::numeric, (v_day_slot->>'servings')::numeric, 1);
    v_macros := jsonb_build_object(
      'calories', round(((v_day_slot->'meal_snapshot'->>'calories')::numeric * v_day_servings * v_fraction)::numeric, 0),
      'protein_g', round((COALESCE((v_day_slot->'meal_snapshot'->>'protein_g')::numeric, 0) * v_day_servings * v_fraction)::numeric, 1),
      'carbs_g', round((COALESCE((v_day_slot->'meal_snapshot'->>'carbs_g')::numeric, 0) * v_day_servings * v_fraction)::numeric, 1),
      'fat_g', round((COALESCE((v_day_slot->'meal_snapshot'->>'fat_g')::numeric, 0) * v_day_servings * v_fraction)::numeric, 1)
    );
  ELSE
    v_macros := jsonb_build_object(
      'calories', round((v_slot.calories * v_consumed)::numeric, 0),
      'protein_g', round((v_slot.protein_g * v_consumed)::numeric, 1),
      'carbs_g', round((v_slot.carbs_g * v_consumed)::numeric, 1),
      'fat_g', round((v_slot.fat_g * v_consumed)::numeric, 1)
    );
  END IF;

  INSERT INTO public.client_nutrition_meal_logs (
    user_id, assignment_id, slot_id, slot_key, source_external_id, session_date,
    status, planned_servings, consumed_servings, macros_consumed, consumption_state
  ) VALUES (
    v_user, v_assignment.id, v_slot.id, v_slot.slot_key, v_slot.source_external_id,
    COALESCE(p_session_date, CURRENT_DATE), p_status,
    v_planned, v_consumed, v_macros, 'LOGGED'
  )
  ON CONFLICT (user_id, session_date, slot_key)
  DO UPDATE SET
    status = EXCLUDED.status,
    assignment_id = EXCLUDED.assignment_id,
    slot_id = EXCLUDED.slot_id,
    source_external_id = EXCLUDED.source_external_id,
    planned_servings = EXCLUDED.planned_servings,
    consumed_servings = EXCLUDED.consumed_servings,
    macros_consumed = EXCLUDED.macros_consumed,
    consumption_state = 'LOGGED',
    updated_at = now();

  INSERT INTO public.client_nutrition_consumption_events (
    user_id, assignment_id, slot_id, slot_key, session_date,
    event_type, status, planned_servings, consumed_servings,
    source_external_id, macros_consumed
  ) VALUES (
    v_user, v_assignment.id, v_slot.id, v_slot.slot_key, COALESCE(p_session_date, CURRENT_DATE),
    'logged',
    upper(p_status),
    v_planned, v_consumed,
    v_slot.source_external_id, v_macros
  );

  RETURN jsonb_build_object('ok', true, 'macros_consumed', v_macros);
END;
$function$;

-- Normalise stored allergens (client form used «peanut»).
UPDATE public.client_nutrition_profiles
   SET known_allergens = ARRAY(SELECT DISTINCT public._allergen_key(a) FROM unnest(known_allergens) a WHERE btrim(a) <> '')
 WHERE known_allergens IS NOT NULL
   AND EXISTS (SELECT 1 FROM unnest(known_allergens) a WHERE public._allergen_key(a) <> lower(btrim(a)));
UPDATE public.client_nutrition_assignments
   SET watch_allergens = ARRAY(SELECT DISTINCT public._allergen_key(a) FROM unnest(watch_allergens) a WHERE btrim(a) <> '')
 WHERE watch_allergens IS NOT NULL
   AND EXISTS (SELECT 1 FROM unnest(watch_allergens) a WHERE public._allergen_key(a) <> lower(btrim(a)));

-- Backfill: every client with a journey and no active/scheduled program gets the automatic assignment now.
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT j.user_id FROM public.client_customer_journeys j
    WHERE j.preferred_training_days IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM public.client_program_assignments a
                      WHERE a.client_id = j.user_id AND a.status IN ('active','scheduled'))
  LOOP
    PERFORM set_config('request.jwt.claims', json_build_object('sub', r.user_id, 'role', 'authenticated')::text, true);
    UPDATE public.client_customer_journeys SET status = 'preparing', failure_code = NULL WHERE user_id = r.user_id;
    PERFORM public._finalize_customer_journey(r.user_id);
  END LOOP;
  PERFORM set_config('request.jwt.claims', '', true);
END $$;

COMMIT;
