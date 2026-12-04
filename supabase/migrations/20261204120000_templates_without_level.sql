-- One template per goal × place × days — no per-level templates (owner decision 2026-12-04).
--   * The quiz no longer asks the client's level or training days. Days are asked in «تماريني» (the journey
--     already waits in needs_training_days until client_set_preferred_training_days), and the level comes from
--     the client's own training (calibration + progression engine), so templates no longer split by level.
--   * goal_template_assignments keeps its level column (old functions read it), but every link is mirrored to
--     the three levels by a trigger, so a template linked once serves every client of that goal × place × days.
--   * _finalize_customer_journey no longer filters by level.

BEGIN;

-- 1) Mirror every mapping change to the other two levels.
CREATE OR REPLACE FUNCTION public._goal_template_mirror_levels()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_level TEXT;
BEGIN
  IF pg_trigger_depth() > 1 THEN RETURN NULL; END IF;
  IF TG_OP = 'DELETE' THEN
    DELETE FROM public.goal_template_assignments
    WHERE gender = OLD.gender AND goal_id = OLD.goal_id AND environment = OLD.environment AND days = OLD.days
      AND level <> OLD.level;
    RETURN NULL;
  END IF;
  IF TG_OP = 'UPDATE' AND (OLD.days IS DISTINCT FROM NEW.days OR OLD.environment IS DISTINCT FROM NEW.environment) THEN
    DELETE FROM public.goal_template_assignments
    WHERE gender = OLD.gender AND goal_id = OLD.goal_id AND environment = OLD.environment AND days = OLD.days
      AND level <> OLD.level;
  END IF;
  FOREACH v_level IN ARRAY ARRAY['BEGINNER', 'INTERMEDIATE', 'ADVANCED'] LOOP
    CONTINUE WHEN v_level = NEW.level;
    INSERT INTO public.goal_template_assignments (gender, goal_id, environment, level, days, template_id, source, updated_by, updated_at)
    VALUES (NEW.gender, NEW.goal_id, NEW.environment, v_level, NEW.days, NEW.template_id, NEW.source, NEW.updated_by, NEW.updated_at)
    ON CONFLICT (gender, goal_id, environment, level, days) DO UPDATE
      SET template_id = EXCLUDED.template_id, source = EXCLUDED.source,
          updated_by = EXCLUDED.updated_by, updated_at = EXCLUDED.updated_at;
  END LOOP;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public._goal_template_mirror_levels() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_goal_template_mirror_levels ON public.goal_template_assignments;
CREATE TRIGGER trg_goal_template_mirror_levels
AFTER INSERT OR UPDATE OR DELETE ON public.goal_template_assignments
FOR EACH ROW EXECUTE FUNCTION public._goal_template_mirror_levels();

-- 2) Existing links: each goal × place × days keeps one template (beginner's first) for all levels.
WITH pick AS (
  SELECT DISTINCT ON (gender, goal_id, environment, days) gender, goal_id, environment, days, template_id, source, updated_by, updated_at
  FROM public.goal_template_assignments
  ORDER BY gender, goal_id, environment, days,
           CASE level WHEN 'BEGINNER' THEN 1 WHEN 'INTERMEDIATE' THEN 2 ELSE 3 END
), lv AS (SELECT unnest(ARRAY['BEGINNER', 'INTERMEDIATE', 'ADVANCED']) AS level)
INSERT INTO public.goal_template_assignments (gender, goal_id, environment, level, days, template_id, source, updated_by, updated_at)
SELECT p.gender, p.goal_id, p.environment, lv.level, p.days, p.template_id, p.source, p.updated_by, p.updated_at
FROM pick p CROSS JOIN lv
ON CONFLICT (gender, goal_id, environment, level, days) DO UPDATE
  SET template_id = EXCLUDED.template_id;

-- 3) Matching ignores the level.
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
  -- (gender × quiz goal × place × days — no level since 2026-12-04). No automatic substitute: an unmapped cell waits for the coach.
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
    AND t.is_published IS TRUE AND t.archived_at IS NULL
    AND EXISTS (SELECT 1 FROM public.program_template_weeks w WHERE w.template_id = t.id)
  -- Phase 3 (2026-12-01): a cell may hold several versions by training days. Take the version with the
  -- client's days; otherwise the closest one below; otherwise the smallest above.
  ORDER BY CASE WHEN m.days <= COALESCE(v_requested_days, 0) THEN 0 ELSE 1 END,
           CASE WHEN m.days <= COALESCE(v_requested_days, 0) THEN -m.days ELSE m.days END,
           m.level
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

COMMIT;
