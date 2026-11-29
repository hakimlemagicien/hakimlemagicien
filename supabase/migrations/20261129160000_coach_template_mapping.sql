-- Coach mode for training templates (owner decision 2026-11-29).
--   * The coach decides which template each client gets: goal_template_assignments maps
--     gender × quiz goal × place × level → template. Seeded from the current automatic choice so nothing
--     breaks; the coach reviews and changes it from «مراجعة القوالب».
--   * _finalize_customer_journey uses ONLY that mapping. No automatic substitute: an unmapped cell
--     sets the journey to failed/awaiting_coach_template and the client appears in the admin inbox.
--   * Automatic stays automatic: progression, reps, loads, difficulty (runtime engine, unchanged).
--   * Injury / place safety swaps stay automatic (owner choice 1) but every swap or removal is logged in
--     assignment_safety_changes and shown in the admin inbox for review — nothing changes silently.
--   * goal_review_status: the coach closes each goal after reviewing it.

BEGIN;

CREATE TABLE IF NOT EXISTS public.goal_template_assignments (
  gender TEXT NOT NULL CHECK (gender IN ('male', 'female')),
  goal_id TEXT NOT NULL,
  environment TEXT NOT NULL CHECK (environment IN ('HOME', 'GYM')),
  level TEXT NOT NULL CHECK (level IN ('BEGINNER', 'INTERMEDIATE', 'ADVANCED')),
  template_id UUID NOT NULL REFERENCES public.program_templates(id) ON DELETE RESTRICT,
  source TEXT NOT NULL DEFAULT 'coach' CHECK (source IN ('coach', 'seeded')),
  updated_by UUID REFERENCES auth.users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (gender, goal_id, environment, level)
);
ALTER TABLE public.goal_template_assignments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS goal_template_assignments_admin_all ON public.goal_template_assignments;
CREATE POLICY goal_template_assignments_admin_all ON public.goal_template_assignments
  FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE TABLE IF NOT EXISTS public.goal_review_status (
  gender TEXT NOT NULL CHECK (gender IN ('male', 'female')),
  goal_id TEXT NOT NULL,
  closed BOOLEAN NOT NULL DEFAULT false,
  closed_by UUID REFERENCES auth.users(id),
  closed_at TIMESTAMPTZ,
  PRIMARY KEY (gender, goal_id)
);
ALTER TABLE public.goal_review_status ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS goal_review_status_admin_all ON public.goal_review_status;
CREATE POLICY goal_review_status_admin_all ON public.goal_review_status
  FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE TABLE IF NOT EXISTS public.assignment_safety_changes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id UUID NOT NULL REFERENCES public.client_program_assignments(id) ON DELETE CASCADE,
  client_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  week_number INTEGER,
  day_number INTEGER,
  activity_role TEXT,
  original_exercise_id UUID,
  original_external_id TEXT,
  original_name_ar TEXT,
  replacement_exercise_id UUID,
  replacement_external_id TEXT,
  replacement_name_ar TEXT,
  injuries TEXT[] NOT NULL DEFAULT '{}',
  environment TEXT,
  reviewed BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS assignment_safety_changes_open_idx ON public.assignment_safety_changes (reviewed, created_at DESC);
ALTER TABLE public.assignment_safety_changes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS assignment_safety_changes_admin_all ON public.assignment_safety_changes;
CREATE POLICY assignment_safety_changes_admin_all ON public.assignment_safety_changes
  FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- Seed the mapping with today's automatic choice (beginner 3 days, intermediate/advanced 4 days).
WITH goals(gender, goal_id, strategy) AS (VALUES
  ('male','fat','FAT_LOSS'),('male','muscle','MUSCLE_GAIN'),('male','fitness','GENERAL_FITNESS'),
  ('male','athletic','ATHLETIC_PERFORMANCE'),('male','shape','BODY_RECOMPOSITION'),('male','gain','MUSCLE_GAIN'),
  ('female','fat','FAT_LOSS'),('female','glutes','GLUTE_FOCUS'),('female','waist','BODY_RECOMPOSITION'),
  ('female','body','BODY_RECOMPOSITION'),('female','fit','GENERAL_FITNESS'),('female','tone','BODY_RECOMPOSITION')),
cells AS (
  SELECT g.*, e.env, l.lvl, CASE l.lvl WHEN 'BEGINNER' THEN 3 ELSE 4 END AS days,
         CASE l.lvl WHEN 'ADVANCED' THEN 3 WHEN 'INTERMEDIATE' THEN 2 ELSE 1 END AS lr,
         CASE g.strategy WHEN 'GLUTE_FOCUS' THEN ARRAY['BODY_RECOMPOSITION','GENERAL_FITNESS']
           WHEN 'BODY_RECOMPOSITION' THEN ARRAY['FAT_LOSS','GENERAL_FITNESS']
           WHEN 'FAT_LOSS' THEN ARRAY['BODY_RECOMPOSITION','GENERAL_FITNESS']
           WHEN 'MUSCLE_GAIN' THEN ARRAY['BODY_RECOMPOSITION','STRENGTH']
           WHEN 'ATHLETIC_PERFORMANCE' THEN ARRAY['GENERAL_FITNESS']
           WHEN 'GENERAL_FITNESS' THEN ARRAY['BODY_RECOMPOSITION'] ELSE ARRAY[]::TEXT[] END AS rel
  FROM goals g, (VALUES ('HOME'),('GYM')) e(env), (VALUES ('BEGINNER'),('INTERMEDIATE'),('ADVANCED')) l(lvl))
INSERT INTO public.goal_template_assignments (gender, goal_id, environment, level, template_id, source)
SELECT c.gender, c.goal_id, c.env, c.lvl, pick.id, 'seeded'
FROM cells c
CROSS JOIN LATERAL (
  SELECT t.id FROM public.program_templates t
  CROSS JOIN LATERAL (SELECT
      t.metadata->'template_contract'->>'primary_strategy' AS strategy,
      upper(COALESCE(t.metadata->'template_contract'->'variant'->>'environment', t.metadata->>'training_location', '')) AS env,
      upper(COALESCE(t.metadata->'template_contract'->'variant'->>'level', t.level::text, 'BEGINNER')) AS lvl,
      COALESCE((t.metadata->'template_contract'->'variant'->>'days_per_week')::INT, t.days_per_week) AS days) x
  WHERE t.is_published AND t.archived_at IS NULL
    AND EXISTS (SELECT 1 FROM public.program_template_weeks w WHERE w.template_id = t.id)
    AND (x.strategy = c.strategy OR x.strategy = ANY (c.rel))
    AND NOT (c.env = 'HOME' AND x.env <> 'HOME')
    AND (CASE x.lvl WHEN 'ADVANCED' THEN 3 WHEN 'INTERMEDIATE' THEN 2 ELSE 1 END) <= c.lr
  ORDER BY CASE WHEN x.strategy = c.strategy THEN 0 ELSE 1 + array_position(c.rel, x.strategy) END,
    abs(x.days - c.days), CASE WHEN x.days > c.days THEN 1 ELSE 0 END,
    CASE WHEN x.lvl = c.lvl THEN 0 ELSE 1 END, CASE WHEN x.env = c.env THEN 0 ELSE 1 END, t.version DESC, t.slug
  LIMIT 1
) pick
ON CONFLICT (gender, goal_id, environment, level) DO NOTHING;

CREATE OR REPLACE FUNCTION public._apply_assignment_safety(
  p_assignment_id UUID,
  p_injuries TEXT[],
  p_env TEXT
)
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_roles TEXT[] := public._injury_blocked_roles(p_injuries);
  v_muscles TEXT[] := public._injury_blocked_muscles(p_injuries);
  v_ids TEXT[] := public._injury_blocked_external_ids(p_injuries);
  v_env TEXT := upper(NULLIF(p_env, ''));
  v_row RECORD;
  v_repl public.exercises%ROWTYPE;
  v_changed INTEGER := 0;
BEGIN
  FOR v_row IN
    SELECT x.id, x.day_id, x.activity_role, e.primary_movement_role AS role,
           e.primary_muscle_canonical AS muscle, e.substitution_group AS grp,
           x.exercise_id AS original_id, e.external_id AS original_ext, e.name_ar AS original_name,
           d.day_number, w.week_number
    FROM public.client_program_exercises x
    JOIN public.client_program_days d ON d.id = x.day_id
    JOIN public.client_program_weeks w ON w.id = d.week_id
    JOIN public.exercises e ON e.id = x.exercise_id
    WHERE w.assignment_id = p_assignment_id
      AND (
        e.primary_movement_role = ANY (v_roles)
        OR e.primary_muscle_canonical = ANY (v_muscles)
        OR e.external_id = ANY (v_ids)
        OR (v_env IS NOT NULL AND cardinality(COALESCE(e.location_compatibility, '{}')) > 0
            AND NOT (v_env = ANY (e.location_compatibility)))
      )
    ORDER BY d.day_number, x.sort_order
  LOOP
    v_repl := NULL;
    SELECT c.* INTO v_repl
    FROM public.exercises c
    WHERE c.is_active IS TRUE
      AND COALESCE(c.beginner_eligible, true)
      AND c.external_id NOT LIKE 'EX-%'
      AND NOT (c.primary_movement_role = ANY (v_roles))
      AND NOT (COALESCE(c.primary_muscle_canonical, '') = ANY (v_muscles))
      AND NOT (c.external_id = ANY (v_ids))
      AND (v_env IS NULL OR v_env = ANY (COALESCE(c.location_compatibility, '{}')))
      AND NOT EXISTS (
        SELECT 1 FROM public.client_program_exercises o
        WHERE o.day_id = v_row.day_id AND o.exercise_id = c.id
      )
      AND (
        -- warm-ups stay warm-ups
        (COALESCE(v_row.activity_role, '') IN ('GENERAL_WARM_UP','TARGETED_DYNAMIC_WARM_UP','EXERCISE_SPECIFIC_RAMP_UP')
          AND c.primary_movement_role IN ('WARMUP','MOBILITY'))
        OR (COALESCE(v_row.activity_role, '') NOT IN ('GENERAL_WARM_UP','TARGETED_DYNAMIC_WARM_UP','EXERCISE_SPECIFIC_RAMP_UP')
          AND (
            (v_row.grp IS NOT NULL AND c.substitution_group = v_row.grp)
            OR c.primary_muscle_canonical = v_row.muscle
            OR c.primary_movement_role = ANY (public._safety_replacement_roles(v_row.role))
          ))
      )
    ORDER BY
      CASE WHEN v_row.grp IS NOT NULL AND c.substitution_group = v_row.grp THEN 0
           WHEN c.primary_muscle_canonical = v_row.muscle THEN 1
           ELSE 2 + COALESCE(array_position(public._safety_replacement_roles(v_row.role), c.primary_movement_role), 9) END,
      COALESCE(c.sort_order, 9999), c.external_id
    LIMIT 1;

    INSERT INTO public.assignment_safety_changes (assignment_id, client_id, week_number, day_number,
      activity_role, original_exercise_id, original_external_id, original_name_ar,
      replacement_exercise_id, replacement_external_id, replacement_name_ar, injuries, environment)
    SELECT p_assignment_id, a.client_id, v_row.week_number, v_row.day_number, v_row.activity_role,
      v_row.original_id, v_row.original_ext, v_row.original_name,
      CASE WHEN v_repl.id IS NOT NULL THEN v_repl.id END,
      CASE WHEN v_repl.id IS NOT NULL THEN v_repl.external_id END,
      CASE WHEN v_repl.id IS NOT NULL THEN v_repl.name_ar END,
      COALESCE(p_injuries, '{}'), v_env
    FROM public.client_program_assignments a WHERE a.id = p_assignment_id;

    IF v_repl.id IS NOT NULL THEN
      UPDATE public.client_program_exercises
      SET exercise_id = v_repl.id,
          exercise_external_id = v_repl.external_id,
          exercise_name_ar = v_repl.name_ar,
          exercise_name_en = v_repl.name_en,
          suggested_weight_kg = NULL,
          notes_ar = NULLIF(concat_ws(' · ', NULLIF(notes_ar, ''), 'بديل آمن حسب بياناتك'), ''),
          updated_at = now()
      WHERE id = v_row.id;
    ELSE
      DELETE FROM public.client_program_exercises WHERE id = v_row.id;
    END IF;
    v_changed := v_changed + 1;
  END LOOP;
  RETURN v_changed;
END;
$$;

CREATE OR REPLACE FUNCTION public._finalize_customer_journey(p_user_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_journey public.client_customer_journeys%ROWTYPE;
  v_answers JSONB := '{}'::jsonb;
  v_profile_goal TEXT;
  v_training_type TEXT;
  v_location_pref TEXT;
  v_gender TEXT;
  v_goal TEXT;
  v_goal_key TEXT;
  v_strategy TEXT;
  v_related TEXT[];
  v_level TEXT;
  v_level_rank INTEGER;
  v_env TEXT;
  v_injuries TEXT[];
  v_template_id UUID;
  v_assignment_id UUID;
  v_has_managed_rules BOOLEAN := false;
  v_requested_days INTEGER;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext(p_user_id::text));
  SELECT * INTO v_journey FROM public.client_customer_journeys WHERE user_id = p_user_id FOR UPDATE;
  IF NOT FOUND OR v_journey.status = 'ready' OR v_journey.preferred_training_days IS NULL THEN RETURN; END IF;

  SELECT id INTO v_assignment_id FROM public.client_program_assignments
  WHERE client_id = p_user_id AND status IN ('active','scheduled')
  ORDER BY CASE status WHEN 'active' THEN 0 ELSE 1 END, assigned_at DESC LIMIT 1;
  IF v_assignment_id IS NOT NULL THEN
    UPDATE public.client_customer_journeys SET status='ready', assignment_id=v_assignment_id,
      completed_at=COALESCE(completed_at,now()), failure_code=NULL WHERE user_id=p_user_id;
    RETURN;
  END IF;

  SELECT tp.goal, tp.training_type, tp.location_preference, COALESCE(tp.answers, '{}'::jsonb)
  INTO v_profile_goal, v_training_type, v_location_pref, v_answers
  FROM public.training_profiles tp WHERE tp.user_id = p_user_id;

  v_gender := lower(COALESCE(v_answers->>'gender',''));
  v_level := lower(COALESCE(v_answers->>'trainingLevel', v_answers->>'training_level',
    v_answers->>'experienceLevel', v_answers->>'experience_level',
    CASE lower(COALESCE(v_answers->>'activityLevel',v_answers->>'activity_level',''))
      WHEN 'high' THEN 'intermediate' WHEN 'veryhigh' THEN 'intermediate'
      WHEN 'athlete' THEN 'intermediate' ELSE 'beginner' END));
  IF v_level NOT IN ('beginner','intermediate','advanced') THEN v_level := 'beginner'; END IF;
  v_level_rank := CASE v_level WHEN 'advanced' THEN 3 WHEN 'intermediate' THEN 2 ELSE 1 END;

  v_goal_key := lower(COALESCE(NULLIF(v_profile_goal,''), v_answers->>'goalId', v_answers->>'goal_id', ''));
  -- Legacy bucket (admin automation rules are keyed by it).
  v_goal := CASE v_goal_key
    WHEN 'fat' THEN 'cut' WHEN 'waist' THEN 'cut' WHEN 'cut' THEN 'cut' WHEN 'fat_loss' THEN 'cut'
    WHEN 'muscle' THEN 'bulk' WHEN 'gain' THEN 'bulk' WHEN 'muscle_gain' THEN 'bulk'
    WHEN 'glutes' THEN 'bulk' WHEN 'tone' THEN 'bulk' WHEN 'bulk' THEN 'bulk'
    WHEN 'recomp' THEN 'recomp' WHEN 'body_recomposition' THEN 'recomp'
    WHEN 'fitness' THEN 'fitness' WHEN 'fit' THEN 'fitness' WHEN 'athletic' THEN 'fitness'
    WHEN 'shape' THEN 'fitness' WHEN 'body' THEN 'fitness' ELSE NULL END;
  -- Primary training strategy (template contract identity).
  v_strategy := CASE v_goal_key
    WHEN 'fat' THEN 'FAT_LOSS' WHEN 'fat_loss' THEN 'FAT_LOSS' WHEN 'cut' THEN 'FAT_LOSS'
    WHEN 'muscle' THEN 'MUSCLE_GAIN' WHEN 'gain' THEN 'MUSCLE_GAIN' WHEN 'muscle_gain' THEN 'MUSCLE_GAIN' WHEN 'bulk' THEN 'MUSCLE_GAIN'
    WHEN 'fitness' THEN 'GENERAL_FITNESS' WHEN 'fit' THEN 'GENERAL_FITNESS'
    WHEN 'athletic' THEN 'ATHLETIC_PERFORMANCE'
    WHEN 'shape' THEN 'BODY_RECOMPOSITION' WHEN 'body' THEN 'BODY_RECOMPOSITION'
    WHEN 'waist' THEN 'BODY_RECOMPOSITION' WHEN 'tone' THEN 'BODY_RECOMPOSITION'
    WHEN 'recomp' THEN 'BODY_RECOMPOSITION' WHEN 'body_recomposition' THEN 'BODY_RECOMPOSITION'
    WHEN 'glutes' THEN 'GLUTE_FOCUS'
    ELSE NULL END;
  v_related := CASE v_strategy
    WHEN 'GLUTE_FOCUS' THEN ARRAY['BODY_RECOMPOSITION','GENERAL_FITNESS']
    WHEN 'BODY_RECOMPOSITION' THEN ARRAY['FAT_LOSS','GENERAL_FITNESS']
    WHEN 'FAT_LOSS' THEN ARRAY['BODY_RECOMPOSITION','GENERAL_FITNESS']
    WHEN 'MUSCLE_GAIN' THEN ARRAY['BODY_RECOMPOSITION','STRENGTH']
    WHEN 'ATHLETIC_PERFORMANCE' THEN ARRAY['GENERAL_FITNESS']
    WHEN 'GENERAL_FITNESS' THEN ARRAY['BODY_RECOMPOSITION']
    ELSE ARRAY[]::TEXT[] END;

  v_env := upper(COALESCE(NULLIF(v_answers->>'trainingEnvironment',''), NULLIF(v_answers->>'trainingType',''),
    NULLIF(v_training_type,''), NULLIF(v_location_pref,''), ''));
  v_env := CASE WHEN v_env IN ('HOME','HOUSE','MANZIL') THEN 'HOME' WHEN v_env IN ('GYM','CLUB') THEN 'GYM' ELSE 'HOME' END;

  SELECT COALESCE(array_agg(lower(x)), '{}') INTO v_injuries
  FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(v_answers->'injuryIds')='array' THEN v_answers->'injuryIds' ELSE '[]'::jsonb END) x
  WHERE lower(x) NOT IN ('none','');

  IF v_gender NOT IN ('male','female') OR v_goal IS NULL OR v_strategy IS NULL THEN
    UPDATE public.client_customer_journeys SET status='complete_setup',
      failure_code=CASE WHEN v_gender NOT IN ('male','female') THEN 'missing_profile_gender' ELSE 'missing_profile_goal' END
    WHERE user_id=p_user_id;
    RETURN;
  END IF;

  v_requested_days := COALESCE(v_journey.preferred_training_days, v_journey.normalized_training_days);

  -- Coach mode (2026-11-29): the template comes ONLY from the coach's goal mapping
  -- (gender × quiz goal × place × level). No automatic substitute: an unmapped cell waits for the coach.
  SELECT m.template_id INTO v_template_id
  FROM public.goal_template_assignments m
  JOIN public.program_templates t ON t.id = m.template_id
  WHERE m.gender = v_gender
    -- legacy goal keys → quiz goal ids
    AND m.goal_id = CASE v_goal_key
      WHEN 'fat_loss' THEN 'fat' WHEN 'cut' THEN 'fat'
      WHEN 'muscle_gain' THEN 'muscle' WHEN 'bulk' THEN 'muscle'
      WHEN 'recomp' THEN CASE WHEN v_gender = 'female' THEN 'body' ELSE 'shape' END
      WHEN 'body_recomposition' THEN CASE WHEN v_gender = 'female' THEN 'body' ELSE 'shape' END
      WHEN 'fitness' THEN CASE WHEN v_gender = 'female' THEN 'fit' ELSE 'fitness' END
      WHEN 'fit' THEN CASE WHEN v_gender = 'male' THEN 'fitness' ELSE 'fit' END
      ELSE v_goal_key END
    AND m.environment = v_env
    AND m.level = upper(v_level)
    AND t.is_published IS TRUE AND t.archived_at IS NULL
    AND EXISTS (SELECT 1 FROM public.program_template_weeks w WHERE w.template_id = t.id)
  LIMIT 1;

  IF v_template_id IS NULL THEN
    UPDATE public.client_customer_journeys SET status='failed', failure_code='awaiting_coach_template'
    WHERE user_id=p_user_id;
    RETURN;
  END IF;

  PERFORM public.client_auto_assign_program_template(v_template_id, CURRENT_DATE, false);
  SELECT id INTO v_assignment_id FROM public.client_program_assignments
  WHERE client_id=p_user_id AND status='active' ORDER BY assigned_at DESC LIMIT 1;

  IF v_assignment_id IS NOT NULL THEN
    PERFORM public._apply_assignment_safety(v_assignment_id, v_injuries, v_env);
  END IF;

  UPDATE public.client_customer_journeys SET status='ready', matched_template_id=v_template_id,
    assignment_id=v_assignment_id, completed_at=now(), failure_code=NULL WHERE user_id=p_user_id;
END;
$$;

-- Admin: goal mapping + review status in one call.
CREATE OR REPLACE FUNCTION public.admin_get_goal_mapping()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public._require_admin();
  RETURN jsonb_build_object(
    'cells', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'gender', m.gender, 'goal_id', m.goal_id, 'environment', m.environment, 'level', m.level,
        'template_id', m.template_id, 'source', m.source, 'updated_at', m.updated_at))
      FROM public.goal_template_assignments m), '[]'::jsonb),
    'reviews', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'gender', r.gender, 'goal_id', r.goal_id, 'closed', r.closed, 'closed_at', r.closed_at))
      FROM public.goal_review_status r), '[]'::jsonb)
  );
END;
$$;
REVOKE ALL ON FUNCTION public.admin_get_goal_mapping() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_goal_mapping() TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_set_goal_template(
  p_gender TEXT, p_goal_id TEXT, p_environment TEXT, p_level TEXT, p_template_id UUID
)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public._require_admin();
  IF NOT EXISTS (SELECT 1 FROM public.program_templates WHERE id = p_template_id AND is_published AND archived_at IS NULL) THEN
    RAISE EXCEPTION 'template_not_published' USING ERRCODE = '22023';
  END IF;
  IF p_environment = 'HOME' AND EXISTS (
    SELECT 1 FROM public.program_templates t WHERE t.id = p_template_id
      AND upper(COALESCE(t.metadata->'template_contract'->'variant'->>'environment', t.metadata->>'training_location', 'HOME')) = 'GYM'
  ) THEN
    RAISE EXCEPTION 'gym_template_for_home' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.goal_template_assignments (gender, goal_id, environment, level, template_id, source, updated_by, updated_at)
  VALUES (p_gender, p_goal_id, p_environment, p_level, p_template_id, 'coach', auth.uid(), now())
  ON CONFLICT (gender, goal_id, environment, level) DO UPDATE
    SET template_id = EXCLUDED.template_id, source = 'coach', updated_by = auth.uid(), updated_at = now();
  -- clients waiting for this cell can be matched again on their next app open
  UPDATE public.client_customer_journeys j SET status = 'preparing', failure_code = NULL
  FROM public.training_profiles tp
  WHERE j.user_id = tp.user_id AND j.status = 'failed' AND j.failure_code = 'awaiting_coach_template'
    AND lower(COALESCE(tp.answers->>'gender', '')) = p_gender
    AND (lower(COALESCE(tp.goal, tp.answers->>'goalId', '')) = p_goal_id
         OR lower(COALESCE(tp.goal, tp.answers->>'goalId', '')) IN ('fat_loss','cut','muscle_gain','bulk','recomp','body_recomposition','fitness','fit'));
END;
$$;
REVOKE ALL ON FUNCTION public.admin_set_goal_template(TEXT, TEXT, TEXT, TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_goal_template(TEXT, TEXT, TEXT, TEXT, UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_set_goal_review(p_gender TEXT, p_goal_id TEXT, p_closed BOOLEAN)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public._require_admin();
  INSERT INTO public.goal_review_status (gender, goal_id, closed, closed_by, closed_at)
  VALUES (p_gender, p_goal_id, p_closed, auth.uid(), CASE WHEN p_closed THEN now() END)
  ON CONFLICT (gender, goal_id) DO UPDATE
    SET closed = EXCLUDED.closed, closed_by = auth.uid(), closed_at = EXCLUDED.closed_at;
END;
$$;
REVOKE ALL ON FUNCTION public.admin_set_goal_review(TEXT, TEXT, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_goal_review(TEXT, TEXT, BOOLEAN) TO authenticated;

-- Admin: private copy of a template for one goal (edits no longer affect other goals).
CREATE OR REPLACE FUNCTION public.admin_copy_template_for_goal(p_template_id UUID, p_name_ar TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_copy JSONB; v_id UUID;
BEGIN
  PERFORM public._require_admin();
  v_copy := public.admin_clone_program_template(p_template_id, 'duplicate');
  v_id := (v_copy->>'id')::UUID;
  UPDATE public.program_templates
  SET name_ar = left(btrim(p_name_ar), 120), is_published = true, archived_at = NULL,
      metadata = metadata || jsonb_build_object('goal_private_copy_of', p_template_id), updated_at = now()
  WHERE id = v_id;
  RETURN jsonb_build_object('id', v_id);
END;
$$;
REVOKE ALL ON FUNCTION public.admin_copy_template_for_goal(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_copy_template_for_goal(UUID, TEXT) TO authenticated;

-- Admin: mark a client's safety changes as reviewed.
CREATE OR REPLACE FUNCTION public.admin_review_safety_changes(p_assignment_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public._require_admin();
  UPDATE public.assignment_safety_changes SET reviewed = true WHERE assignment_id = p_assignment_id;
END;
$$;
REVOKE ALL ON FUNCTION public.admin_review_safety_changes(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_review_safety_changes(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_get_action_inbox()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public._require_admin();
  RETURN jsonb_build_object(
    'upgrade_requests', COALESCE((
      SELECT jsonb_agg(row_to_json(r) ORDER BY r.created_at DESC) FROM (
        SELECT q.id, q.user_id, q.tier, q.months, q.price_usd, q.welcome_offer, q.source, q.created_at,
               p.full_name, p.phone, p.email,
               (SELECT m.tier FROM public.memberships m WHERE m.user_id = q.user_id AND m.is_active
                ORDER BY m.updated_at DESC LIMIT 1) AS current_tier
        FROM public.client_upgrade_requests q
        LEFT JOIN public.profiles p ON p.id = q.user_id
        WHERE q.status = 'open'
        LIMIT 50
      ) r), '[]'::jsonb),
    'new_members', COALESCE((
      SELECT jsonb_agg(row_to_json(r) ORDER BY r.created_at DESC) FROM (
        SELECT p.id AS user_id, p.full_name, p.phone, p.email, p.created_at, tp.goal
        FROM public.profiles p
        LEFT JOIN public.training_profiles tp ON tp.user_id = p.id
        WHERE p.created_at > now() - interval '72 hours'
          AND NOT EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = p.id AND ur.role::text <> 'user')
          AND NOT EXISTS (SELECT 1 FROM public.admin_inbox_dismissals d WHERE d.item_key = 'welcome:' || p.id)
        LIMIT 50
      ) r), '[]'::jsonb),
    'paid_without_program', COALESCE((
      SELECT jsonb_agg(row_to_json(r) ORDER BY r.since) FROM (
        SELECT m.user_id, m.tier, m.updated_at AS since, p.full_name, p.phone, p.email,
               j.status AS journey_status, j.failure_code
        FROM public.memberships m
        LEFT JOIN public.profiles p ON p.id = m.user_id
        LEFT JOIN public.client_customer_journeys j ON j.user_id = m.user_id
        WHERE m.is_active AND m.tier IN ('essential', 'premium', 'vip')
          AND NOT EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = m.user_id AND ur.role::text <> 'user')
          AND NOT EXISTS (
            SELECT 1 FROM public.client_program_assignments a
            WHERE a.client_id = m.user_id AND a.status IN ('active', 'scheduled')
          )
        LIMIT 50
      ) r), '[]'::jsonb),
    'expiring_soon', COALESCE((
      SELECT jsonb_agg(row_to_json(r) ORDER BY r.ends_at) FROM (
        SELECT m.user_id, m.tier, m.ends_at, m.billing_period_months, p.full_name, p.phone, p.email
        FROM public.memberships m
        LEFT JOIN public.profiles p ON p.id = m.user_id
        WHERE m.is_active AND m.tier IN ('essential', 'premium', 'vip')
          AND m.ends_at BETWEEN now() AND now() + interval '7 days'
          AND NOT EXISTS (
            SELECT 1 FROM public.admin_inbox_dismissals d
            WHERE d.item_key = 'renewal:' || m.user_id || ':' || to_char(m.ends_at, 'YYYY-MM-DD')
          )
        LIMIT 50
      ) r), '[]'::jsonb),
    'program_reviews', COALESCE((
      SELECT jsonb_agg(row_to_json(r) ORDER BY r.created_at DESC) FROM (
        SELECT v.id, v.client_id AS user_id, v.decision_state, v.reason_summary, v.created_at,
               p.full_name
        FROM public.training_assignment_reviews v
        LEFT JOIN public.profiles p ON p.id = v.client_id
        WHERE NOT COALESCE(v.is_reviewed, false)
          AND v.decision_state IN ('REVIEW_REQUIRED', 'BLOCKED_NO_EXACT_MATCH')
        LIMIT 30
      ) r), '[]'::jsonb),
    'safety_changes', COALESCE((
      SELECT jsonb_agg(row_to_json(r) ORDER BY r.created_at DESC) FROM (
        SELECT c.assignment_id, c.client_id AS user_id, p.full_name, a.name_ar AS program_name,
               count(*)::INT AS changes,
               count(*) FILTER (WHERE c.replacement_exercise_id IS NULL)::INT AS removed,
               array_agg(DISTINCT i) FILTER (WHERE i IS NOT NULL) AS injuries,
               max(c.created_at) AS created_at
        FROM public.assignment_safety_changes c
        LEFT JOIN public.profiles p ON p.id = c.client_id
        LEFT JOIN public.client_program_assignments a ON a.id = c.assignment_id
        LEFT JOIN LATERAL unnest(c.injuries) i ON true
        WHERE NOT c.reviewed
          AND NOT EXISTS (SELECT 1 FROM public.admin_inbox_dismissals d WHERE d.item_key = 'safety:' || c.assignment_id)
        GROUP BY c.assignment_id, c.client_id, p.full_name, a.name_ar
        LIMIT 50
      ) r), '[]'::jsonb),
    'awaiting_template', COALESCE((
      SELECT jsonb_agg(row_to_json(r) ORDER BY r.updated_at DESC) FROM (
        SELECT j.user_id, p.full_name, j.updated_at,
               tp.answers->>'gender' AS gender, COALESCE(tp.goal, tp.answers->>'goalId') AS goal_id,
               tp.answers->>'trainingEnvironment' AS environment, tp.answers->>'trainingLevel' AS level
        FROM public.client_customer_journeys j
        LEFT JOIN public.profiles p ON p.id = j.user_id
        LEFT JOIN public.training_profiles tp ON tp.user_id = j.user_id
        WHERE j.status = 'failed' AND j.failure_code = 'awaiting_coach_template'
          AND NOT EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = j.user_id AND ur.role::text <> 'user')
        LIMIT 50
      ) r), '[]'::jsonb)
  );
END;
$$;
REVOKE ALL ON FUNCTION public.admin_get_action_inbox() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_action_inbox() TO authenticated;

COMMIT;
