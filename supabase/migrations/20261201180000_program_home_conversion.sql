-- Goal programs, phase 4 (owner request 2026-12-01): fill missing home versions from gym versions.
--
-- * admin_program_create_version(..., p_convert_gym): copying a GYM version into a HOME version replaces
--   every gym-only exercise with the closest home exercise (same group, else muscle, else movement; no
--   pull-up bar / parallel bars) and keeps the result as an unpublished DRAFT with a replacement report.
-- * admin_program_publish_draft: the coach approves → published and mapped to its cell (clients waiting for
--   that cell are retried). admin_program_discard_draft archives it.
-- * admin_get_templates_review also lists drafts (draft, pending_cell, conversion_report).

BEGIN;

DROP FUNCTION IF EXISTS public.admin_program_create_version(TEXT, TEXT, TEXT, TEXT, INTEGER, UUID, TEXT);

CREATE OR REPLACE FUNCTION public.admin_program_create_version(
  p_gender TEXT, p_goal_id TEXT, p_environment TEXT, p_level TEXT, p_days INTEGER, p_source_template_id UUID,
  p_goal_label TEXT, p_convert_gym BOOLEAN DEFAULT false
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
  v_convert BOOLEAN := false;
  v_row RECORD;
  v_rep_id UUID;
  v_rep_ext TEXT;
  v_rep_name TEXT;
  v_report JSONB := '[]'::jsonb;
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
  -- Phase 4: a gym version copied into a home version is converted and kept as a draft for review.
  v_convert := COALESCE(p_convert_gym, false) AND p_environment = 'HOME' AND v_src_env = 'GYM';
  IF v_convert AND EXISTS (
    SELECT 1 FROM public.program_templates t
    WHERE t.archived_at IS NULL AND NOT t.is_published
      AND t.metadata->'pending_cell'->>'gender' = p_gender AND t.metadata->'pending_cell'->>'goal_id' = p_goal_id
      AND t.metadata->'pending_cell'->>'environment' = p_environment AND t.metadata->'pending_cell'->>'level' = p_level
      AND (t.metadata->'pending_cell'->>'days')::INT = p_days
  ) THEN
    RAISE EXCEPTION 'draft_exists' USING ERRCODE = '23505';
  END IF;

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

  IF v_convert THEN
    -- Replace every gym-only exercise with the closest home one. Home kit = bodyweight, dumbbells, band, mat
    -- (no pull-up bar, parallel bars, kettlebell or jump rope). Order: same substitution group, same movement,
    -- a related group (lat pulldown → dumbbell row, RDL → glute bridge, leg extension → squat), same muscle;
    -- then beginner-friendly for beginners, a dumbbell exercise for a loaded one, lower complexity, video.
    -- Common gym exercises have a coach-preferred equivalent tried first. Never a shrug unless the original is one. No exercise twice in a session, except cardio. If nothing fits,
    -- the exercise is removed. Every change is written to the draft's report for the coach.
    FOR v_row IN
      SELECT x.id AS xid, x.day_id, x.activity_role, d.day_number, d.title_ar AS day_title, w.week_number,
             e.id AS ex_id, e.external_id, e.name_ar, e.substitution_group AS sg, e.equipment::text AS eq,
             e.primary_muscle_canonical AS muscle, e.primary_movement_role AS mv,
             CASE e.substitution_group
               WHEN 'VERTICAL_PULL' THEN 'HORIZONTAL_ROW'
               WHEN 'HINGE_POSTERIOR_CHAIN' THEN 'GLUTE_HIP_EXTENSION'
               WHEN 'QUAD_KNEE_EXTENSION' THEN 'SQUAT_PATTERN'
               ELSE NULL END AS related_sg,
             -- coach-preferred home equivalents for common gym exercises (tried first)
             CASE e.external_id
               WHEN 'GL-001' THEN 'GL-002'   -- hip thrust → glute bridge
               WHEN 'BA-023' THEN 'GL-002'   -- Romanian deadlift → glute bridge
               WHEN 'CR-001' THEN 'CR-027'   -- treadmill run → brisk walk
               WHEN 'CR-002' THEN 'CR-027'   -- stationary bike → brisk walk
               WHEN 'CR-026' THEN 'CR-027'   -- treadmill walk → brisk walk
               ELSE NULL END AS preferred,
             (e.substitution_group = 'CONDITIONING'
              OR x.activity_role IN ('POST_WORKOUT_CARDIO', 'GENERAL_WARM_UP')) AS cardio
      FROM public.program_template_weeks w JOIN public.program_template_days d ON d.week_id = w.id
      JOIN public.program_template_exercises x ON x.day_id = d.id JOIN public.exercises e ON e.id = x.exercise_id
      WHERE w.template_id = v_new
        AND NOT ('HOME' = ANY (COALESCE(e.location_compatibility, '{}')) OR 'NO_EQUIPMENT' = ANY (COALESCE(e.location_compatibility, '{}')))
      ORDER BY w.week_number, d.day_number, x.sort_order
    LOOP
      SELECT c.id, c.external_id, c.name_ar INTO v_rep_id, v_rep_ext, v_rep_name
      FROM public.exercises c
      WHERE c.is_active
        AND ('HOME' = ANY (COALESCE(c.location_compatibility, '{}')) OR 'NO_EQUIPMENT' = ANY (COALESCE(c.location_compatibility, '{}')))
        AND COALESCE(c.equipment::text, 'NO_EQUIPMENT') IN ('NO_EQUIPMENT', 'DUMBBELLS', 'RESISTANCE_BAND', 'MAT')
        AND (COALESCE(c.substitution_group, '') <> 'TRAP_ELEVATION' OR v_row.sg = 'TRAP_ELEVATION')
        AND (v_row.cardio OR c.id NOT IN (SELECT exercise_id FROM public.program_template_exercises WHERE day_id = v_row.day_id))
        AND (c.external_id = v_row.preferred OR c.substitution_group = v_row.sg OR c.substitution_group = v_row.related_sg
             OR c.primary_movement_role = v_row.mv OR c.primary_muscle_canonical = v_row.muscle)
      ORDER BY (c.external_id IS NOT DISTINCT FROM v_row.preferred) DESC,
               (c.substitution_group IS NOT DISTINCT FROM v_row.sg) DESC,
               CASE WHEN v_row.cardio THEN CASE COALESCE(c.complexity::text, '') WHEN 'LOW' THEN 0 ELSE 1 END ELSE 0 END,
               (c.primary_movement_role IS NOT DISTINCT FROM v_row.mv) DESC,
               (c.substitution_group IS NOT DISTINCT FROM v_row.related_sg) DESC,
               (c.primary_muscle_canonical IS NOT DISTINCT FROM v_row.muscle) DESC,
               (p_level = 'BEGINNER' AND COALESCE(c.beginner_eligible, false) AND COALESCE(c.complexity::text, '') <> 'HIGH') DESC,
               (COALESCE(v_row.eq, '') NOT IN ('NO_EQUIPMENT', 'MAT', '') AND c.equipment::text = 'DUMBBELLS') DESC,
               CASE COALESCE(c.complexity::text, '') WHEN 'LOW' THEN 0 WHEN 'MODERATE' THEN 1 WHEN 'HIGH' THEN 2 ELSE 1 END,
               (lower(COALESCE(c.video_status::text, '')) = 'ready') DESC,
               c.external_id
      LIMIT 1;
      IF v_rep_id IS NOT NULL THEN
        UPDATE public.program_template_exercises SET exercise_id = v_rep_id WHERE id = v_row.xid;
      ELSE
        DELETE FROM public.program_template_exercises WHERE id = v_row.xid;
      END IF;
      IF v_row.week_number = (SELECT min(week_number) FROM public.program_template_weeks WHERE template_id = v_new) THEN
        v_report := v_report || jsonb_build_object(
          'day', v_row.day_number, 'day_title', v_row.day_title, 'role', v_row.activity_role,
          'from_id', v_row.external_id, 'from_name', v_row.name_ar,
          'to_id', v_rep_ext, 'to_name', v_rep_name);
      END IF;
    END LOOP;
  END IF;

  -- A home version never holds a gym-only exercise (e.g. when copied from a gym version).
  IF p_environment = 'HOME' THEN
    SELECT count(*) INTO v_bad
    FROM public.program_template_weeks w JOIN public.program_template_days d ON d.week_id = w.id
    JOIN public.program_template_exercises x ON x.day_id = d.id JOIN public.exercises e ON e.id = x.exercise_id
    WHERE w.template_id = v_new
      AND NOT ('HOME' = ANY (COALESCE(e.location_compatibility, '{}')) OR 'NO_EQUIPMENT' = ANY (COALESCE(e.location_compatibility, '{}')));
    IF v_bad > 0 THEN RAISE EXCEPTION 'gym_only_in_home:%', v_bad USING ERRCODE = '22023'; END IF;
  END IF;

  IF v_convert THEN
    -- Draft: hidden from clients until the coach approves it (admin_program_publish_draft).
    UPDATE public.program_templates
    SET is_published = false,
        metadata = metadata || jsonb_build_object(
          'pending_cell', jsonb_build_object('gender', p_gender, 'goal_id', p_goal_id, 'environment', p_environment,
                                             'level', p_level, 'days', p_days),
          'conversion_report', v_report)
    WHERE id = v_new;
  ELSE
    INSERT INTO public.goal_template_assignments (gender, goal_id, environment, level, days, template_id, source, updated_by, updated_at)
    VALUES (p_gender, p_goal_id, p_environment, p_level, p_days, v_new, 'coach', v_admin, now());
    PERFORM public._retry_waiting_journeys(p_gender, p_goal_id);
  END IF;

  PERFORM public._write_audit_event(v_admin, v_admin, 'program_version_created', jsonb_build_object(
    'template_id', v_new, 'name_ar', v_name, 'source_template_id', v_src.id, 'gender', p_gender, 'goal_id', p_goal_id,
    'environment', p_environment, 'level', p_level, 'days', p_days, 'converted', v_convert));
  RETURN jsonb_build_object('id', v_new, 'name_ar', v_name, 'draft', v_convert, 'replacements', v_report);
END;
$$;
REVOKE ALL ON FUNCTION public.admin_program_create_version(TEXT, TEXT, TEXT, TEXT, INTEGER, UUID, TEXT, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_program_create_version(TEXT, TEXT, TEXT, TEXT, INTEGER, UUID, TEXT, BOOLEAN) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_get_templates_review()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public._require_admin();
  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'id', t.id,
      'slug', t.slug,
      'name_ar', t.name_ar,
      'description_ar', t.description_ar,
      'strategy', COALESCE(t.metadata->'template_contract'->>'primary_strategy', t.metadata->>'primary_strategy'),
      'environment', upper(COALESCE(t.metadata->'template_contract'->'variant'->>'environment', t.metadata->>'training_location', '')),
      'level', upper(COALESCE(t.metadata->'template_contract'->'variant'->>'level', t.level::text, 'BEGINNER')),
      'days', COALESCE((t.metadata->'template_contract'->'variant'->>'days_per_week')::INT, t.days_per_week),
      'gender', lower(COALESCE(NULLIF(t.metadata->>'target_gender', ''), NULLIF(t.metadata->'template_contract'->>'target_gender', ''), 'all')),
      'weeks', t.duration_weeks,
      'updated_at', t.updated_at,
      'draft', NOT t.is_published,
      'pending_cell', t.metadata->'pending_cell',
      'conversion_report', t.metadata->'conversion_report',
      'female_media', (t.metadata->'template_contract'->'media_preference'->>'preferred_media_variant') = 'FEMALE',
      'active_clients', (SELECT count(*) FROM public.client_program_assignments a WHERE a.source_template_id = t.id AND a.status = 'active'),
      'sessions', (
        SELECT jsonb_agg(jsonb_build_object(
          'day', d.day_number, 'title', d.title_ar, 'type', d.day_type,
          'exercises', (
            SELECT jsonb_agg(jsonb_build_object(
              'id', e.id, 'external_id', e.external_id, 'name_ar', e.name_ar,
              'role', x.activity_role, 'sets', x.sets, 'reps', x.reps_label,
              'reps_min', x.reps_min, 'reps_max', x.reps_max, 'rest_seconds', x.rest_seconds,
              'notes_ar', x.notes_ar,
              'movement', e.primary_movement_role, 'places', e.location_compatibility,
              'video_status', e.video_status,
              'female_video', e.metadata->'media_variants'->'FEMALE'->'VIDEO'->>'status'
            ) ORDER BY x.sort_order)
            FROM public.program_template_exercises x JOIN public.exercises e ON e.id = x.exercise_id
            WHERE x.day_id = d.id
          )
        ) ORDER BY d.day_number)
        FROM public.program_template_weeks w JOIN public.program_template_days d ON d.week_id = w.id
        WHERE w.template_id = t.id AND w.week_number = (SELECT min(w2.week_number) FROM public.program_template_weeks w2 WHERE w2.template_id = t.id)
      )
    ) ORDER BY t.name_ar)
    FROM public.program_templates t
    WHERE t.archived_at IS NULL AND (t.is_published OR t.metadata ? 'pending_cell')
  ), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.admin_get_templates_review() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_templates_review() TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_program_publish_draft(p_template_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_admin UUID; v_t public.program_templates%ROWTYPE; v_cell JSONB; v_bad INT;
BEGIN
  v_admin := public._require_staff_permission('training.manage');
  SELECT * INTO v_t FROM public.program_templates WHERE id = p_template_id AND archived_at IS NULL FOR UPDATE;
  IF NOT FOUND OR NOT (v_t.metadata ? 'pending_cell') THEN
    RAISE EXCEPTION 'draft_not_found' USING ERRCODE = 'P0002';
  END IF;
  v_cell := v_t.metadata->'pending_cell';
  IF EXISTS (SELECT 1 FROM public.goal_template_assignments
             WHERE gender = v_cell->>'gender' AND goal_id = v_cell->>'goal_id' AND environment = v_cell->>'environment'
               AND level = v_cell->>'level' AND days = (v_cell->>'days')::INT) THEN
    RAISE EXCEPTION 'version_exists' USING ERRCODE = '23505';
  END IF;
  IF v_cell->>'environment' = 'HOME' THEN
    SELECT count(*) INTO v_bad
    FROM public.program_template_weeks w JOIN public.program_template_days d ON d.week_id = w.id
    JOIN public.program_template_exercises x ON x.day_id = d.id JOIN public.exercises e ON e.id = x.exercise_id
    WHERE w.template_id = p_template_id
      AND NOT ('HOME' = ANY (COALESCE(e.location_compatibility, '{}')) OR 'NO_EQUIPMENT' = ANY (COALESCE(e.location_compatibility, '{}')));
    IF v_bad > 0 THEN RAISE EXCEPTION 'gym_only_in_home:%', v_bad USING ERRCODE = '22023'; END IF;
  END IF;
  UPDATE public.program_templates
  SET is_published = true, metadata = (metadata - 'pending_cell') || jsonb_build_object('approved_at', now(), 'approved_by', v_admin),
      updated_at = now()
  WHERE id = p_template_id;
  INSERT INTO public.goal_template_assignments (gender, goal_id, environment, level, days, template_id, source, updated_by, updated_at)
  VALUES (v_cell->>'gender', v_cell->>'goal_id', v_cell->>'environment', v_cell->>'level', (v_cell->>'days')::INT,
          p_template_id, 'coach', v_admin, now());
  PERFORM public._retry_waiting_journeys(v_cell->>'gender', v_cell->>'goal_id');
  PERFORM public._write_audit_event(v_admin, v_admin, 'program_draft_published',
    jsonb_build_object('template_id', p_template_id, 'name_ar', v_t.name_ar, 'cell', v_cell));
  RETURN jsonb_build_object('id', p_template_id);
END;
$$;
REVOKE ALL ON FUNCTION public.admin_program_publish_draft(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_program_publish_draft(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_program_discard_draft(p_template_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_admin UUID; v_name TEXT;
BEGIN
  v_admin := public._require_staff_permission('training.manage');
  UPDATE public.program_templates
  SET archived_at = now(), metadata = metadata || jsonb_build_object('archived_by', 'program_draft_discarded'), updated_at = now()
  WHERE id = p_template_id AND archived_at IS NULL AND NOT is_published AND metadata ? 'pending_cell'
  RETURNING name_ar INTO v_name;
  IF v_name IS NULL THEN RAISE EXCEPTION 'draft_not_found' USING ERRCODE = 'P0002'; END IF;
  PERFORM public._write_audit_event(v_admin, v_admin, 'program_draft_discarded',
    jsonb_build_object('template_id', p_template_id, 'name_ar', v_name));
END;
$$;
REVOKE ALL ON FUNCTION public.admin_program_discard_draft(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_program_discard_draft(UUID) TO authenticated;

COMMIT;
