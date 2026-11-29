-- Exercise video production queue (owner request 2026-11-29).
-- The admin «الفيديوهات المطلوبة» page lists every exercise used in published training templates,
-- ranked by how many templates use it, with a production status per variant (standard / female):
-- needed → filming → filmed → uploaded. Whether a real video already exists is decided in the app
-- (bundled media manifest + exercises.video_status), this table only tracks the filming workflow.

BEGIN;

CREATE TABLE IF NOT EXISTS public.exercise_video_tasks (
  exercise_id UUID NOT NULL REFERENCES public.exercises(id) ON DELETE CASCADE,
  variant TEXT NOT NULL CHECK (variant IN ('standard', 'female')),
  status TEXT NOT NULL DEFAULT 'needed' CHECK (status IN ('needed', 'filming', 'filmed', 'uploaded')),
  note TEXT,
  updated_by UUID REFERENCES auth.users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (exercise_id, variant)
);
ALTER TABLE public.exercise_video_tasks ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS exercise_video_tasks_admin_all ON public.exercise_video_tasks;
CREATE POLICY exercise_video_tasks_admin_all ON public.exercise_video_tasks
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- Queue: exercises used in published templates + usage + DB media status + production tasks.
CREATE OR REPLACE FUNCTION public.admin_get_video_queue()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public._require_admin();
  RETURN COALESCE((
    SELECT jsonb_agg(row_to_json(r) ORDER BY r.templates DESC, r.slots DESC, r.external_id)
    FROM (
      SELECT e.id, e.external_id, e.name_ar, e.name_en, e.primary_muscle_canonical AS muscle,
             e.location_compatibility AS locations, e.video_status,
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

CREATE OR REPLACE FUNCTION public.admin_set_video_task(
  p_exercise_id UUID,
  p_variant TEXT,
  p_status TEXT,
  p_note TEXT DEFAULT NULL
)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public._require_admin();
  IF p_variant NOT IN ('standard', 'female') OR p_status NOT IN ('needed', 'filming', 'filmed', 'uploaded') THEN
    RAISE EXCEPTION 'invalid_video_task' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.exercise_video_tasks (exercise_id, variant, status, note, updated_by, updated_at)
  VALUES (p_exercise_id, p_variant, p_status, NULLIF(left(p_note, 500), ''), auth.uid(), now())
  ON CONFLICT (exercise_id, variant) DO UPDATE
    SET status = EXCLUDED.status, note = EXCLUDED.note, updated_by = EXCLUDED.updated_by, updated_at = now();
END;
$$;
REVOKE ALL ON FUNCTION public.admin_set_video_task(UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_video_task(UUID, TEXT, TEXT, TEXT) TO authenticated;

COMMIT;
