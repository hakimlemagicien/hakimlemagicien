-- Session name + anatomy image chosen by the coach (2026-12-05).
--
-- The client card used to name every session automatically from its exercises' muscles and pick the anatomy
-- illustration the same way. The coach can now set both per session in «البرامج التدريبية»:
--   * title_ar      — the session name the client sees (empty → «اليوم n», i.e. automatic name).
--   * muscle_focus  — 'coach:<art>' marks a coach-curated session; <art> is one of the anatomy keys below or
--                     'auto' (illustration chosen from the exercises).
-- No new columns: title_ar and muscle_focus are already copied into every client snapshot by all copy paths
-- (assign, versions, clones), so new clients get the coach's choice automatically. Clients only treat
-- title_ar as a custom name when muscle_focus starts with 'coach:' (older templates keep automatic names).

BEGIN;

CREATE OR REPLACE FUNCTION public.admin_program_get_day_look(p_template_id UUID, p_day_number INT)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_day RECORD;
BEGIN
  PERFORM public._require_staff_permission('training.manage');
  SELECT d.title_ar, d.muscle_focus INTO v_day
  FROM public.program_template_weeks w JOIN public.program_template_days d ON d.week_id = w.id
  WHERE w.template_id = p_template_id AND d.day_number = p_day_number AND d.day_type::text <> 'rest'
  ORDER BY w.week_number LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'session_not_found' USING ERRCODE = 'P0002'; END IF;
  RETURN jsonb_build_object(
    'title', CASE WHEN COALESCE(v_day.muscle_focus, '') LIKE 'coach:%'
                   AND v_day.title_ar !~ '^(اليوم|الحصة) *[0-9]+$' THEN v_day.title_ar ELSE NULL END,
    'art', CASE WHEN COALESCE(v_day.muscle_focus, '') LIKE 'coach:%'
                THEN NULLIF(substr(v_day.muscle_focus, 7), 'auto') ELSE NULL END);
END;
$$;
REVOKE ALL ON FUNCTION public.admin_program_get_day_look(UUID, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_program_get_day_look(UUID, INT) TO authenticated;

-- p_title: empty/NULL → automatic name. p_art: NULL/'auto' → automatic illustration.
CREATE OR REPLACE FUNCTION public.admin_program_set_day_look(
  p_template_id UUID,
  p_day_number INT,
  p_title TEXT,
  p_art TEXT
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_admin UUID;
  v_title TEXT := NULLIF(btrim(COALESCE(p_title, '')), '');
  v_art TEXT := COALESCE(NULLIF(btrim(COALESCE(p_art, '')), ''), 'auto');
  v_count INT;
BEGIN
  v_admin := public._require_staff_permission('training.manage');
  IF NOT EXISTS (SELECT 1 FROM public.program_templates WHERE id = p_template_id AND archived_at IS NULL) THEN
    RAISE EXCEPTION 'program_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF v_title IS NOT NULL AND length(v_title) > 40 THEN
    RAISE EXCEPTION 'invalid_day_title' USING ERRCODE = '22023';
  END IF;
  IF v_art NOT IN ('auto', 'chest', 'chest-triceps', 'back', 'back-biceps', 'shoulders', 'arms', 'legs',
                   'glutes', 'upper', 'full-body', 'core') THEN
    RAISE EXCEPTION 'invalid_art' USING ERRCODE = '22023';
  END IF;

  UPDATE public.program_template_days d
  SET title_ar = COALESCE(v_title, 'اليوم ' || p_day_number),
      muscle_focus = 'coach:' || v_art
  FROM public.program_template_weeks w
  WHERE d.week_id = w.id AND w.template_id = p_template_id AND d.day_number = p_day_number
    AND d.day_type::text <> 'rest';
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count = 0 THEN RAISE EXCEPTION 'session_not_found' USING ERRCODE = 'P0002'; END IF;

  UPDATE public.program_templates SET updated_at = now() WHERE id = p_template_id;
  PERFORM public._write_audit_event(v_admin, v_admin, 'program_session_look_changed', jsonb_build_object(
    'template_id', p_template_id, 'day_number', p_day_number, 'title', v_title, 'art', v_art));
  RETURN jsonb_build_object('ok', true);
END;
$$;
REVOKE ALL ON FUNCTION public.admin_program_set_day_look(UUID, INT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_program_set_day_look(UUID, INT, TEXT, TEXT) TO authenticated;

-- Renaming a session from the template library marks it coach-curated so the client shows that name.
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
      UPDATE public.program_template_days d
      SET title_ar = v_title,
          muscle_focus = CASE WHEN COALESCE(d.muscle_focus, '') LIKE 'coach:%' THEN d.muscle_focus ELSE 'coach:auto' END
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

-- The locked (free) program preview also returns muscle_focus so it can show the coach's session name / image.
CREATE OR REPLACE FUNCTION public.client_get_my_training_preview()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_user UUID:=auth.uid(); v_row public.client_program_assignments%ROWTYPE; v_week INTEGER:=1; v_elapsed INTEGER;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
  PERFORM public.activate_due_client_program_assignment(v_user);
  SELECT * INTO v_row FROM public.client_program_assignments WHERE client_id=v_user AND status IN ('active','scheduled')
  ORDER BY CASE status WHEN 'active' THEN 0 ELSE 1 END,assigned_at DESC LIMIT 1;
  IF NOT FOUND THEN RETURN jsonb_build_object('reason','no_program','assignment',NULL,'days','[]'::jsonb); END IF;
  IF v_row.status='scheduled' AND v_row.starts_on>CURRENT_DATE THEN
    RETURN jsonb_build_object('reason','scheduled','assignment',jsonb_build_object('id',v_row.id,'name_ar',v_row.name_ar,'duration_weeks',v_row.duration_weeks,'days_per_week',v_row.days_per_week),'days','[]'::jsonb);
  END IF;
  IF v_row.starts_on IS NOT NULL THEN
    v_elapsed:=CURRENT_DATE-v_row.starts_on;
    v_week:=LEAST(GREATEST((GREATEST(v_elapsed,0)/7)+1,1),COALESCE(v_row.duration_weeks,1));
  END IF;
  RETURN jsonb_build_object('reason','ok','current_week_number',v_week,
    'safety_adjusted',(SELECT count(*) FROM public.client_program_exercises x
      JOIN public.client_program_days d ON d.id=x.day_id
      JOIN public.client_program_weeks w ON w.id=d.week_id
      WHERE w.assignment_id=v_row.id AND x.notes_ar LIKE '%بديل آمن%'),
    'assignment',jsonb_build_object('id',v_row.id,'name_ar',v_row.name_ar,'duration_weeks',v_row.duration_weeks,'days_per_week',v_row.days_per_week),
    'days',COALESCE((SELECT jsonb_agg(jsonb_build_object('day_number',d.day_number,'day_type',d.day_type,'title_ar',d.title_ar,'muscle_focus',d.muscle_focus,'estimated_minutes',d.estimated_minutes,'exercise_count',(SELECT count(*) FROM public.client_program_exercises x WHERE x.day_id=d.id)) ORDER BY d.day_number)
      FROM public.client_program_days d JOIN public.client_program_weeks w ON w.id=d.week_id WHERE w.assignment_id=v_row.id AND w.week_number = public._runtime_source_week(v_row.id, v_week)),'[]'::jsonb));
END;
$function$;

COMMIT;
