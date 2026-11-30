-- Goal programs, phase 2 (owner request 2026-11-30): edit a program session from «البرامج التدريبية».
--
-- * admin_get_templates_review: also returns reps_min / reps_max / rest_seconds / exercise_id, the
--   exercise's movement role and places, and the template's updated_at (for safe concurrent edits).
-- * admin_get_exercise_choices: the active exercise library, for swap / add pickers.
-- * admin_program_save_day: replaces one session's exercises (every week of the version) after the same
--   checks the integrity test enforces: home versions take home-compatible exercises only, no exercise
--   twice in a session (ramp-up sets and cardio excepted), at least one main exercise, sane numbers.
--   Client programs are snapshots taken at assignment, so a save reaches new clients only.
-- * Data fix: bodyweight-squat activation rows from 20261130180000 got reps 10–12 but kept the
--   «8-10» label clients read; label now matches.

BEGIN;

UPDATE public.program_template_exercises x
SET reps_label = x.reps_min || '-' || x.reps_max, updated_at = now()
FROM public.exercises e
WHERE e.id = x.exercise_id AND e.external_id = 'WU-017'
  AND x.reps_min = 10 AND x.reps_max = 12 AND x.reps_label IS DISTINCT FROM '10-12';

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
    WHERE t.is_published AND t.archived_at IS NULL
  ), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.admin_get_templates_review() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_templates_review() TO authenticated;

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
      'female_video', e.metadata->'media_variants'->'FEMALE'->'VIDEO'->>'status'
    ) ORDER BY e.external_id)
    FROM public.exercises e
    WHERE e.is_active
  ), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.admin_get_exercise_choices() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_exercise_choices() TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_program_save_day(
  p_template_id UUID,
  p_day_number INT,
  p_exercises JSONB,
  p_expected_updated_at TIMESTAMPTZ DEFAULT NULL
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_admin UUID;
  v_t public.program_templates%ROWTYPE;
  v_env TEXT;
  v_item JSONB;
  v_ex public.exercises%ROWTYPE;
  v_role TEXT;
  v_sets INT;
  v_min INT;
  v_max INT;
  v_rest INT;
  v_label TEXT;
  v_seen TEXT[] := '{}';
  v_mains INT := 0;
  v_day RECORD;
  v_i INT;
  v_ok_roles TEXT[] := ARRAY['GENERAL_WARM_UP','TARGETED_DYNAMIC_WARM_UP','EXERCISE_SPECIFIC_RAMP_UP',
                             'MAIN_RESISTANCE','POWER_SKILL_BLOCK','POST_WORKOUT_CARDIO'];
BEGIN
  v_admin := public._require_staff_permission('training.manage');

  SELECT * INTO v_t FROM public.program_templates WHERE id = p_template_id FOR UPDATE;
  IF NOT FOUND OR v_t.archived_at IS NOT NULL THEN
    RAISE EXCEPTION 'program_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF p_expected_updated_at IS NOT NULL AND v_t.updated_at > p_expected_updated_at + interval '1 second' THEN
    RAISE EXCEPTION 'program_changed_elsewhere' USING ERRCODE = '40001';
  END IF;
  IF jsonb_typeof(p_exercises) <> 'array' OR jsonb_array_length(p_exercises) = 0 THEN
    RAISE EXCEPTION 'session_empty' USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(p_exercises) > 20 THEN
    RAISE EXCEPTION 'session_too_long' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.program_template_weeks w JOIN public.program_template_days d ON d.week_id = w.id
    WHERE w.template_id = p_template_id AND d.day_number = p_day_number AND d.day_type::text <> 'rest'
  ) THEN
    RAISE EXCEPTION 'session_not_found' USING ERRCODE = 'P0002';
  END IF;

  v_env := upper(COALESCE(v_t.metadata->'template_contract'->'variant'->>'environment', v_t.metadata->>'training_location', 'GYM'));

  -- Validate every row first; nothing is written unless the whole session passes.
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_exercises) LOOP
    SELECT * INTO v_ex FROM public.exercises WHERE id = (v_item->>'exercise_id')::UUID AND is_active;
    IF NOT FOUND THEN RAISE EXCEPTION 'exercise_not_found' USING ERRCODE = 'P0002'; END IF;
    v_role := COALESCE(NULLIF(v_item->>'activity_role', ''), 'MAIN_RESISTANCE');
    IF NOT (v_role = ANY (v_ok_roles)) THEN RAISE EXCEPTION 'invalid_role:%', v_role USING ERRCODE = '22023'; END IF;
    IF v_env = 'HOME' AND NOT ('HOME' = ANY (COALESCE(v_ex.location_compatibility, '{}'))
                               OR 'NO_EQUIPMENT' = ANY (COALESCE(v_ex.location_compatibility, '{}'))) THEN
      RAISE EXCEPTION 'gym_only_in_home:%', v_ex.external_id USING ERRCODE = '22023';
    END IF;
    IF v_role NOT IN ('EXERCISE_SPECIFIC_RAMP_UP', 'POST_WORKOUT_CARDIO', 'GENERAL_WARM_UP') THEN
      IF v_ex.external_id = ANY (v_seen) THEN
        RAISE EXCEPTION 'duplicate_exercise:%', v_ex.external_id USING ERRCODE = '22023';
      END IF;
      v_seen := v_seen || v_ex.external_id;
    END IF;
    IF v_role = 'MAIN_RESISTANCE' THEN v_mains := v_mains + 1; END IF;
    v_sets := COALESCE((v_item->>'sets')::INT, 1);
    v_min := NULLIF(v_item->>'reps_min', '')::INT;
    v_max := NULLIF(v_item->>'reps_max', '')::INT;
    v_rest := NULLIF(v_item->>'rest_seconds', '')::INT;
    IF v_sets < 1 OR v_sets > 10 THEN RAISE EXCEPTION 'invalid_sets' USING ERRCODE = '22023'; END IF;
    IF (v_min IS NOT NULL AND (v_min < 1 OR v_min > 100)) OR (v_max IS NOT NULL AND (v_max < 1 OR v_max > 100))
       OR (v_min IS NOT NULL AND v_max IS NOT NULL AND v_min > v_max) THEN
      RAISE EXCEPTION 'invalid_reps' USING ERRCODE = '22023';
    END IF;
    IF v_rest IS NOT NULL AND (v_rest < 0 OR v_rest > 600) THEN RAISE EXCEPTION 'invalid_rest' USING ERRCODE = '22023'; END IF;
    IF v_min IS NULL AND NULLIF(btrim(COALESCE(v_item->>'reps_label', '')), '') IS NULL THEN
      RAISE EXCEPTION 'invalid_reps' USING ERRCODE = '22023';
    END IF;
  END LOOP;
  IF v_mains = 0 THEN RAISE EXCEPTION 'no_main_exercise' USING ERRCODE = '22023'; END IF;

  -- Write: the same session in every week of this version.
  FOR v_day IN
    SELECT d.id FROM public.program_template_weeks w JOIN public.program_template_days d ON d.week_id = w.id
    WHERE w.template_id = p_template_id AND d.day_number = p_day_number
  LOOP
    DELETE FROM public.program_template_exercises WHERE day_id = v_day.id;
    v_i := 0;
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_exercises) LOOP
      v_min := NULLIF(v_item->>'reps_min', '')::INT;
      v_max := NULLIF(v_item->>'reps_max', '')::INT;
      v_label := CASE
        WHEN v_min IS NOT NULL AND v_max IS NOT NULL THEN v_min || '-' || v_max
        WHEN v_min IS NOT NULL THEN v_min::text
        ELSE left(btrim(v_item->>'reps_label'), 40) END;
      INSERT INTO public.program_template_exercises (
        day_id, exercise_id, sort_order, sets, reps_min, reps_max, reps_label, rest_seconds,
        suggested_weight_kg, notes_ar, activity_role
      ) VALUES (
        v_day.id, (v_item->>'exercise_id')::UUID, v_i, COALESCE((v_item->>'sets')::INT, 1), v_min, v_max, v_label,
        NULLIF(v_item->>'rest_seconds', '')::INT, NULL, NULLIF(left(btrim(COALESCE(v_item->>'notes_ar', '')), 300), ''),
        COALESCE(NULLIF(v_item->>'activity_role', ''), 'MAIN_RESISTANCE')
      );
      v_i := v_i + 1;
    END LOOP;
  END LOOP;

  UPDATE public.program_templates SET updated_at = now() WHERE id = p_template_id RETURNING * INTO v_t;

  PERFORM public._write_audit_event(v_admin, v_admin, 'program_session_edited', jsonb_build_object(
    'template_id', p_template_id, 'template_name', v_t.name_ar, 'day_number', p_day_number,
    'exercises', (SELECT jsonb_agg(x->>'exercise_id') FROM jsonb_array_elements(p_exercises) x)));

  RETURN jsonb_build_object('updated_at', v_t.updated_at);
END;
$$;
REVOKE ALL ON FUNCTION public.admin_program_save_day(UUID, INT, JSONB, TIMESTAMPTZ) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_program_save_day(UUID, INT, JSONB, TIMESTAMPTZ) TO authenticated;

COMMIT;
