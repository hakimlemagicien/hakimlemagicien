-- «طلبات العملاء» on «البرامج التدريبية» (owner request 2026-12-06).
--
-- The coach builds versions on demand: the screen lists what each new client chose in the quiz (gender, goal,
-- place, training days) and groups the choices that have no exact version, so a choice asked by several
-- clients can be created right away. Read-only; staff with training.manage only.

BEGIN;

CREATE OR REPLACE FUNCTION public.admin_program_requests()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public._require_staff_permission('training.manage');
  RETURN COALESCE((
    SELECT jsonb_agg(r ORDER BY r->>'created_at' DESC)
    FROM (
      SELECT jsonb_build_object(
        'user_id', tp.user_id,
        'name', NULLIF(btrim(COALESCE(tp.full_name, '')), ''),
        'created_at', tp.created_at,
        'gender', lower(COALESCE(tp.answers->>'gender', '')),
        'goal_id', lower(COALESCE(NULLIF(tp.answers->>'goalId', ''), tp.goal, '')),
        'environment', upper(COALESCE(tp.answers->>'trainingEnvironment', '')),
        'days', CASE WHEN COALESCE(tp.answers->>'trainingDaysPerWeek', '') ~ '^[0-9]+$'
                     THEN (tp.answers->>'trainingDaysPerWeek')::INT END,
        'status', j.status,
        'template_name', t.name_ar
      ) AS r
      FROM public.training_profiles tp
      LEFT JOIN public.client_customer_journeys j ON j.user_id = tp.user_id
      LEFT JOIN public.program_templates t ON t.id = j.matched_template_id
      WHERE tp.user_id IS NOT NULL
        AND lower(COALESCE(tp.answers->>'gender', '')) IN ('male', 'female')
      ORDER BY tp.created_at DESC
      LIMIT 300
    ) q
  ), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.admin_program_requests() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_program_requests() TO authenticated;

COMMIT;
