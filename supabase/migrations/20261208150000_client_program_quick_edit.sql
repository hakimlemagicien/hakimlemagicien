-- Quick per-client program edit (owner request 2026-12-08).
--
-- Replace or remove ONE exercise in ONE client's current program, in place:
--   * touches only client_program_exercises rows of that client's assignment
--     (the source template and every other client stay unchanged)
--   * no draft, no new assignment version, starts_on and progress untouched
--   * workout_set_logs keep their own exercise_id, so the client's history stays correct
--   * every change is written to audit_events
--
-- Scope: 'this' = only the chosen row; 'all' = every occurrence of the same exercise
-- in that assignment (e.g. the same exercise on every week's leg day).

CREATE OR REPLACE FUNCTION public.admin_client_exercise_alternatives(
  p_client_exercise_id UUID,
  p_limit INT DEFAULT 12
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.client_program_exercises%ROWTYPE;
  v_ex public.exercises%ROWTYPE;
  v_stem TEXT;
  v_is_strength BOOLEAN;
BEGIN
  PERFORM public._require_staff_permission('training.manage');

  SELECT * INTO v_row FROM public.client_program_exercises WHERE id = p_client_exercise_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;
  SELECT * INTO v_ex FROM public.exercises WHERE id = v_row.exercise_id;
  -- First word of the name: «ديدليفت تقليدي» → «ديدليفت» (half the library is not classified yet).
  v_stem := NULLIF(split_part(btrim(v_row.exercise_name_ar), ' ', 1), '');
  IF char_length(COALESCE(v_stem, '')) < 3 THEN v_stem := NULL; END IF;
  v_is_strength := COALESCE(v_ex.exercise_type::text, 'strength') = 'strength'
    AND COALESCE(v_ex.primary_movement_role, '') NOT IN ('MOBILITY', 'WARMUP');

  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'id', e.id, 'name_ar', e.name_ar, 'name_en', e.name_en, 'external_id', e.external_id,
      'equipment', e.equipment, 'primary_muscle', e.primary_muscle,
      'thumbnail_path', e.thumbnail_path, 'has_video', e.video_path IS NOT NULL,
      'match', CASE x.rank WHEN 0 THEN 'same_group' WHEN 1 THEN 'same_name' WHEN 2 THEN 'same_pattern_muscle' WHEN 3 THEN 'same_pattern' WHEN 4 THEN 'same_muscle' ELSE 'same_area' END
    ) ORDER BY x.rank, e.sort_order, e.name_ar)
    FROM (
      SELECT e2.id,
        CASE
          WHEN v_ex.substitution_group IS NOT NULL AND e2.substitution_group = v_ex.substitution_group THEN 0
          WHEN v_stem IS NOT NULL AND e2.name_ar LIKE v_stem || '%' AND (CASE
                 WHEN v_ex.primary_muscle_canonical IS NOT NULL AND e2.primary_muscle_canonical IS NOT NULL
                   THEN e2.primary_muscle_canonical = v_ex.primary_muscle_canonical
                 WHEN v_ex.muscle_group_id IS NOT NULL AND e2.muscle_group_id IS NOT NULL
                   THEN e2.muscle_group_id = v_ex.muscle_group_id
                 ELSE false
               END) THEN 1
          WHEN v_ex.primary_movement_role IS NOT NULL AND e2.primary_movement_role = v_ex.primary_movement_role
               AND e2.primary_muscle_canonical IS NOT DISTINCT FROM v_ex.primary_muscle_canonical THEN 2
          WHEN v_ex.primary_movement_role IS NOT NULL AND e2.primary_movement_role = v_ex.primary_movement_role THEN 3
          WHEN v_ex.primary_muscle_canonical IS NOT NULL AND e2.primary_muscle_canonical = v_ex.primary_muscle_canonical THEN 4
          ELSE 5
        END AS rank
      FROM public.exercises e2
      WHERE e2.is_active
        AND e2.id IS DISTINCT FROM v_row.exercise_id
        -- strength stays strength, mobility stays mobility; no stretches/warm-ups for a strength exercise
        AND (v_ex.exercise_type IS NULL OR e2.exercise_type = v_ex.exercise_type)
        AND (NOT v_is_strength OR COALESCE(e2.primary_movement_role, '') NOT IN ('MOBILITY', 'WARMUP'))
        AND (
          (v_stem IS NOT NULL AND e2.name_ar LIKE v_stem || '%' AND (CASE
                 WHEN v_ex.primary_muscle_canonical IS NOT NULL AND e2.primary_muscle_canonical IS NOT NULL
                   THEN e2.primary_muscle_canonical = v_ex.primary_muscle_canonical
                 WHEN v_ex.muscle_group_id IS NOT NULL AND e2.muscle_group_id IS NOT NULL
                   THEN e2.muscle_group_id = v_ex.muscle_group_id
                 ELSE false
               END))
          OR (v_ex.substitution_group IS NOT NULL AND e2.substitution_group = v_ex.substitution_group)
          OR (v_ex.primary_movement_role IS NOT NULL AND e2.primary_movement_role = v_ex.primary_movement_role)
          OR (v_ex.primary_muscle_canonical IS NOT NULL AND e2.primary_muscle_canonical = v_ex.primary_muscle_canonical)
          OR (v_ex.muscle_group_id IS NOT NULL AND e2.muscle_group_id = v_ex.muscle_group_id)
        )
      ORDER BY rank, e2.sort_order
      LIMIT LEAST(GREATEST(COALESCE(p_limit, 12), 1), 40)
    ) x
    JOIN public.exercises e ON e.id = x.id
  ), '[]'::jsonb);
END;
$$;
GRANT EXECUTE ON FUNCTION public.admin_client_exercise_alternatives(UUID, INT) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_client_program_quick_edit(
  p_client_exercise_id UUID,
  p_action TEXT,
  p_new_exercise_id UUID DEFAULT NULL,
  p_scope TEXT DEFAULT 'this',
  p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin UUID;
  v_row public.client_program_exercises%ROWTYPE;
  v_assignment public.client_program_assignments%ROWTYPE;
  v_new public.exercises%ROWTYPE;
  v_action TEXT := lower(btrim(COALESCE(p_action, '')));
  v_scope TEXT := lower(btrim(COALESCE(p_scope, 'this')));
  v_reason TEXT := NULLIF(btrim(COALESCE(p_reason, '')), '');
  v_ids UUID[];
  v_empty_days TEXT[];
  v_count INT;
BEGIN
  v_admin := public._require_staff_permission('training.manage');

  IF v_action NOT IN ('replace', 'remove') THEN
    RAISE EXCEPTION 'invalid_action' USING ERRCODE = '22023';
  END IF;
  IF v_scope NOT IN ('this', 'all') THEN
    RAISE EXCEPTION 'invalid_scope' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_row FROM public.client_program_exercises WHERE id = p_client_exercise_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;

  SELECT a.* INTO v_assignment
  FROM public.client_program_days d
  JOIN public.client_program_weeks w ON w.id = d.week_id
  JOIN public.client_program_assignments a ON a.id = w.assignment_id
  WHERE d.id = v_row.day_id
  FOR UPDATE OF a;

  IF v_assignment.status NOT IN ('active', 'scheduled', 'draft') THEN
    RAISE EXCEPTION 'assignment_not_editable' USING ERRCODE = '55000';
  END IF;

  -- Rows affected: this one, or every occurrence of the same exercise in this assignment.
  SELECT array_agg(x.id) INTO v_ids
  FROM public.client_program_exercises x
  JOIN public.client_program_days d ON d.id = x.day_id
  JOIN public.client_program_weeks w ON w.id = d.week_id
  WHERE w.assignment_id = v_assignment.id
    AND (
      x.id = v_row.id
      OR (v_scope = 'all' AND (
        (v_row.exercise_id IS NOT NULL AND x.exercise_id = v_row.exercise_id)
        OR (v_row.exercise_id IS NULL AND x.exercise_external_id = v_row.exercise_external_id)
      ))
    );
  v_count := COALESCE(array_length(v_ids, 1), 0);

  IF v_action = 'replace' THEN
    SELECT * INTO v_new FROM public.exercises WHERE id = p_new_exercise_id AND is_active;
    IF NOT FOUND THEN RAISE EXCEPTION 'exercise_required' USING ERRCODE = '22023'; END IF;
    IF v_new.id = v_row.exercise_id THEN RAISE EXCEPTION 'same_exercise' USING ERRCODE = '22023'; END IF;

    -- Sets, reps, rest and order stay as prescribed; only the exercise changes.
    UPDATE public.client_program_exercises SET
      exercise_id = v_new.id,
      exercise_external_id = v_new.external_id,
      exercise_name_ar = v_new.name_ar,
      exercise_name_en = v_new.name_en,
      updated_at = now()
    WHERE id = ANY (v_ids);
  ELSE
    -- Never leave a workout day without exercises.
    SELECT array_agg(DISTINCT COALESCE(d.title_ar, 'يوم ' || d.day_number)) INTO v_empty_days
    FROM public.client_program_days d
    JOIN public.client_program_weeks w ON w.id = d.week_id
    WHERE w.assignment_id = v_assignment.id
      AND EXISTS (SELECT 1 FROM public.client_program_exercises x WHERE x.day_id = d.id AND x.id = ANY (v_ids))
      AND NOT EXISTS (SELECT 1 FROM public.client_program_exercises x WHERE x.day_id = d.id AND NOT (x.id = ANY (v_ids)));
    IF v_empty_days IS NOT NULL THEN
      RAISE EXCEPTION 'day_would_be_empty' USING ERRCODE = '55000',
        DETAIL = array_to_string(v_empty_days, '، ');
    END IF;

    DELETE FROM public.client_program_exercises WHERE id = ANY (v_ids);
  END IF;

  UPDATE public.client_program_assignments SET updated_at = now() WHERE id = v_assignment.id;

  PERFORM public._write_audit_event(
    v_admin,
    v_assignment.client_id,
    CASE v_action WHEN 'replace' THEN 'client_program_exercise_quick_replaced' ELSE 'client_program_exercise_quick_removed' END,
    jsonb_build_object(
      'assignment_id', v_assignment.id,
      'assignment_status', v_assignment.status,
      'scope', v_scope,
      'rows', v_count,
      'client_exercise_ids', to_jsonb(v_ids),
      'old_exercise_id', v_row.exercise_id,
      'old_exercise_name', v_row.exercise_name_ar,
      'new_exercise_id', v_new.id,
      'new_exercise_name', v_new.name_ar,
      'reason', v_reason
    )
  );

  RETURN jsonb_build_object(
    'ok', true,
    'action', v_action,
    'rows', v_count,
    'assignment', public._assignment_tree(v_assignment.id)
  );
END;
$$;
GRANT EXECUTE ON FUNCTION public.admin_client_program_quick_edit(UUID, TEXT, UUID, TEXT, TEXT) TO authenticated;
