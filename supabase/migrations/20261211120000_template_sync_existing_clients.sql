-- Push a template session edit to clients who already have the program (owner request 2026-12-11).
--
-- Until now a template edit reached new clients only: every client keeps a frozen copy
-- (client_program_weeks/days/exercises). After saving a session in «البرامج التدريبية» the owner now
-- chooses «للجدد فقط» (nothing else changes) or «الجميع» (pick which current clients get the update).
--
--   admin_program_sync_candidates(template, day)  → the clients on this template + flags (read only)
--   admin_program_sync_clients(template, day, …)  → copies that ONE session to the ticked clients, all or nothing
--
-- Safety rules (all checked again on the server, not only in the UI):
--   * only the saved session (day_number) changes; other sessions — and the coach's per-client edits on
--     them — stay as they are
--   * weeks, day numbers, start date, current week, template_version and logged sets are never touched, so
--     no session can show twice in a week and the client's progress stays where it was
--   * an exercise kept in the session is updated in place (same row id), so its set history stays linked;
--     workout_set_logs keep their own exercise_id for removed exercises
--   * a client training that session right now (IN_PROGRESS today) cannot be updated until they finish
--   * gender (one-way owner rule, 2026-12-11): a man never gets women's media or a women's template.
--     A women's template is refused for any client who is not a woman (male or gender unknown), and a
--     man whose program uses women's media is refused. Women MAY get men's templates and exercises.
--     The assignment's frozen preferred_media_variant is not changed
--   * clients the coach edited individually on this session (quick edit, draft edit, safety alternative)
--     need p_confirm_overwrite_custom = true
--   * one audit event for the batch (who, when, template version, updated, kept) + one per updated client

BEGIN;

-- What the coach changed by hand on one assignment, per session.
--   day_numbers: sessions with a known edit; unknown_day: an edit we cannot place (row since removed,
--   or a whole program published from a coach draft) → treated as touching every session.
CREATE OR REPLACE FUNCTION public._assignment_custom_edits(p_assignment_id UUID)
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH syncs AS (
    -- sessions already overwritten from the template: older hand edits on them no longer apply
    SELECT (e.metadata->>'day_number')::int AS day_number, max(e.created_at) AS at
    FROM public.audit_events e
    WHERE e.event_type = 'client_program_template_synced'
      AND e.metadata->>'assignment_id' = p_assignment_id::text
    GROUP BY 1
  ),
  ev AS (
    SELECT e.event_type, e.metadata, e.created_at,
      COALESCE(e.metadata->'client_exercise_ids', '[]'::jsonb)
        || CASE WHEN e.metadata ? 'client_exercise_id' THEN jsonb_build_array(e.metadata->>'client_exercise_id') ELSE '[]'::jsonb END
        AS row_ids
    FROM public.audit_events e
    WHERE e.metadata->>'assignment_id' = p_assignment_id::text
      AND e.event_type IN (
        'client_program_exercise_quick_replaced', 'client_program_exercise_quick_removed',
        'client_program_exercise_replaced', 'client_program_exercise_removed',
        'client_program_exercise_added', 'client_program_day_updated', 'client_program_draft_saved'
      )
  ),
  placed AS (
    -- day through the client exercise rows that still exist, or through day_id
    SELECT ev.created_at, d.day_number
    FROM ev
    JOIN public.client_program_exercises ce ON ce.id::text IN (SELECT jsonb_array_elements_text(ev.row_ids))
    JOIN public.client_program_days d ON d.id = ce.day_id
    UNION
    SELECT ev.created_at, d.day_number
    FROM ev JOIN public.client_program_days d ON d.id::text = ev.metadata->>'day_id'
    UNION
    -- injury-safe alternatives picked for this client
    SELECT s.created_at, s.day_number FROM public.assignment_safety_changes s
    WHERE s.assignment_id = p_assignment_id AND s.day_number IS NOT NULL
  ),
  live AS (
    SELECT p.day_number FROM placed p
    LEFT JOIN syncs s ON s.day_number = p.day_number
    WHERE s.at IS NULL OR p.created_at > s.at
  ),
  unplaced AS (
    SELECT ev.created_at FROM ev
    WHERE NOT EXISTS (SELECT 1 FROM public.client_program_days d WHERE d.id::text = ev.metadata->>'day_id')
      AND NOT EXISTS (
        SELECT 1 FROM public.client_program_exercises ce
        WHERE ce.id::text IN (SELECT jsonb_array_elements_text(ev.row_ids))
      )
  )
  SELECT jsonb_build_object(
    'day_numbers', COALESCE((SELECT jsonb_agg(DISTINCT day_number ORDER BY day_number) FROM live), '[]'::jsonb),
    -- an edit we cannot place (row since removed, or a program published from a coach draft) counts for
    -- every session, until a later template sync
    'unknown_day', EXISTS (
        SELECT 1 FROM unplaced u WHERE u.created_at > COALESCE((SELECT max(at) FROM syncs), '-infinity')
      )
      OR EXISTS (
        SELECT 1 FROM public.client_program_assignments a
        WHERE a.id = p_assignment_id AND COALESCE(a.draft_meta, '{}'::jsonb) ? 'published_at'
          AND NOT EXISTS (SELECT 1 FROM syncs)
      ),
    'safety', EXISTS (
      SELECT 1 FROM public.assignment_safety_changes s
      LEFT JOIN syncs y ON y.day_number = s.day_number
      WHERE s.assignment_id = p_assignment_id AND (y.at IS NULL OR s.created_at > y.at)
    )
  );
$$;
REVOKE ALL ON FUNCTION public._assignment_custom_edits(UUID) FROM PUBLIC, anon, authenticated;

-- Gender a template is mapped to in «البرامج التدريبية» (NULL when unmapped or mapped to both).
CREATE OR REPLACE FUNCTION public._program_template_gender(p_template_id UUID)
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE WHEN count(DISTINCT lower(g.gender)) = 1 THEN min(lower(g.gender)) END
  FROM public.goal_template_assignments g
  WHERE g.template_id = p_template_id;
$$;
REVOKE ALL ON FUNCTION public._program_template_gender(UUID) FROM PUBLIC, anon, authenticated;

-- One row per current client of the template, with everything the owner and the apply step need.
CREATE OR REPLACE FUNCTION public._program_sync_rows(p_template_id UUID, p_day_number INT)
RETURNS TABLE (
  assignment_id UUID,
  client_id UUID,
  client_name TEXT,
  gender TEXT,
  goal TEXT,
  assignment_status TEXT,
  assigned_at TIMESTAMPTZ,
  starts_on DATE,
  current_week INT,
  duration_weeks INT,
  sessions_done INT,
  account_status TEXT,
  membership_active BOOLEAN,
  custom_this_session BOOLEAN,
  custom_other_sessions BOOLEAN,
  safety_alternative BOOLEAN,
  training_now BOOLEAN,
  blocked_reason TEXT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tgender TEXT := public._program_template_gender(p_template_id);
BEGIN
  RETURN QUERY
  WITH base AS (
    SELECT a.*, p.full_name, p.email, p.account_status AS acct,
      lower(NULLIF(tp.answers->>'gender', '')) AS cgender,
      public._assignment_custom_edits(a.id) AS edits
    FROM public.client_program_assignments a
    JOIN public.profiles p ON p.id = a.client_id
    LEFT JOIN public.training_profiles tp ON tp.user_id = a.client_id
    WHERE a.source_template_id = p_template_id
      AND a.status IN ('active', 'scheduled')
  ),
  flags AS (
    SELECT b.*,
      (b.edits->'day_numbers') @> to_jsonb(p_day_number) OR (b.edits->>'unknown_day')::boolean AS c_this,
      EXISTS (
        SELECT 1 FROM jsonb_array_elements_text(b.edits->'day_numbers') d WHERE d::int <> p_day_number
      ) AS c_other,
      EXISTS (
        SELECT 1 FROM public.workout_sessions s
        LEFT JOIN public.client_program_days d ON d.id = s.assignment_day_id
        WHERE s.assignment_id = b.id AND s.status = 'IN_PROGRESS' AND s.session_date = CURRENT_DATE
          AND (d.id IS NULL OR d.day_number = p_day_number)
      ) AS t_now,
      -- every stored week must hold a workout on that day, like the template
      NOT EXISTS (
        SELECT 1 FROM public.client_program_weeks w
        WHERE w.assignment_id = b.id
          AND NOT EXISTS (
            SELECT 1 FROM public.client_program_days d
            WHERE d.week_id = w.id AND d.day_number = p_day_number AND d.day_type::text <> 'rest'
          )
      ) AND EXISTS (SELECT 1 FROM public.client_program_weeks w WHERE w.assignment_id = b.id) AS fits
    FROM base b
  )
  SELECT f.id, f.client_id,
    COALESCE(NULLIF(btrim(f.full_name), ''), f.email, 'عميل'),
    f.cgender, f.goal, f.status, f.assigned_at, f.starts_on,
    CASE WHEN f.starts_on IS NULL OR f.starts_on > CURRENT_DATE THEN 0
      ELSE LEAST(GREATEST((CURRENT_DATE - f.starts_on) / 7 + 1, 1), COALESCE(f.duration_weeks, 1)) END,
    f.duration_weeks,
    (SELECT count(*)::int FROM public.workout_sessions s
      WHERE s.assignment_id = f.id AND s.status IN ('COMPLETED', 'PARTIALLY_COMPLETED')),
    COALESCE(f.acct, 'active'),
    EXISTS (
      SELECT 1 FROM public.memberships m
      WHERE m.user_id = f.client_id AND m.is_active AND m.suspended_at IS NULL
        AND (m.ends_at IS NULL OR m.ends_at > now())
    ),
    f.c_this, f.c_other, (f.edits->>'safety')::boolean, f.t_now,
    CASE
      WHEN v_tgender = 'female' AND f.cgender IS DISTINCT FROM 'female' THEN 'gender_mismatch'
      WHEN f.cgender IS DISTINCT FROM 'female' AND f.preferred_media_variant = 'FEMALE' THEN 'gender_mismatch'
      WHEN NOT f.fits THEN 'structure_mismatch'
      WHEN f.t_now THEN 'training_now'
      ELSE NULL
    END
  FROM flags f
  ORDER BY f.assigned_at DESC;
END;
$$;
REVOKE ALL ON FUNCTION public._program_sync_rows(UUID, INT) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_program_sync_candidates(p_template_id UUID, p_day_number INT)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_t public.program_templates%ROWTYPE;
BEGIN
  PERFORM public._require_staff_permission('training.manage');
  SELECT * INTO v_t FROM public.program_templates WHERE id = p_template_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'program_not_found' USING ERRCODE = 'P0002'; END IF;

  RETURN jsonb_build_object(
    'template', jsonb_build_object(
      'id', v_t.id, 'name_ar', v_t.name_ar, 'version', v_t.version, 'updated_at', v_t.updated_at,
      'gender', public._program_template_gender(v_t.id)),
    'day_number', p_day_number,
    'clients', COALESCE((SELECT jsonb_agg(to_jsonb(r)) FROM public._program_sync_rows(p_template_id, p_day_number) r), '[]'::jsonb)
  );
END;
$$;
REVOKE ALL ON FUNCTION public.admin_program_sync_candidates(UUID, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_program_sync_candidates(UUID, INT) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_program_sync_clients(
  p_template_id UUID,
  p_day_number INT,
  p_assignment_ids UUID[],
  p_kept_assignment_ids UUID[] DEFAULT '{}',
  p_confirm_overwrite_custom BOOLEAN DEFAULT false,
  p_expected_updated_at TIMESTAMPTZ DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin UUID;
  v_t public.program_templates%ROWTYPE;
  v_row RECORD;
  v_ids UUID[] := ARRAY(SELECT DISTINCT unnest(COALESCE(p_assignment_ids, '{}')));
  v_tweeks INT;
  v_week RECORD;
  v_cday public.client_program_days%ROWTYPE;
  v_tday public.program_template_days%ROWTYPE;
  v_src RECORD;
  v_match UUID;
  v_used UUID[];
  v_i INT;
  v_updated JSONB := '[]'::jsonb;
  v_overwritten JSONB := '[]'::jsonb;
BEGIN
  v_admin := public._require_staff_permission('training.manage');

  SELECT * INTO v_t FROM public.program_templates WHERE id = p_template_id FOR SHARE;
  IF NOT FOUND OR v_t.archived_at IS NOT NULL THEN
    RAISE EXCEPTION 'program_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF p_expected_updated_at IS NOT NULL AND v_t.updated_at > p_expected_updated_at + interval '1 second' THEN
    RAISE EXCEPTION 'program_changed_elsewhere' USING ERRCODE = '40001';
  END IF;
  IF COALESCE(array_length(v_ids, 1), 0) = 0 THEN
    RAISE EXCEPTION 'no_clients_selected' USING ERRCODE = '22023';
  END IF;
  SELECT count(*) INTO v_tweeks FROM public.program_template_weeks WHERE template_id = p_template_id;
  IF v_tweeks = 0 OR NOT EXISTS (
    SELECT 1 FROM public.program_template_weeks w JOIN public.program_template_days d ON d.week_id = w.id
    WHERE w.template_id = p_template_id AND d.day_number = p_day_number AND d.day_type::text <> 'rest'
  ) THEN
    RAISE EXCEPTION 'session_not_found' USING ERRCODE = 'P0002';
  END IF;

  -- Lock the chosen assignments, then validate every one before writing anything.
  PERFORM 1 FROM public.client_program_assignments WHERE id = ANY (v_ids) FOR UPDATE;

  IF EXISTS (
    SELECT 1 FROM unnest(v_ids) i
    WHERE NOT EXISTS (SELECT 1 FROM public._program_sync_rows(p_template_id, p_day_number) r WHERE r.assignment_id = i)
  ) THEN
    RAISE EXCEPTION 'client_not_on_template' USING ERRCODE = '22023';
  END IF;

  FOR v_row IN SELECT * FROM public._program_sync_rows(p_template_id, p_day_number) r WHERE r.assignment_id = ANY (v_ids) LOOP
    IF v_row.blocked_reason IS NOT NULL THEN
      RAISE EXCEPTION '%:%', v_row.blocked_reason, v_row.client_name USING ERRCODE = '22023';
    END IF;
    IF v_row.custom_this_session THEN
      IF NOT p_confirm_overwrite_custom THEN
        RAISE EXCEPTION 'custom_edit_confirmation_required:%', v_row.client_name USING ERRCODE = '22023';
      END IF;
      v_overwritten := v_overwritten || jsonb_build_object('assignment_id', v_row.assignment_id, 'client_id', v_row.client_id);
    END IF;
  END LOOP;

  -- Write: for each chosen client, each stored week, the one session.
  FOR v_row IN SELECT * FROM public._program_sync_rows(p_template_id, p_day_number) r WHERE r.assignment_id = ANY (v_ids) LOOP
    FOR v_week IN
      SELECT w.id, w.week_number FROM public.client_program_weeks w WHERE w.assignment_id = v_row.assignment_id
    LOOP
      -- Same week of the template, else the template weeks cycled in order (like _runtime_source_week).
      SELECT d.* INTO v_tday
      FROM public.program_template_weeks tw JOIN public.program_template_days d ON d.week_id = tw.id
      WHERE tw.template_id = p_template_id AND d.day_number = p_day_number
        AND tw.week_number = COALESCE(
          (SELECT x.week_number FROM public.program_template_weeks x
            WHERE x.template_id = p_template_id AND x.week_number = v_week.week_number),
          (SELECT x.week_number FROM public.program_template_weeks x
            WHERE x.template_id = p_template_id ORDER BY x.week_number
            OFFSET ((v_week.week_number - 1) % v_tweeks) LIMIT 1));
      IF NOT FOUND OR v_tday.day_type::text = 'rest' THEN CONTINUE; END IF;

      SELECT * INTO v_cday FROM public.client_program_days
      WHERE week_id = v_week.id AND day_number = p_day_number;
      IF NOT FOUND THEN CONTINUE; END IF;

      UPDATE public.client_program_days
      SET title_ar = v_tday.title_ar, muscle_focus = v_tday.muscle_focus,
          estimated_minutes = v_tday.estimated_minutes, estimated_calories = v_tday.estimated_calories
      WHERE id = v_cday.id;

      -- Free the sort_order slots (UNIQUE (day_id, sort_order)) before re-ordering.
      UPDATE public.client_program_exercises SET sort_order = sort_order + 1000 WHERE day_id = v_cday.id;

      v_used := '{}';
      v_i := 0;
      FOR v_src IN
        SELECT x.*, e.external_id, e.name_ar, e.name_en
        FROM public.program_template_exercises x JOIN public.exercises e ON e.id = x.exercise_id
        WHERE x.day_id = v_tday.id ORDER BY x.sort_order
      LOOP
        SELECT ce.id INTO v_match FROM public.client_program_exercises ce
        WHERE ce.day_id = v_cday.id AND ce.exercise_id = v_src.exercise_id AND NOT (ce.id = ANY (v_used))
        ORDER BY ce.sort_order LIMIT 1;
        IF v_match IS NOT NULL THEN
          UPDATE public.client_program_exercises
          SET sort_order = v_i, sets = v_src.sets, reps_min = v_src.reps_min, reps_max = v_src.reps_max,
              reps_label = v_src.reps_label, rest_seconds = COALESCE(v_src.rest_seconds, 60),
              suggested_weight_kg = v_src.suggested_weight_kg, notes_ar = v_src.notes_ar,
              activity_role = NULLIF(v_src.activity_role, ''),
              exercise_external_id = v_src.external_id, exercise_name_ar = v_src.name_ar,
              exercise_name_en = v_src.name_en
          WHERE id = v_match;
        ELSE
          INSERT INTO public.client_program_exercises (
            day_id, exercise_id, exercise_external_id, exercise_name_ar, exercise_name_en,
            sort_order, sets, reps_min, reps_max, reps_label, rest_seconds, suggested_weight_kg, notes_ar,
            activity_role
          ) VALUES (
            v_cday.id, v_src.exercise_id, v_src.external_id, v_src.name_ar, v_src.name_en,
            v_i, v_src.sets, v_src.reps_min, v_src.reps_max, v_src.reps_label,
            COALESCE(v_src.rest_seconds, 60), v_src.suggested_weight_kg, v_src.notes_ar,
            NULLIF(v_src.activity_role, '')
          ) RETURNING id INTO v_match;
        END IF;
        v_used := v_used || v_match;
        v_i := v_i + 1;
      END LOOP;

      DELETE FROM public.client_program_exercises WHERE day_id = v_cday.id AND NOT (id = ANY (v_used));
    END LOOP;

    UPDATE public.client_program_assignments SET updated_at = now() WHERE id = v_row.assignment_id;

    PERFORM public._write_audit_event(v_admin, v_row.client_id, 'client_program_template_synced', jsonb_build_object(
      'assignment_id', v_row.assignment_id, 'template_id', p_template_id, 'template_version', v_t.version,
      'template_updated_at', v_t.updated_at, 'day_number', p_day_number,
      'overwrote_custom', v_row.custom_this_session));

    v_updated := v_updated || jsonb_build_object('assignment_id', v_row.assignment_id, 'client_id', v_row.client_id);
  END LOOP;

  PERFORM public._write_audit_event(v_admin, v_admin, 'program_template_clients_synced', jsonb_build_object(
    'template_id', p_template_id, 'template_name', v_t.name_ar, 'template_version', v_t.version,
    'template_updated_at', v_t.updated_at, 'day_number', p_day_number,
    'updated', v_updated,
    'kept', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('assignment_id', a.id, 'client_id', a.client_id))
      FROM public.client_program_assignments a
      WHERE a.id = ANY (COALESCE(p_kept_assignment_ids, '{}')) AND NOT (a.id = ANY (v_ids))
    ), '[]'::jsonb),
    'overwrote_custom', v_overwritten));

  RETURN jsonb_build_object('updated', jsonb_array_length(v_updated), 'overwrote_custom', jsonb_array_length(v_overwritten));
END;
$$;
REVOKE ALL ON FUNCTION public.admin_program_sync_clients(UUID, INT, UUID[], UUID[], BOOLEAN, TIMESTAMPTZ) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_program_sync_clients(UUID, INT, UUID[], UUID[], BOOLEAN, TIMESTAMPTZ) TO authenticated;

COMMIT;
