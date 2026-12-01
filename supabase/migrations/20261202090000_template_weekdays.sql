-- Template weekdays (owner choice 2026-12-01, option 1): the coach sets which day of the week each session of
-- a template falls on (e.g. session 1 Monday, session 2 Wednesday) and these become the client's default days.
--
-- * program_template_days.day_number is the ISO weekday (1 = Monday … 7 = Sunday), already used by the client
--   app's direct mapping. The coach's choice is stored by placing the sessions on those day numbers, and the
--   template is flagged metadata.coach_weekdays = true.
-- * The flag is frozen on each NEW assignment (client_program_assignments.template_weekdays) by a trigger, so
--   every assignment path is covered and existing clients' calendars never move.
-- * Days chosen for one client (coach override / client preference) still win in the app.

ALTER TABLE public.client_program_assignments
  ADD COLUMN IF NOT EXISTS template_weekdays BOOLEAN NOT NULL DEFAULT false;

COMMENT ON COLUMN public.client_program_assignments.template_weekdays IS
  'Frozen at assign from program_templates.metadata.coach_weekdays: the client calendar uses the template day_number weekdays unless the client has their own preferred days.';

CREATE OR REPLACE FUNCTION public._freeze_template_weekdays()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.source_template_id IS NOT NULL AND NOT COALESCE(NEW.template_weekdays, false) THEN
    NEW.template_weekdays := COALESCE((
      SELECT (t.metadata->>'coach_weekdays')::BOOLEAN FROM public.program_templates t WHERE t.id = NEW.source_template_id
    ), false);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_freeze_template_weekdays ON public.client_program_assignments;
CREATE TRIGGER trg_freeze_template_weekdays
  BEFORE INSERT ON public.client_program_assignments
  FOR EACH ROW EXECUTE FUNCTION public._freeze_template_weekdays();

-- Places the sessions of every week, in order, on the given weekdays (ascending ISO day numbers). Session
-- content and titles move with them; extra sessions are removed, missing ones are added empty.
CREATE OR REPLACE FUNCTION public._template_apply_layout(p_template_id UUID, p_layout INT[])
RETURNS VOID LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  v_week RECORD;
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

    CREATE TEMP TABLE IF NOT EXISTS _tpl_move (k INT, xid UUID) ON COMMIT DROP;
    DELETE FROM _tpl_move WHERE true;  -- (pg_safeupdate refuses a DELETE without WHERE from the API)
    FOR v_k IN 1 .. v_n LOOP
      INSERT INTO _tpl_move (k, xid) SELECT v_k, x.id FROM public.program_template_exercises x WHERE x.day_id = v_old_days[v_k];
    END LOOP;

    UPDATE public.program_template_days SET day_type = 'rest', title_ar = 'راحة', muscle_focus = NULL,
      estimated_minutes = NULL, estimated_calories = NULL
    WHERE week_id = v_week.id;

    FOR v_i IN 1 .. cardinality(p_layout) LOOP
      SELECT id INTO v_target FROM public.program_template_days WHERE week_id = v_week.id AND day_number = p_layout[v_i];
      IF v_target IS NULL THEN
        INSERT INTO public.program_template_days (week_id, day_number, day_type, title_ar)
        VALUES (v_week.id, p_layout[v_i], 'workout', 'اليوم ' || v_i) RETURNING id INTO v_target;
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

    DELETE FROM public.program_template_exercises WHERE id IN (SELECT xid FROM _tpl_move WHERE k > cardinality(p_layout));
  END LOOP;

  UPDATE public.program_templates
  SET days_per_week = cardinality(p_layout),
      metadata = jsonb_set(metadata, '{template_contract,variant,days_per_week}', to_jsonb(cardinality(p_layout)), true)
  WHERE id = p_template_id;
END;
$$;

-- The days-count change keeps using the standard layout, through the shared helper.
CREATE OR REPLACE FUNCTION public._template_apply_days(p_template_id UUID, p_days INT)
RETURNS VOID LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  PERFORM public._template_apply_layout(p_template_id, public._template_day_layout(p_days));
END;
$$;

-- Coach sets the weekday of each session (same number of sessions). Allowed on templates used by programs:
-- it reaches new clients only (assignments are snapshots).
CREATE OR REPLACE FUNCTION public.admin_template_set_weekdays(p_template_id UUID, p_weekdays INTEGER[])
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_admin UUID;
  v_sorted INT[];
  v_count INT;
BEGIN
  v_admin := public._require_staff_permission('training.manage');
  IF NOT EXISTS (SELECT 1 FROM public.program_templates WHERE id = p_template_id AND archived_at IS NULL) THEN
    RAISE EXCEPTION 'program_not_found' USING ERRCODE = 'P0002';
  END IF;
  SELECT array_agg(DISTINCT d ORDER BY d) INTO v_sorted FROM unnest(p_weekdays) d;
  IF v_sorted IS NULL OR cardinality(v_sorted) <> cardinality(p_weekdays) OR v_sorted[1] < 1 OR v_sorted[cardinality(v_sorted)] > 7 THEN
    RAISE EXCEPTION 'invalid_weekdays' USING ERRCODE = '22023';
  END IF;
  SELECT count(*) INTO v_count
  FROM public.program_template_days d
  WHERE d.week_id = (SELECT w.id FROM public.program_template_weeks w WHERE w.template_id = p_template_id ORDER BY w.week_number LIMIT 1)
    AND d.day_type::text <> 'rest';
  IF v_count <> cardinality(v_sorted) THEN
    RAISE EXCEPTION 'weekdays_count_mismatch:%', v_count USING ERRCODE = '22023';
  END IF;

  PERFORM public._template_apply_layout(p_template_id, v_sorted);
  UPDATE public.program_templates
  SET metadata = metadata || jsonb_build_object('coach_weekdays', true), updated_at = now()
  WHERE id = p_template_id;

  PERFORM public._write_audit_event(v_admin, v_admin, 'template_weekdays_set', jsonb_build_object(
    'template_id', p_template_id, 'weekdays', to_jsonb(v_sorted)));
  RETURN jsonb_build_object('ok', true, 'weekdays', to_jsonb(v_sorted));
END;
$$;

-- Library templates show their days to the coach, so new ones use them for clients too.
CREATE OR REPLACE FUNCTION public._library_template_coach_weekdays()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF COALESCE((NEW.metadata->>'library_template')::BOOLEAN, false) AND NOT (NEW.metadata ? 'coach_weekdays') THEN
    NEW.metadata := NEW.metadata || jsonb_build_object('coach_weekdays', true);
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_library_template_coach_weekdays ON public.program_templates;
CREATE TRIGGER trg_library_template_coach_weekdays
  BEFORE INSERT ON public.program_templates
  FOR EACH ROW EXECUTE FUNCTION public._library_template_coach_weekdays();

-- Library list: + coach_weekdays.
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
      'coach_weekdays', COALESCE((t.metadata->>'coach_weekdays')::BOOLEAN, false),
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

REVOKE ALL ON FUNCTION public._template_apply_layout(UUID, INT[]), public._freeze_template_weekdays(),
  public._library_template_coach_weekdays() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_template_set_weekdays(UUID, INTEGER[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_template_set_weekdays(UUID, INTEGER[]) TO authenticated, service_role;
