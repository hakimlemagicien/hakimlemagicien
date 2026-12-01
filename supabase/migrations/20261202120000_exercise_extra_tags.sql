-- Extra types and muscles per exercise (owner request 2026-12-01): e.g. «الهرولة في المكان» is a warm-up that is
-- also used in cardio sessions. The PRIMARY muscle group and type stay single (the program engine reads them);
-- the extras live in metadata.also_types / metadata.also_muscles and only widen the admin filters.

CREATE OR REPLACE FUNCTION public.admin_set_exercise_tags(p_id UUID, p_types TEXT[], p_muscles TEXT[])
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_admin UUID := auth.uid();
  v_types TEXT[];
  v_muscles TEXT[];
BEGIN
  IF v_admin IS NULL OR NOT (public.has_role(v_admin, 'admin') OR public.staff_has_permission(v_admin, 'exercise.content_edit')) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.exercises WHERE id = p_id) THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  SELECT COALESCE(array_agg(DISTINCT t ORDER BY t), '{}') INTO v_types
  FROM unnest(COALESCE(p_types, '{}')) t WHERE t IN ('warmup', 'strength', 'cardio', 'mobility');
  SELECT COALESCE(array_agg(DISTINCT m ORDER BY m), '{}') INTO v_muscles
  FROM unnest(COALESCE(p_muscles, '{}')) m WHERE m IN (SELECT code FROM public.exercise_muscle_groups);
  UPDATE public.exercises
  SET metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object('also_types', to_jsonb(v_types), 'also_muscles', to_jsonb(v_muscles))
  WHERE id = p_id;
  PERFORM public._write_audit_event(v_admin, v_admin, 'exercise_tags_set', jsonb_build_object(
    'exercise_id', p_id, 'also_types', to_jsonb(v_types), 'also_muscles', to_jsonb(v_muscles)));
  RETURN jsonb_build_object('ok', true, 'also_types', to_jsonb(v_types), 'also_muscles', to_jsonb(v_muscles));
END;
$$;
REVOKE ALL ON FUNCTION public.admin_set_exercise_tags(UUID, TEXT[], TEXT[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_exercise_tags(UUID, TEXT[], TEXT[]) TO authenticated, service_role;

-- Library and picker return the extras.
CREATE OR REPLACE FUNCTION public.admin_exercise_library_index()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_result JSONB;
BEGIN
  IF NOT public._exercise_media_admin_allowed(v_actor) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  WITH usage AS (
    SELECT pte.exercise_id,
           count(DISTINCT t.id) AS programs,
           count(DISTINCT t.id) FILTER (
             WHERE t.metadata#>>'{template_contract,media_preference,preferred_media_variant}' = 'FEMALE'
           ) AS female_programs
    FROM public.program_template_exercises pte
    JOIN public.program_template_days d ON d.id = pte.day_id
    JOIN public.program_template_weeks w ON w.id = d.week_id
    JOIN public.program_templates t ON t.id = w.template_id
    WHERE t.is_published = true
    GROUP BY pte.exercise_id
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', e.id,
    'external_id', e.external_id,
    'name_ar', e.name_ar,
    'name_en', e.name_en,
    'muscle_group_id', e.muscle_group_id,
    'muscle_code', g.code,
    'muscle_name_ar', g.name_ar,
    -- warm-up / cardio / mobility groups decide the type even where exercise_type was left at «strength»
    'exercise_type', CASE g.code WHEN 'warm_up' THEN 'warmup' WHEN 'cardio' THEN 'cardio' WHEN 'mobility' THEN 'mobility' ELSE e.exercise_type::text END,
    'difficulty', e.difficulty::text,
    'equipment', e.equipment,
    'required_equipment', COALESCE(to_jsonb(e.required_equipment), '[]'::jsonb),
    'location_compatibility', COALESCE(to_jsonb(e.location_compatibility), '[]'::jsonb),
    'is_active', e.is_active,
    'video_status', e.video_status::text,
    'video_path', e.video_path,
    'thumbnail_path', e.thumbnail_path,
    'female_video_status', e.metadata#>>'{media_variants,FEMALE,VIDEO,status}',
    'female_video_path', e.metadata#>>'{media_variants,FEMALE,VIDEO,path}',
    'media_variants', COALESCE(e.metadata->'media_variants', '{}'::jsonb),
    'also_types', COALESCE(e.metadata->'also_types', '[]'::jsonb),
    'also_muscles', COALESCE(e.metadata->'also_muscles', '[]'::jsonb),
    'programs', COALESCE(u.programs, 0),
    'female_programs', COALESCE(u.female_programs, 0),
    'updated_at', e.updated_at
  ) ORDER BY e.sort_order, e.external_id), '[]'::jsonb)
  INTO v_result
  FROM public.exercises e
  JOIN public.exercise_muscle_groups g ON g.id = e.muscle_group_id
  LEFT JOIN usage u ON u.exercise_id = e.id;

  RETURN v_result;
END;
$$;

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
      'muscle_name_ar', g.name_ar,
      'also_types', COALESCE(e.metadata->'also_types', '[]'::jsonb),
      'also_muscles', COALESCE(e.metadata->'also_muscles', '[]'::jsonb)
    ) ORDER BY e.external_id)
    FROM public.exercises e
    LEFT JOIN public.exercise_muscle_groups g ON g.id = e.muscle_group_id
    WHERE e.is_active
  ), '[]'::jsonb);
END;
$$;
