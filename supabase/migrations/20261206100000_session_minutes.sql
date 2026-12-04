-- Session length the client sees (2026-12-06).
--
-- The client card shows program_template_days.estimated_minutes («70 د»), copied into every client snapshot.
-- It was set once when templates were seeded and never followed the coach's edits. The session editor now
-- computes the full session time from its exercises (sets × work + rest, plus moving between exercises) and
-- saves it here after every session save, for every week of that session.

BEGIN;

CREATE OR REPLACE FUNCTION public.admin_program_set_day_minutes(p_template_id UUID, p_day_number INT, p_minutes INT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_admin UUID;
  v_count INT;
BEGIN
  v_admin := public._require_staff_permission('training.manage');
  IF NOT EXISTS (SELECT 1 FROM public.program_templates WHERE id = p_template_id AND archived_at IS NULL) THEN
    RAISE EXCEPTION 'program_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF p_minutes IS NULL OR p_minutes < 1 OR p_minutes > 240 THEN
    RAISE EXCEPTION 'invalid_minutes' USING ERRCODE = '22023';
  END IF;
  UPDATE public.program_template_days d
  SET estimated_minutes = p_minutes
  FROM public.program_template_weeks w
  WHERE d.week_id = w.id AND w.template_id = p_template_id AND d.day_number = p_day_number
    AND d.day_type::text <> 'rest';
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count = 0 THEN RAISE EXCEPTION 'session_not_found' USING ERRCODE = 'P0002'; END IF;
  RETURN jsonb_build_object('ok', true);
END;
$$;
REVOKE ALL ON FUNCTION public.admin_program_set_day_minutes(UUID, INT, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_program_set_day_minutes(UUID, INT, INT) TO authenticated;

COMMIT;
