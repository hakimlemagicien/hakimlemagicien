-- Template review + female video upload (owner request 2026-11-29).
--   * admin_set_exercise_variant_video: after uploading exercises/<ID>/female/exercise.mp4 to the
--     exercise-media bucket, mark the FEMALE video READY in exercises.metadata.media_variants.
--     Identity guard: external_id / name_ar / name_en can never change here (same guard as
--     admin_replace_exercise_media). Audited.
--   * admin_get_templates_review: every published template with its contract fields and its exercises
--     (per day) with media status, so the admin can see who gets each template and what is missing.

BEGIN;

CREATE OR REPLACE FUNCTION public.admin_set_exercise_variant_video(
  p_id UUID,
  p_variant TEXT,
  p_path TEXT
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_admin UUID := auth.uid();
  v_ex public.exercises%ROWTYPE;
  v_prev JSONB;
  v_asset JSONB;
BEGIN
  IF v_admin IS NULL OR NOT (public.has_role(v_admin, 'admin') OR public.staff_has_permission(v_admin, 'exercise.content_edit')) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  IF p_variant IS DISTINCT FROM 'FEMALE' THEN
    RAISE EXCEPTION 'invalid_variant' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_ex FROM public.exercises WHERE id = p_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;
  IF btrim(COALESCE(p_path, '')) IS DISTINCT FROM ('exercises/' || v_ex.external_id || '/female/exercise.mp4') THEN
    RAISE EXCEPTION 'invalid_media_path' USING ERRCODE = '22023';
  END IF;

  v_prev := COALESCE(v_ex.metadata->'media_variants'->'FEMALE'->'VIDEO', '{}'::jsonb);
  v_asset := jsonb_build_object(
    'media_type', 'VIDEO',
    'status', 'READY',
    'path', p_path,
    'updated_at', to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'version', COALESCE((v_prev->>'version')::INT, 0) + 1
  );

  UPDATE public.exercises
  SET metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object(
        'media_variants',
        COALESCE(metadata->'media_variants', '{}'::jsonb) || jsonb_build_object(
          'FEMALE',
          COALESCE(metadata->'media_variants'->'FEMALE', '{}'::jsonb) || jsonb_build_object('VIDEO', v_asset)
        )
      )
  WHERE id = p_id
    AND external_id = v_ex.external_id
    AND name_ar = v_ex.name_ar
    AND name_en IS NOT DISTINCT FROM v_ex.name_en;
  IF NOT FOUND THEN RAISE EXCEPTION 'identity_guard_failed' USING ERRCODE = '22023'; END IF;

  PERFORM public._write_audit_event(
    v_admin, v_admin, 'EXERCISE_FEMALE_VIDEO_REPLACED',
    jsonb_build_object('exercise_id', p_id, 'external_id', v_ex.external_id, 'before', v_prev, 'after', v_asset)
  );
  RETURN jsonb_build_object('ok', true, 'external_id', v_ex.external_id, 'female_video', v_asset);
END;
$$;
REVOKE ALL ON FUNCTION public.admin_set_exercise_variant_video(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_exercise_variant_video(UUID, TEXT, TEXT) TO authenticated;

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
      'female_media', (t.metadata->'template_contract'->'media_preference'->>'preferred_media_variant') = 'FEMALE',
      'active_clients', (SELECT count(*) FROM public.client_program_assignments a WHERE a.source_template_id = t.id AND a.status = 'active'),
      'sessions', (
        SELECT jsonb_agg(jsonb_build_object(
          'day', d.day_number, 'title', d.title_ar, 'type', d.day_type,
          'exercises', (
            SELECT jsonb_agg(jsonb_build_object(
              'id', e.id, 'external_id', e.external_id, 'name_ar', e.name_ar,
              'role', x.activity_role, 'sets', x.sets, 'reps', x.reps_label,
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

-- Video queue also reports a FEMALE video uploaded from the admin.
CREATE OR REPLACE FUNCTION public.admin_get_video_queue()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public._require_admin();
  RETURN COALESCE((
    SELECT jsonb_agg(row_to_json(r) ORDER BY r.templates DESC, r.slots DESC, r.external_id)
    FROM (
      SELECT e.id, e.external_id, e.name_ar, e.name_en, e.primary_muscle_canonical AS muscle,
             e.location_compatibility AS locations, e.video_status,
             e.metadata->'media_variants'->'FEMALE'->'VIDEO'->>'status' AS female_video,
             count(DISTINCT w.template_id)::INT AS templates,
             count(*)::INT AS slots,
             bool_or(upper(COALESCE(t.metadata->'template_contract'->>'primary_strategy', '')) = 'GLUTE_FOCUS') AS in_glute,
             (SELECT jsonb_object_agg(k.variant, jsonb_build_object('status', k.status, 'note', k.note, 'updated_at', k.updated_at))
                FROM public.exercise_video_tasks k WHERE k.exercise_id = e.id) AS tasks
      FROM public.program_template_exercises x
      JOIN public.program_template_days d ON d.id = x.day_id
      JOIN public.program_template_weeks w ON w.id = d.week_id
      JOIN public.program_templates t ON t.id = w.template_id AND t.is_published AND t.archived_at IS NULL
      JOIN public.exercises e ON e.id = x.exercise_id
      GROUP BY e.id
    ) r
  ), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.admin_get_video_queue() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_video_queue() TO authenticated;

COMMIT;
