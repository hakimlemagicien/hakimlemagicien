-- A finished library template joins its goal by itself (owner request 2026-12-06).
--
-- The coach builds «رجال · بناء العضلات · صالة · 3 أيام» in «مكتبة القوالب» and fills every session. Until now it
-- stayed «غير مستخدم»: it reached clients only after a manual «تغيير» in «البرامج التدريبية», and an empty goal
-- had no «تغيير» button at all.
--
-- Now, as soon as a library template is complete (every training day has a main exercise), it is linked to the
-- goal chosen when it was created, for its place and number of days — but only when that slot is empty.
-- A slot the coach already filled is never replaced; the coach changes it with «تغيير» as before.
-- The level mirror trigger copies the link to the three levels; waiting clients are retried.

BEGIN;

CREATE OR REPLACE FUNCTION public._template_auto_link_goal(p_template_id UUID)
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_t public.program_templates%ROWTYPE;
  v_gender TEXT;
  v_goal TEXT;
  v_env TEXT;
  v_days INT;
BEGIN
  SELECT * INTO v_t FROM public.program_templates WHERE id = p_template_id AND archived_at IS NULL;
  IF NOT FOUND OR NOT COALESCE((v_t.metadata->>'library_template')::BOOLEAN, false) OR NOT v_t.is_published
     OR NOT public._template_is_complete(p_template_id) THEN
    RETURN false;
  END IF;
  v_gender := lower(COALESCE(v_t.metadata->>'program_gender', v_t.metadata->>'target_gender', ''));
  v_goal := NULLIF(btrim(COALESCE(v_t.metadata->>'library_goal_id', '')), '');
  v_env := upper(COALESCE(v_t.metadata->'template_contract'->'variant'->>'environment', v_t.metadata->>'training_location', ''));
  v_days := COALESCE((v_t.metadata->'template_contract'->'variant'->>'days_per_week')::INT, v_t.days_per_week);
  IF v_gender NOT IN ('male', 'female') OR v_goal IS NULL OR v_env NOT IN ('HOME', 'GYM') OR v_days IS NULL THEN
    RETURN false;
  END IF;
  -- already linked somewhere, or this slot is taken: leave the coach's choices alone
  IF EXISTS (SELECT 1 FROM public.goal_template_assignments WHERE template_id = p_template_id)
     OR EXISTS (SELECT 1 FROM public.goal_template_assignments
                WHERE gender = v_gender AND goal_id = v_goal AND environment = v_env AND days = v_days) THEN
    RETURN false;
  END IF;
  INSERT INTO public.goal_template_assignments (gender, goal_id, environment, level, days, template_id, source, updated_by, updated_at)
  VALUES (v_gender, v_goal, v_env, 'BEGINNER', v_days, p_template_id, 'coach', auth.uid(), now())
  ON CONFLICT DO NOTHING;
  PERFORM public._retry_waiting_journeys(v_gender, v_goal);
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public._template_auto_link_goal(UUID) FROM PUBLIC, anon, authenticated;

-- Same as before, plus the automatic link; returns «linked» so the screen can say so.
CREATE OR REPLACE FUNCTION public.admin_template_refresh(p_template_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_t public.program_templates%ROWTYPE;
  v_ready BOOLEAN;
  v_linked BOOLEAN := false;
BEGIN
  PERFORM public._require_staff_permission('training.manage');
  SELECT * INTO v_t FROM public.program_templates WHERE id = p_template_id AND archived_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'program_not_found' USING ERRCODE = 'P0002'; END IF;
  v_ready := public._template_is_complete(p_template_id);
  IF COALESCE((v_t.metadata->>'library_template')::BOOLEAN, false) AND v_t.is_published IS DISTINCT FROM v_ready
     AND NOT EXISTS (SELECT 1 FROM public.goal_template_assignments m WHERE m.template_id = p_template_id) THEN
    UPDATE public.program_templates SET is_published = v_ready WHERE id = p_template_id;
  END IF;
  IF v_ready THEN v_linked := public._template_auto_link_goal(p_template_id); END IF;
  RETURN jsonb_build_object('ready', v_ready, 'linked', v_linked);
END;
$$;
REVOKE ALL ON FUNCTION public.admin_template_refresh(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_template_refresh(UUID) TO authenticated, service_role;

-- Templates already finished before this change (e.g. the first «رجال · بناء العضلات · صالة · 3 أيام»).
SELECT public._template_auto_link_goal(t.id)
FROM public.program_templates t
WHERE t.archived_at IS NULL AND COALESCE((t.metadata->>'library_template')::BOOLEAN, false) AND t.is_published
ORDER BY t.created_at;

COMMIT;
