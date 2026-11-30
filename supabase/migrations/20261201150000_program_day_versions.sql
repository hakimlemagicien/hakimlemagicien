-- Goal programs, phase 3 (owner request 2026-12-01): versions by training days.
--
-- * goal_template_assignments gains `days` (from each version's template) and is keyed by
--   gender × goal × place × level × days, so a cell can hold e.g. 3- and 6-day versions.
-- * _finalize_customer_journey picks the version with the client's chosen days, else the closest below,
--   else the smallest above. Same function as 20261129160000 otherwise (only the ORDER BY is new).
-- * admin_get_goal_mapping returns `days`; admin_set_goal_template replaces one version (by days).
-- * admin_program_create_version: copies an existing version of the same place, renames it after the goal,
--   and turns rest days into sessions (or sessions into rest days) to reach the requested days. The coach
--   then edits the new sessions. admin_program_remove_version archives a version (never the last one).

BEGIN;

ALTER TABLE public.goal_template_assignments ADD COLUMN IF NOT EXISTS days INTEGER;
UPDATE public.goal_template_assignments m
SET days = COALESCE((t.metadata->'template_contract'->'variant'->>'days_per_week')::INT, t.days_per_week)
FROM public.program_templates t
WHERE t.id = m.template_id AND m.days IS NULL;
ALTER TABLE public.goal_template_assignments ALTER COLUMN days SET NOT NULL;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'goal_template_assignments_days_check') THEN
    ALTER TABLE public.goal_template_assignments ADD CONSTRAINT goal_template_assignments_days_check CHECK (days BETWEEN 1 AND 7);
  END IF;
END $$;
ALTER TABLE public.goal_template_assignments DROP CONSTRAINT IF EXISTS goal_template_assignments_pkey;
ALTER TABLE public.goal_template_assignments ADD PRIMARY KEY (gender, goal_id, environment, level, days);

CREATE OR REPLACE FUNCTION public._finalize_customer_journey(p_user_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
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
  v_level TEXT;
  v_level_rank INTEGER;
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
  v_level := lower(COALESCE(v_answers->>'trainingLevel', v_answers->>'training_level',
    v_answers->>'experienceLevel', v_answers->>'experience_level',
    CASE lower(COALESCE(v_answers->>'activityLevel',v_answers->>'activity_level',''))
      WHEN 'high' THEN 'intermediate' WHEN 'veryhigh' THEN 'intermediate'
      WHEN 'athlete' THEN 'intermediate' ELSE 'beginner' END));
  IF v_level NOT IN ('beginner','intermediate','advanced') THEN v_level := 'beginner'; END IF;
  v_level_rank := CASE v_level WHEN 'advanced' THEN 3 WHEN 'intermediate' THEN 2 ELSE 1 END;

  v_goal_key := lower(COALESCE(NULLIF(v_profile_goal,''), v_answers->>'goalId', v_answers->>'goal_id', ''));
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
  -- (gender × quiz goal × place × level × days). No automatic substitute: an unmapped cell waits for the coach.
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
    AND m.level = upper(v_level)
    AND t.is_published IS TRUE AND t.archived_at IS NULL
    AND EXISTS (SELECT 1 FROM public.program_template_weeks w WHERE w.template_id = t.id)
  -- Phase 3 (2026-12-01): a cell may hold several versions by training days. Take the version with the
  -- client's days; otherwise the closest one below; otherwise the smallest above.
  ORDER BY CASE WHEN m.days <= COALESCE(v_requested_days, 0) THEN 0 ELSE 1 END,
           CASE WHEN m.days <= COALESCE(v_requested_days, 0) THEN -m.days ELSE m.days END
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
$$;



CREATE OR REPLACE FUNCTION public.admin_get_goal_mapping()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public._require_admin();
  RETURN jsonb_build_object(
    'cells', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'gender', m.gender, 'goal_id', m.goal_id, 'environment', m.environment, 'level', m.level,
        'days', m.days, 'template_id', m.template_id, 'source', m.source, 'updated_at', m.updated_at))
      FROM public.goal_template_assignments m), '[]'::jsonb),
    'reviews', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'gender', r.gender, 'goal_id', r.goal_id, 'closed', r.closed, 'closed_at', r.closed_at))
      FROM public.goal_review_status r), '[]'::jsonb)
  );
END;
$$;
REVOKE ALL ON FUNCTION public.admin_get_goal_mapping() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_goal_mapping() TO authenticated;

-- Journeys waiting for a template in this goal are retried on the client's next app open.
CREATE OR REPLACE FUNCTION public._retry_waiting_journeys(p_gender TEXT, p_goal_id TEXT)
RETURNS VOID LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE public.client_customer_journeys j SET status = 'preparing', failure_code = NULL
  FROM public.training_profiles tp
  WHERE j.user_id = tp.user_id AND j.status = 'failed' AND j.failure_code = 'awaiting_coach_template'
    AND lower(COALESCE(tp.answers->>'gender', '')) = p_gender
    AND (lower(COALESCE(tp.goal, tp.answers->>'goalId', '')) = p_goal_id
         OR lower(COALESCE(tp.goal, tp.answers->>'goalId', '')) IN ('fat_loss','cut','muscle_gain','bulk','recomp','body_recomposition','fitness','fit'));
$$;
REVOKE ALL ON FUNCTION public._retry_waiting_journeys(TEXT, TEXT) FROM PUBLIC, anon, authenticated;

DROP FUNCTION IF EXISTS public.admin_set_goal_template(TEXT, TEXT, TEXT, TEXT, UUID);
CREATE OR REPLACE FUNCTION public.admin_set_goal_template(
  p_gender TEXT, p_goal_id TEXT, p_environment TEXT, p_level TEXT, p_template_id UUID,
  p_replace_days INTEGER DEFAULT NULL
)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_days INTEGER;
BEGIN
  PERFORM public._require_admin();
  SELECT COALESCE((t.metadata->'template_contract'->'variant'->>'days_per_week')::INT, t.days_per_week) INTO v_days
  FROM public.program_templates t WHERE t.id = p_template_id AND t.is_published AND t.archived_at IS NULL;
  IF v_days IS NULL THEN
    RAISE EXCEPTION 'template_not_published' USING ERRCODE = '22023';
  END IF;
  IF p_environment = 'HOME' AND EXISTS (
    SELECT 1 FROM public.program_templates t WHERE t.id = p_template_id
      AND upper(COALESCE(t.metadata->'template_contract'->'variant'->>'environment', t.metadata->>'training_location', 'HOME')) = 'GYM'
  ) THEN
    RAISE EXCEPTION 'gym_template_for_home' USING ERRCODE = '22023';
  END IF;
  IF p_replace_days IS NOT NULL THEN
    DELETE FROM public.goal_template_assignments
    WHERE gender = p_gender AND goal_id = p_goal_id AND environment = p_environment AND level = p_level
      AND days = p_replace_days;
  END IF;
  INSERT INTO public.goal_template_assignments (gender, goal_id, environment, level, days, template_id, source, updated_by, updated_at)
  VALUES (p_gender, p_goal_id, p_environment, p_level, v_days, p_template_id, 'coach', auth.uid(), now())
  ON CONFLICT (gender, goal_id, environment, level, days) DO UPDATE
    SET template_id = EXCLUDED.template_id, source = 'coach', updated_by = auth.uid(), updated_at = now();
  PERFORM public._retry_waiting_journeys(p_gender, p_goal_id);
END;
$$;
REVOKE ALL ON FUNCTION public.admin_set_goal_template(TEXT, TEXT, TEXT, TEXT, UUID, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_goal_template(TEXT, TEXT, TEXT, TEXT, UUID, INTEGER) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_program_create_version(
  p_gender TEXT, p_goal_id TEXT, p_environment TEXT, p_level TEXT, p_days INTEGER, p_source_template_id UUID,
  p_goal_label TEXT
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_admin UUID;
  v_src public.program_templates%ROWTYPE;
  v_src_env TEXT;
  v_new UUID;
  v_week RECORD;
  v_day RECORD;
  v_new_week UUID;
  v_new_day UUID;
  v_name TEXT;
  v_slug TEXT;
  v_work INT[];
  v_rest INT[];
  v_n INT;
  v_i INT;
  v_target INT;
  v_from INT;
  v_bad INT;
BEGIN
  v_admin := public._require_staff_permission('training.manage');
  IF p_gender NOT IN ('male', 'female') OR p_environment NOT IN ('HOME', 'GYM')
     OR p_level NOT IN ('BEGINNER', 'INTERMEDIATE', 'ADVANCED') OR p_days NOT BETWEEN 2 AND 6 THEN
    RAISE EXCEPTION 'invalid_version' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM public.goal_template_assignments
             WHERE gender = p_gender AND goal_id = p_goal_id AND environment = p_environment
               AND level = p_level AND days = p_days) THEN
    RAISE EXCEPTION 'version_exists' USING ERRCODE = '23505';
  END IF;
  SELECT * INTO v_src FROM public.program_templates
  WHERE id = p_source_template_id AND is_published AND archived_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'program_not_found' USING ERRCODE = 'P0002'; END IF;
  v_src_env := upper(COALESCE(v_src.metadata->'template_contract'->'variant'->>'environment', v_src.metadata->>'training_location', 'GYM'));

  v_name := (CASE p_gender WHEN 'female' THEN 'نساء' ELSE 'رجال' END) || ' · ' || left(btrim(p_goal_label), 40) || ' · '
    || (CASE p_environment WHEN 'HOME' THEN 'منزل' ELSE 'صالة' END) || ' · '
    || (CASE p_level WHEN 'INTERMEDIATE' THEN 'متوسط' WHEN 'ADVANCED' THEN 'متقدم' ELSE 'مبتدئ' END) || ' · '
    || CASE WHEN p_days = 2 THEN 'يومان' ELSE p_days || ' أيام' END;
  v_slug := 'program-' || p_gender || '-' || p_goal_id || '-' || lower(p_environment) || '-' || lower(p_level) || '-' || p_days || 'd';
  IF EXISTS (SELECT 1 FROM public.program_templates WHERE slug = v_slug) THEN
    v_slug := v_slug || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6);
  END IF;

  INSERT INTO public.program_templates (
    slug, name_ar, name_en, description_ar, goal, level, duration_weeks, days_per_week, is_published, version, metadata
  ) VALUES (
    v_slug, v_name, v_src.name_en, v_src.description_ar, v_src.goal, lower(p_level)::public.program_level,
    v_src.duration_weeks, p_days, true, 1,
    jsonb_set(
      jsonb_set(
        jsonb_set((v_src.metadata - 'canonical_sync' - 'phase9_key')
          || jsonb_build_object('program_gender', p_gender, 'program_goal', p_goal_id, 'program_copy_of', v_src.id,
                                'program_copy_of_slug', v_src.slug, 'target_gender', p_gender,
                                'training_location', p_environment, 'version_group_id', gen_random_uuid()::text),
          '{template_contract,variant,days_per_week}', to_jsonb(p_days), true),
        '{template_contract,variant,level}', to_jsonb(p_level), true),
      '{template_contract,variant,environment}', to_jsonb(p_environment), true)
  ) RETURNING id INTO v_new;

  FOR v_week IN SELECT * FROM public.program_template_weeks WHERE template_id = v_src.id ORDER BY week_number LOOP
    INSERT INTO public.program_template_weeks (template_id, week_number, title_ar, notes_ar)
    VALUES (v_new, v_week.week_number, v_week.title_ar, v_week.notes_ar) RETURNING id INTO v_new_week;
    FOR v_day IN SELECT * FROM public.program_template_days WHERE week_id = v_week.id ORDER BY day_number LOOP
      INSERT INTO public.program_template_days (week_id, day_number, day_type, title_ar, muscle_focus, estimated_minutes, estimated_calories)
      VALUES (v_new_week, v_day.day_number, v_day.day_type, v_day.title_ar, v_day.muscle_focus, v_day.estimated_minutes, v_day.estimated_calories)
      RETURNING id INTO v_new_day;
      INSERT INTO public.program_template_exercises (day_id, exercise_id, sort_order, sets, reps_min, reps_max, reps_label,
        rest_seconds, suggested_weight_kg, notes_ar, activity_role)
      SELECT v_new_day, exercise_id, sort_order, sets, reps_min, reps_max, reps_label, rest_seconds, suggested_weight_kg,
             notes_ar, activity_role
      FROM public.program_template_exercises WHERE day_id = v_day.id ORDER BY sort_order;
    END LOOP;

    -- Reach p_days training days in this week.
    SELECT array_agg(d.day_number ORDER BY d.day_number) FILTER (WHERE d.day_type::text <> 'rest'),
           array_agg(d.day_number ORDER BY d.day_number) FILTER (WHERE d.day_type::text = 'rest')
    INTO v_work, v_rest
    FROM public.program_template_days d WHERE d.week_id = v_new_week;
    v_n := COALESCE(cardinality(v_work), 0);
    IF v_n = 0 THEN RAISE EXCEPTION 'source_has_no_sessions' USING ERRCODE = '22023'; END IF;
    IF p_days < v_n THEN
      -- keep the first p_days sessions, the others become rest days
      FOR v_i IN p_days + 1 .. v_n LOOP
        DELETE FROM public.program_template_exercises x USING public.program_template_days d
        WHERE x.day_id = d.id AND d.week_id = v_new_week AND d.day_number = v_work[v_i];
        UPDATE public.program_template_days SET day_type = 'rest', title_ar = 'راحة', muscle_focus = NULL,
          estimated_minutes = NULL, estimated_calories = NULL
        WHERE week_id = v_new_week AND day_number = v_work[v_i];
      END LOOP;
    ELSIF p_days > v_n THEN
      IF p_days - v_n > COALESCE(cardinality(v_rest), 0) THEN
        RAISE EXCEPTION 'not_enough_days_in_week' USING ERRCODE = '22023';
      END IF;
      -- rest days become sessions, copied in turn from the existing sessions (the coach edits them after)
      FOR v_i IN 1 .. p_days - v_n LOOP
        v_target := v_rest[v_i];
        v_from := v_work[((v_i - 1) % v_n) + 1];
        UPDATE public.program_template_days t SET day_type = s.day_type, title_ar = s.title_ar,
          muscle_focus = s.muscle_focus, estimated_minutes = s.estimated_minutes, estimated_calories = s.estimated_calories
        FROM public.program_template_days s
        WHERE t.week_id = v_new_week AND t.day_number = v_target AND s.week_id = v_new_week AND s.day_number = v_from;
        INSERT INTO public.program_template_exercises (day_id, exercise_id, sort_order, sets, reps_min, reps_max, reps_label,
          rest_seconds, suggested_weight_kg, notes_ar, activity_role)
        SELECT t.id, x.exercise_id, x.sort_order, x.sets, x.reps_min, x.reps_max, x.reps_label, x.rest_seconds,
               x.suggested_weight_kg, x.notes_ar, x.activity_role
        FROM public.program_template_days t, public.program_template_days s
        JOIN public.program_template_exercises x ON x.day_id = s.id
        WHERE t.week_id = v_new_week AND t.day_number = v_target AND s.week_id = v_new_week AND s.day_number = v_from;
      END LOOP;
    END IF;
  END LOOP;

  -- A home version never holds a gym-only exercise (e.g. when copied from a gym version).
  IF p_environment = 'HOME' THEN
    SELECT count(*) INTO v_bad
    FROM public.program_template_weeks w JOIN public.program_template_days d ON d.week_id = w.id
    JOIN public.program_template_exercises x ON x.day_id = d.id JOIN public.exercises e ON e.id = x.exercise_id
    WHERE w.template_id = v_new
      AND NOT ('HOME' = ANY (COALESCE(e.location_compatibility, '{}')) OR 'NO_EQUIPMENT' = ANY (COALESCE(e.location_compatibility, '{}')));
    IF v_bad > 0 THEN RAISE EXCEPTION 'gym_only_in_home:%', v_bad USING ERRCODE = '22023'; END IF;
  END IF;

  INSERT INTO public.goal_template_assignments (gender, goal_id, environment, level, days, template_id, source, updated_by, updated_at)
  VALUES (p_gender, p_goal_id, p_environment, p_level, p_days, v_new, 'coach', v_admin, now());
  PERFORM public._retry_waiting_journeys(p_gender, p_goal_id);

  PERFORM public._write_audit_event(v_admin, v_admin, 'program_version_created', jsonb_build_object(
    'template_id', v_new, 'name_ar', v_name, 'source_template_id', v_src.id, 'gender', p_gender, 'goal_id', p_goal_id,
    'environment', p_environment, 'level', p_level, 'days', p_days));
  RETURN jsonb_build_object('id', v_new, 'name_ar', v_name);
END;
$$;
REVOKE ALL ON FUNCTION public.admin_program_create_version(TEXT, TEXT, TEXT, TEXT, INTEGER, UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_program_create_version(TEXT, TEXT, TEXT, TEXT, INTEGER, UUID, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_program_remove_version(
  p_gender TEXT, p_goal_id TEXT, p_environment TEXT, p_level TEXT, p_days INTEGER
)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_admin UUID; v_template UUID;
BEGIN
  v_admin := public._require_staff_permission('training.manage');
  SELECT template_id INTO v_template FROM public.goal_template_assignments
  WHERE gender = p_gender AND goal_id = p_goal_id AND environment = p_environment AND level = p_level AND days = p_days;
  IF v_template IS NULL THEN RAISE EXCEPTION 'version_not_found' USING ERRCODE = 'P0002'; END IF;
  IF (SELECT count(*) FROM public.goal_template_assignments
      WHERE gender = p_gender AND goal_id = p_goal_id AND environment = p_environment AND level = p_level) <= 1 THEN
    RAISE EXCEPTION 'last_version' USING ERRCODE = '22023';
  END IF;
  DELETE FROM public.goal_template_assignments
  WHERE gender = p_gender AND goal_id = p_goal_id AND environment = p_environment AND level = p_level AND days = p_days;
  -- archive the program if no other cell uses it (existing clients keep their own snapshot)
  IF NOT EXISTS (SELECT 1 FROM public.goal_template_assignments WHERE template_id = v_template) THEN
    UPDATE public.program_templates SET archived_at = now(),
      metadata = metadata || jsonb_build_object('archived_by', 'program_remove_version'), updated_at = now()
    WHERE id = v_template;
  END IF;
  PERFORM public._write_audit_event(v_admin, v_admin, 'program_version_removed', jsonb_build_object(
    'template_id', v_template, 'gender', p_gender, 'goal_id', p_goal_id, 'environment', p_environment,
    'level', p_level, 'days', p_days));
END;
$$;
REVOKE ALL ON FUNCTION public.admin_program_remove_version(TEXT, TEXT, TEXT, TEXT, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_program_remove_version(TEXT, TEXT, TEXT, TEXT, INTEGER) TO authenticated;

COMMIT;
