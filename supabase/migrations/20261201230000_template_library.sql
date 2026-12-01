-- Template library (owner request 2026-12-01): one place to create, edit and delete training templates.
-- «البرامج التدريبية» then picks a template for each goal × place × level × days with «تغيير».
--
-- Safety rules:
--   * A template reaches clients ONLY through goal_template_assignments (see _finalize_customer_journey), so a
--     library template is invisible to clients until the coach assigns it in «البرامج التدريبية».
--   * Library templates are published only while complete (every training day has a main exercise), so the
--     programs picker never offers an empty template.
--   * A template used by a program cannot be deleted or change its number of days (the coach replaces it in
--     the program first). Client programs are snapshots: editing or deleting a template never changes them.
--   * Delete = archive (archived_at), never a hard delete.

-- ───────────────────────── helpers ─────────────────────────

-- Standard placement of N training days in the 7-day week (rest days between when possible).
CREATE OR REPLACE FUNCTION public._template_day_layout(p_days INT)
RETURNS INT[] LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p_days
    WHEN 1 THEN ARRAY[1]
    WHEN 2 THEN ARRAY[1, 4]
    WHEN 3 THEN ARRAY[1, 3, 5]
    WHEN 4 THEN ARRAY[1, 2, 4, 5]
    WHEN 5 THEN ARRAY[1, 2, 3, 5, 6]
    WHEN 6 THEN ARRAY[1, 2, 3, 4, 5, 6]
    ELSE ARRAY[1, 2, 3, 4, 5, 6, 7]
  END
$$;

-- Complete = at least one training day, and every training day (all weeks) has a main exercise.
CREATE OR REPLACE FUNCTION public._template_is_complete(p_template_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT EXISTS (
           SELECT 1 FROM public.program_template_weeks w JOIN public.program_template_days d ON d.week_id = w.id
           WHERE w.template_id = p_template_id AND d.day_type::text <> 'rest')
     AND NOT EXISTS (
           SELECT 1 FROM public.program_template_weeks w JOIN public.program_template_days d ON d.week_id = w.id
           WHERE w.template_id = p_template_id AND d.day_type::text <> 'rest'
             AND NOT EXISTS (
               SELECT 1 FROM public.program_template_exercises x
               WHERE x.day_id = d.id
                 AND COALESCE(x.activity_role, 'MAIN_RESISTANCE') NOT IN
                     ('GENERAL_WARM_UP', 'TARGETED_DYNAMIC_WARM_UP', 'EXERCISE_SPECIFIC_RAMP_UP', 'POST_WORKOUT_CARDIO')))
$$;

-- Library templates are published exactly while complete. Other templates are left untouched.
CREATE OR REPLACE FUNCTION public.admin_template_refresh(p_template_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_t public.program_templates%ROWTYPE;
  v_ready BOOLEAN;
BEGIN
  PERFORM public._require_staff_permission('training.manage');
  SELECT * INTO v_t FROM public.program_templates WHERE id = p_template_id AND archived_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'program_not_found' USING ERRCODE = 'P0002'; END IF;
  v_ready := public._template_is_complete(p_template_id);
  IF COALESCE((v_t.metadata->>'library_template')::BOOLEAN, false) AND v_t.is_published IS DISTINCT FROM v_ready
     AND NOT EXISTS (SELECT 1 FROM public.goal_template_assignments m WHERE m.template_id = p_template_id) THEN
    UPDATE public.program_templates SET is_published = v_ready WHERE id = p_template_id;
  END IF;
  RETURN jsonb_build_object('ready', v_ready);
END;
$$;

-- ───────────────────────── read ─────────────────────────

CREATE OR REPLACE FUNCTION public.admin_template_library_index()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public._require_staff_permission('training.manage');
  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'id', t.id,
      'slug', t.slug,
      'name_ar', t.name_ar,
      'description_ar', t.description_ar,
      'strategy', COALESCE(t.metadata->'template_contract'->>'primary_strategy', t.metadata->>'primary_strategy'),
      'environment', upper(COALESCE(t.metadata->'template_contract'->'variant'->>'environment', t.metadata->>'training_location', 'GYM')),
      'level', upper(COALESCE(t.metadata->'template_contract'->'variant'->>'level', t.level::text, 'BEGINNER')),
      'days', (SELECT count(*) FROM public.program_template_days d
               WHERE d.week_id = (SELECT w.id FROM public.program_template_weeks w WHERE w.template_id = t.id ORDER BY w.week_number LIMIT 1)
                 AND d.day_type::text <> 'rest'),
      'gender', lower(COALESCE(NULLIF(t.metadata->>'program_gender', ''), NULLIF(t.metadata->>'target_gender', ''),
                               NULLIF(t.metadata->'template_contract'->>'target_gender', ''), 'all')),
      'weeks', t.duration_weeks,
      'updated_at', t.updated_at,
      'created_at', t.created_at,
      'published', t.is_published,
      'library', COALESCE((t.metadata->>'library_template')::BOOLEAN, false),
      'goal_id', COALESCE(t.metadata->>'library_goal_id', t.metadata->>'program_goal'),
      'ready', public._template_is_complete(t.id),
      'female_media', (t.metadata->'template_contract'->'media_preference'->>'preferred_media_variant') = 'FEMALE',
      'active_clients', (SELECT count(*) FROM public.client_program_assignments a WHERE a.source_template_id = t.id AND a.status = 'active'),
      'used_in', COALESCE((
        SELECT jsonb_agg(jsonb_build_object('gender', m.gender, 'goal_id', m.goal_id, 'environment', m.environment,
                                            'level', m.level, 'days', m.days) ORDER BY m.gender, m.goal_id, m.level, m.days)
        FROM public.goal_template_assignments m WHERE m.template_id = t.id), '[]'::jsonb),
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
        WHERE w.template_id = t.id AND d.day_type::text <> 'rest'
          AND w.week_number = (SELECT min(w2.week_number) FROM public.program_template_weeks w2 WHERE w2.template_id = t.id)
      )
    ) ORDER BY t.updated_at DESC)
    FROM public.program_templates t
    WHERE t.archived_at IS NULL
      AND NOT (t.metadata ? 'pending_cell')          -- home-conversion drafts live in «البرامج التدريبية»
      AND EXISTS (SELECT 1 FROM public.program_template_weeks w WHERE w.template_id = t.id)
      AND (t.is_published OR COALESCE((t.metadata->>'library_template')::BOOLEAN, false))
  ), '[]'::jsonb);
END;
$$;

-- ───────────────────────── create ─────────────────────────

DROP FUNCTION IF EXISTS public.admin_template_create(TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT, UUID);  -- earlier draft signature (Staging only)
CREATE OR REPLACE FUNCTION public.admin_template_create(
  p_name_ar TEXT, p_gender TEXT, p_environment TEXT, p_level TEXT, p_days INTEGER, p_strategy TEXT,
  p_source_template_id UUID DEFAULT NULL, p_goal_id TEXT DEFAULT NULL
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_admin UUID;
  v_name TEXT := btrim(COALESCE(p_name_ar, ''));
  v_src public.program_templates%ROWTYPE;
  v_new UUID;
  v_slug TEXT;
  v_meta JSONB;
  v_goal public.program_goal;
  v_week RECORD;
  v_day RECORD;
  v_new_week UUID;
  v_new_day UUID;
  v_layout INT[] := public._template_day_layout(p_days);
  v_bad INT;
  v_i INT;
BEGIN
  v_admin := public._require_staff_permission('training.manage');
  IF v_name = '' OR length(v_name) > 90 THEN RAISE EXCEPTION 'invalid_name' USING ERRCODE = '22023'; END IF;
  IF p_gender NOT IN ('male', 'female') OR p_environment NOT IN ('HOME', 'GYM')
     OR p_level NOT IN ('BEGINNER', 'INTERMEDIATE', 'ADVANCED') OR p_days NOT BETWEEN 1 AND 7 THEN
    RAISE EXCEPTION 'invalid_template' USING ERRCODE = '22023';
  END IF;
  IF p_strategy NOT IN ('FAT_LOSS', 'MUSCLE_GAIN', 'GLUTE_FOCUS', 'BODY_RECOMPOSITION', 'GENERAL_FITNESS',
                        'ATHLETIC_PERFORMANCE', 'STRENGTH') THEN
    RAISE EXCEPTION 'invalid_strategy' USING ERRCODE = '22023';
  END IF;
  v_goal := CASE p_strategy WHEN 'FAT_LOSS' THEN 'cut' WHEN 'MUSCLE_GAIN' THEN 'bulk'
                            WHEN 'BODY_RECOMPOSITION' THEN 'recomp' WHEN 'GLUTE_FOCUS' THEN 'recomp'
                            ELSE 'fitness' END::public.program_goal;

  IF p_source_template_id IS NOT NULL THEN
    SELECT * INTO v_src FROM public.program_templates WHERE id = p_source_template_id AND archived_at IS NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'program_not_found' USING ERRCODE = 'P0002'; END IF;
    IF p_environment = 'HOME' THEN
      SELECT count(DISTINCT e.id) INTO v_bad
      FROM public.program_template_weeks w JOIN public.program_template_days d ON d.week_id = w.id
      JOIN public.program_template_exercises x ON x.day_id = d.id JOIN public.exercises e ON e.id = x.exercise_id
      WHERE w.template_id = v_src.id
        AND NOT ('HOME' = ANY (COALESCE(e.location_compatibility, '{}')) OR 'NO_EQUIPMENT' = ANY (COALESCE(e.location_compatibility, '{}')));
      IF v_bad > 0 THEN RAISE EXCEPTION 'gym_only_in_home:%', v_bad USING ERRCODE = '22023'; END IF;
    END IF;
    v_meta := v_src.metadata - 'canonical_sync' - 'phase9_key' - 'pending_cell' - 'conversion_report'
              - 'program_goal' - 'program_copy_of' - 'program_copy_of_slug' - 'version_group_id';
  ELSE
    v_meta := jsonb_build_object('template_contract', jsonb_build_object(
      'contract_version', 1,
      'activity_roles', jsonb_build_array(
        jsonb_build_object('role', 'GENERAL_WARM_UP', 'required', true, 'prescription_model', 'DURATION'),
        jsonb_build_object('role', 'TARGETED_DYNAMIC_WARM_UP', 'required', false, 'prescription_model', 'DURATION'),
        jsonb_build_object('role', 'MAIN_RESISTANCE', 'required', true, 'prescription_model', 'SETS_REPS_LOAD'),
        jsonb_build_object('role', 'POST_WORKOUT_CARDIO', 'required', false, 'prescription_model', 'DURATION')),
      'progression', jsonb_build_object(
        'compatible_strategies', jsonb_build_array('COACH_MANAGED', 'SMART_PROGRESSION_EXERCISE_LOCKED'),
        'smart_auto_variables', jsonb_build_array('WEIGHT', 'REPS')),
      'eligibility', jsonb_build_object('environment_requirements', jsonb_build_array(p_environment))));
  END IF;

  v_meta := v_meta || jsonb_build_object(
    'library_template', true,
    'created_from', 'TEMPLATE_LIBRARY',
    'program_gender', p_gender,
    'target_gender', p_gender,
    'training_location', p_environment,
    'primary_strategy', p_strategy,
    'template_family', p_strategy,
    'library_source_id', p_source_template_id,
    'library_goal_id', NULLIF(btrim(COALESCE(p_goal_id, '')), ''));
  v_meta := jsonb_set(v_meta, '{template_contract}', COALESCE(v_meta->'template_contract', '{}'::jsonb), true);
  v_meta := jsonb_set(v_meta, '{template_contract,primary_strategy}', to_jsonb(p_strategy), true);
  v_meta := jsonb_set(v_meta, '{template_contract,template_family}', to_jsonb(p_strategy), true);
  v_meta := jsonb_set(v_meta, '{template_contract,variant}', jsonb_build_object(
    'environment', p_environment, 'level', p_level, 'days_per_week', p_days), true);
  v_meta := jsonb_set(v_meta, '{template_contract,media_preference}', jsonb_build_object(
    'preferred_media_variant', CASE p_gender WHEN 'female' THEN 'FEMALE' ELSE 'STANDARD' END,
    'preferred_demonstrator', 'ANY', 'duplicates_exercise_identity', false), true);

  v_slug := 'lib-' || p_gender || '-' || lower(p_environment) || '-' || lower(p_level) || '-' || p_days || 'd-'
            || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);

  INSERT INTO public.program_templates (
    slug, name_ar, name_en, description_ar, goal, level, duration_weeks, days_per_week, is_published, version, metadata
  ) VALUES (
    v_slug, v_name, COALESCE(v_src.name_en, v_name), v_src.description_ar, v_goal, lower(p_level)::public.program_level,
    COALESCE(v_src.duration_weeks, 8), p_days, false, 1, v_meta
  ) RETURNING id INTO v_new;

  IF p_source_template_id IS NOT NULL THEN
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
    END LOOP;
    -- Reach the requested number of days (kept sessions stay in order; extra ones are empty for the coach).
    PERFORM public._template_apply_days(v_new, p_days);
  ELSE
    INSERT INTO public.program_template_weeks (template_id, week_number, title_ar)
    VALUES (v_new, 1, 'الأسبوع 1') RETURNING id INTO v_new_week;
    FOR v_i IN 1 .. 7 LOOP
      INSERT INTO public.program_template_days (week_id, day_number, day_type, title_ar)
      VALUES (v_new_week, v_i,
              CASE WHEN v_i = ANY (v_layout) THEN 'workout' ELSE 'rest' END::public.program_day_type,
              CASE WHEN v_i = ANY (v_layout) THEN 'اليوم ' || array_position(v_layout, v_i) ELSE 'راحة' END);
    END LOOP;
  END IF;

  UPDATE public.program_templates SET is_published = public._template_is_complete(v_new) WHERE id = v_new;

  PERFORM public._write_audit_event(v_admin, v_admin, 'template_library_created', jsonb_build_object(
    'template_id', v_new, 'name_ar', v_name, 'source_template_id', p_source_template_id, 'gender', p_gender,
    'environment', p_environment, 'level', p_level, 'days', p_days, 'strategy', p_strategy));
  RETURN jsonb_build_object('id', v_new);
END;
$$;

-- Re-lays the training days of every week to p_days: existing sessions keep their content and order on the
-- standard layout; missing sessions are added empty («اليوم n»); extra sessions are removed.
CREATE OR REPLACE FUNCTION public._template_apply_days(p_template_id UUID, p_days INT)
RETURNS VOID LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  v_week RECORD;
  v_layout INT[] := public._template_day_layout(p_days);
  v_old_days UUID[];
  v_old_titles TEXT[];
  v_old_focus TEXT[];
  v_old_minutes INT[];
  v_rows UUID[];
  v_target UUID;
  v_n INT;
  v_k INT;
  v_i INT;
BEGIN
  FOR v_week IN SELECT id FROM public.program_template_weeks WHERE template_id = p_template_id LOOP
    SELECT array_agg(d.id ORDER BY d.day_number), array_agg(d.title_ar ORDER BY d.day_number),
           array_agg(d.muscle_focus ORDER BY d.day_number), array_agg(d.estimated_minutes ORDER BY d.day_number)
    INTO v_old_days, v_old_titles, v_old_focus, v_old_minutes
    FROM public.program_template_days d WHERE d.week_id = v_week.id AND d.day_type::text <> 'rest';
    v_n := COALESCE(cardinality(v_old_days), 0);

    -- Exercise rows per old session, captured before anything moves.
    CREATE TEMP TABLE IF NOT EXISTS _tpl_move (k INT, xid UUID) ON COMMIT DROP;
    DELETE FROM _tpl_move WHERE true;  -- (pg_safeupdate refuses a DELETE without WHERE from the API)
    FOR v_k IN 1 .. v_n LOOP
      INSERT INTO _tpl_move (k, xid) SELECT v_k, x.id FROM public.program_template_exercises x WHERE x.day_id = v_old_days[v_k];
    END LOOP;

    -- Every day becomes rest, then the layout is filled in order.
    UPDATE public.program_template_days SET day_type = 'rest', title_ar = 'راحة', muscle_focus = NULL,
      estimated_minutes = NULL, estimated_calories = NULL
    WHERE week_id = v_week.id;

    FOR v_i IN 1 .. cardinality(v_layout) LOOP
      SELECT id INTO v_target FROM public.program_template_days WHERE week_id = v_week.id AND day_number = v_layout[v_i];
      IF v_target IS NULL THEN
        INSERT INTO public.program_template_days (week_id, day_number, day_type, title_ar)
        VALUES (v_week.id, v_layout[v_i], 'workout', 'اليوم ' || v_i) RETURNING id INTO v_target;
      END IF;
      IF v_i <= v_n THEN
        UPDATE public.program_template_days SET day_type = 'workout', title_ar = v_old_titles[v_i],
          muscle_focus = v_old_focus[v_i], estimated_minutes = v_old_minutes[v_i]
        WHERE id = v_target;
        SELECT array_agg(xid) INTO v_rows FROM _tpl_move WHERE k = v_i;
        IF v_rows IS NOT NULL THEN
          UPDATE public.program_template_exercises SET day_id = v_target WHERE id = ANY (v_rows);
        END IF;
      ELSE
        UPDATE public.program_template_days SET day_type = 'workout', title_ar = 'اليوم ' || v_i WHERE id = v_target;
      END IF;
    END LOOP;

    -- Sessions beyond the new count are removed.
    DELETE FROM public.program_template_exercises WHERE id IN (SELECT xid FROM _tpl_move WHERE k > cardinality(v_layout));
  END LOOP;

  UPDATE public.program_templates
  SET days_per_week = p_days,
      metadata = jsonb_set(metadata, '{template_contract,variant,days_per_week}', to_jsonb(p_days), true)
  WHERE id = p_template_id;
END;
$$;

-- ───────────────────────── edit ─────────────────────────

CREATE OR REPLACE FUNCTION public.admin_template_set_days(p_template_id UUID, p_days INTEGER)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_admin UUID;
  v_t public.program_templates%ROWTYPE;
BEGIN
  v_admin := public._require_staff_permission('training.manage');
  IF p_days NOT BETWEEN 1 AND 7 THEN RAISE EXCEPTION 'invalid_template' USING ERRCODE = '22023'; END IF;
  SELECT * INTO v_t FROM public.program_templates WHERE id = p_template_id AND archived_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'program_not_found' USING ERRCODE = 'P0002'; END IF;
  IF EXISTS (SELECT 1 FROM public.goal_template_assignments m WHERE m.template_id = p_template_id) THEN
    RAISE EXCEPTION 'template_in_use' USING ERRCODE = '23503';
  END IF;
  PERFORM public._template_apply_days(p_template_id, p_days);
  UPDATE public.program_templates
  SET is_published = CASE WHEN COALESCE((metadata->>'library_template')::BOOLEAN, false)
                          THEN public._template_is_complete(p_template_id) ELSE is_published END
  WHERE id = p_template_id;
  PERFORM public._write_audit_event(v_admin, v_admin, 'template_library_days_changed', jsonb_build_object(
    'template_id', p_template_id, 'from', v_t.days_per_week, 'to', p_days));
  RETURN jsonb_build_object('ok', true, 'ready', public._template_is_complete(p_template_id));
END;
$$;

-- Rename the template and/or its sessions ({"1": "صدر وترايسبس", ...} by day number, every week).
CREATE OR REPLACE FUNCTION public.admin_template_update(p_template_id UUID, p_name_ar TEXT DEFAULT NULL, p_day_titles JSONB DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_admin UUID;
  v_name TEXT := NULLIF(btrim(COALESCE(p_name_ar, '')), '');
  v_key TEXT;
  v_title TEXT;
BEGIN
  v_admin := public._require_staff_permission('training.manage');
  IF NOT EXISTS (SELECT 1 FROM public.program_templates WHERE id = p_template_id AND archived_at IS NULL) THEN
    RAISE EXCEPTION 'program_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF v_name IS NOT NULL THEN
    IF length(v_name) > 90 THEN RAISE EXCEPTION 'invalid_name' USING ERRCODE = '22023'; END IF;
    UPDATE public.program_templates SET name_ar = v_name WHERE id = p_template_id;
  END IF;
  IF p_day_titles IS NOT NULL AND jsonb_typeof(p_day_titles) = 'object' THEN
    FOR v_key, v_title IN SELECT key, value #>> '{}' FROM jsonb_each(p_day_titles) LOOP
      v_title := NULLIF(btrim(COALESCE(v_title, '')), '');
      IF v_title IS NULL OR length(v_title) > 60 OR v_key !~ '^[1-7]$' THEN
        RAISE EXCEPTION 'invalid_day_title' USING ERRCODE = '22023';
      END IF;
      UPDATE public.program_template_days d SET title_ar = v_title
      FROM public.program_template_weeks w
      WHERE d.week_id = w.id AND w.template_id = p_template_id AND d.day_number = v_key::INT AND d.day_type::text <> 'rest';
    END LOOP;
  END IF;
  UPDATE public.program_templates SET updated_at = now() WHERE id = p_template_id;
  PERFORM public._write_audit_event(v_admin, v_admin, 'template_library_updated', jsonb_build_object(
    'template_id', p_template_id, 'name_ar', v_name, 'day_titles', p_day_titles));
  RETURN jsonb_build_object('ok', true);
END;
$$;

-- ───────────────────────── delete (archive) ─────────────────────────

CREATE OR REPLACE FUNCTION public.admin_template_archive(p_template_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_admin UUID;
  v_used INT;
BEGIN
  v_admin := public._require_staff_permission('training.manage');
  IF NOT EXISTS (SELECT 1 FROM public.program_templates WHERE id = p_template_id AND archived_at IS NULL) THEN
    RAISE EXCEPTION 'program_not_found' USING ERRCODE = 'P0002';
  END IF;
  SELECT count(*) INTO v_used FROM public.goal_template_assignments WHERE template_id = p_template_id;
  IF v_used > 0 THEN RAISE EXCEPTION 'template_in_use:%', v_used USING ERRCODE = '23503'; END IF;
  UPDATE public.program_templates SET archived_at = now(), is_published = false,
    metadata = metadata || jsonb_build_object('archived_by', 'template_library')
  WHERE id = p_template_id;
  PERFORM public._write_audit_event(v_admin, v_admin, 'template_library_archived', jsonb_build_object('template_id', p_template_id));
  RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE ALL ON FUNCTION public._template_day_layout(INT), public._template_is_complete(UUID),
  public._template_apply_days(UUID, INT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_template_library_index(), public.admin_template_refresh(UUID),
  public.admin_template_create(TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT, UUID, TEXT), public.admin_template_set_days(UUID, INTEGER),
  public.admin_template_update(UUID, TEXT, JSONB), public.admin_template_archive(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_template_library_index(), public.admin_template_refresh(UUID),
  public.admin_template_create(TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT, UUID, TEXT), public.admin_template_set_days(UUID, INTEGER),
  public.admin_template_update(UUID, TEXT, JSONB), public.admin_template_archive(UUID) TO authenticated, service_role;

-- Exercise picker inside the session editor: type (warm-up / strength / cardio / mobility), muscle group and
-- difficulty so the coach can filter (owner request 2026-12-01). Same rows as before, extra fields only.
CREATE OR REPLACE FUNCTION public.admin_get_exercise_choices()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public._require_staff_permission('training.manage');
  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'id', e.id, 'external_id', e.external_id, 'name_ar', e.name_ar,
      'movement', e.primary_movement_role, 'group', e.substitution_group,
      'muscle', e.primary_muscle_canonical, 'equipment', e.equipment,
      'places', e.location_compatibility, 'beginner', e.beginner_eligible,
      'timed', COALESCE(e.supports_timed_prescription, false) OR e.prescription_mode IN ('DURATION', 'INTERVAL'),
      'video_status', e.video_status,
      'female_video', e.metadata->'media_variants'->'FEMALE'->'VIDEO'->>'status',
      -- warm-up / cardio / mobility groups decide the type even where exercise_type was left at «strength»
      'type', CASE g.code WHEN 'warm_up' THEN 'warmup' WHEN 'cardio' THEN 'cardio' WHEN 'mobility' THEN 'mobility' ELSE e.exercise_type::text END,
      'difficulty', e.difficulty::text,
      'muscle_code', g.code,
      'muscle_name_ar', g.name_ar
    ) ORDER BY e.external_id)
    FROM public.exercises e
    LEFT JOIN public.exercise_muscle_groups g ON g.id = e.muscle_group_id
    WHERE e.is_active
  ), '[]'::jsonb);
END;
$$;
