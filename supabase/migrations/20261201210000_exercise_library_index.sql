-- Exercise library redesign (owner request 2026-12-01): one light call that returns the whole library so the
-- phone admin can search, filter (gender, place, muscle, difficulty, equipment, type, missing video) and
-- group instantly without a server round-trip per tap. Read-only; same permission as the media catalog.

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

REVOKE ALL ON FUNCTION public.admin_exercise_library_index() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_exercise_library_index() TO authenticated, service_role;
