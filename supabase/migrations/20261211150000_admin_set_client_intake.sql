-- Admin: correct a client's training intake (quiz answers) from the client page.
-- Covers fields with no existing admin RPC: training place, training days per week,
-- injuries, main challenge and target weight. Goal, biometrics and allergies keep
-- their own RPCs (admin_set_client_training_goal, admin_set_client_nutrition_profile_inputs,
-- admin_set_client_nutrition_allergy). Gender is intentionally NOT editable here.
--
-- Does not assign or regenerate a program: the coach presses «تحديث البرنامج» afterwards,
-- which runs the existing auto-assign path (goal matrix, no repeated session in a week,
-- gender media rule).

BEGIN;

CREATE OR REPLACE FUNCTION public.admin_set_client_intake(
  p_client_id UUID,
  p_patch JSONB,
  p_reason TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin UUID;
  v_reason TEXT := btrim(COALESCE(p_reason, ''));
  v_patch JSONB := COALESCE(p_patch, '{}'::jsonb);
  v_set JSONB := '{}'::jsonb;
  v_before JSONB;
  v_env TEXT;
  v_days INT;
  v_injuries JSONB;
  v_challenge TEXT;
  v_target NUMERIC;
  v_item TEXT;
BEGIN
  v_admin := public._require_staff_permission('training.manage');

  IF p_client_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_client_id) THEN
    RAISE EXCEPTION 'invalid_client' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(v_patch) <> 'object' THEN
    RAISE EXCEPTION 'invalid_patch' USING ERRCODE = '22023';
  END IF;
  IF char_length(v_reason) < 5 THEN
    RAISE EXCEPTION 'reason_required' USING ERRCODE = '22023';
  END IF;

  IF v_patch ? 'trainingEnvironment' THEN
    v_env := lower(btrim(COALESCE(v_patch->>'trainingEnvironment', '')));
    IF v_env NOT IN ('home', 'gym', 'anywhere') THEN
      RAISE EXCEPTION 'intake_environment_invalid' USING ERRCODE = '22023';
    END IF;
    v_set := v_set || jsonb_build_object('trainingEnvironment', v_env);
  END IF;

  IF v_patch ? 'trainingDaysPerWeek' THEN
    IF jsonb_typeof(v_patch->'trainingDaysPerWeek') <> 'number' THEN
      RAISE EXCEPTION 'intake_days_invalid' USING ERRCODE = '22023';
    END IF;
    v_days := (v_patch->>'trainingDaysPerWeek')::numeric::int;
    -- Must match STRATEGY_SUPPORTED_DAYS_PER_WEEK in src/lib/platform/strategy-matrix/constants.ts
    IF v_days NOT IN (2, 3, 4, 5) THEN
      RAISE EXCEPTION 'intake_days_invalid' USING ERRCODE = '22023';
    END IF;
    v_set := v_set || jsonb_build_object('trainingDaysPerWeek', v_days);
  END IF;

  IF v_patch ? 'injuryIds' THEN
    IF jsonb_typeof(v_patch->'injuryIds') <> 'array' THEN
      RAISE EXCEPTION 'intake_injuries_invalid' USING ERRCODE = '22023';
    END IF;
    v_injuries := '[]'::jsonb;
    FOR v_item IN SELECT DISTINCT jsonb_array_elements_text(v_patch->'injuryIds') LOOP
      -- Must match InjuryId in src/components/quiz/InjuriesScreen.tsx
      IF v_item NOT IN ('none', 'knee', 'shoulder', 'elbow', 'lower_back', 'ankle') THEN
        RAISE EXCEPTION 'intake_injuries_invalid' USING ERRCODE = '22023';
      END IF;
      IF v_item <> 'none' THEN
        v_injuries := v_injuries || to_jsonb(v_item);
      END IF;
    END LOOP;
    IF jsonb_array_length(v_injuries) = 0 THEN
      v_injuries := '["none"]'::jsonb;
    END IF;
    v_set := v_set || jsonb_build_object('injuryIds', v_injuries);
  END IF;

  IF v_patch ? 'challengeId' THEN
    v_challenge := NULLIF(lower(btrim(COALESCE(v_patch->>'challengeId', ''))), '');
    -- Must match QUIZ_CHALLENGE_LABELS_AR in src/lib/platform/client-quiz-answers.ts
    IF v_challenge IS NOT NULL AND v_challenge NOT IN (
      'belly', 'glutes', 'muscle', 'arms', 'chest', 'legs',
      'weight', 'consistency', 'time', 'energy', 'motivation'
    ) THEN
      RAISE EXCEPTION 'intake_challenge_invalid' USING ERRCODE = '22023';
    END IF;
    v_set := v_set || jsonb_build_object('challengeId', v_challenge);
  END IF;

  IF v_patch ? 'targetWeightKg' THEN
    IF v_patch->'targetWeightKg' IS NULL OR jsonb_typeof(v_patch->'targetWeightKg') = 'null' THEN
      v_set := v_set || jsonb_build_object('targetWeightKg', NULL);
    ELSE
      IF jsonb_typeof(v_patch->'targetWeightKg') <> 'number' THEN
        RAISE EXCEPTION 'intake_target_weight_invalid' USING ERRCODE = '22023';
      END IF;
      v_target := round((v_patch->>'targetWeightKg')::numeric, 1);
      IF v_target NOT BETWEEN 35 AND 300 THEN
        RAISE EXCEPTION 'intake_target_weight_invalid' USING ERRCODE = '22023';
      END IF;
      v_set := v_set || jsonb_build_object('targetWeightKg', v_target);
    END IF;
  END IF;

  IF v_set = '{}'::jsonb THEN
    RAISE EXCEPTION 'intake_nothing_to_update' USING ERRCODE = '22023';
  END IF;

  SELECT COALESCE(answers, '{}'::jsonb) INTO v_before
  FROM public.training_profiles WHERE user_id = p_client_id;

  INSERT INTO public.training_profiles AS tp (user_id, full_name, goal, answers, completed_at, updated_at)
  SELECT p_client_id, profile.full_name, profile.goal, v_set, now(), now()
  FROM public.profiles AS profile WHERE profile.id = p_client_id
  ON CONFLICT (user_id) DO UPDATE SET
    answers = COALESCE(tp.answers, '{}'::jsonb) || v_set,
    training_type = CASE WHEN v_env IS NOT NULL THEN v_env ELSE tp.training_type END,
    updated_at = now();

  IF v_env IS NOT NULL THEN
    UPDATE public.profiles SET training_type = v_env, updated_at = now() WHERE id = p_client_id;
  END IF;

  PERFORM public._write_audit_event(
    v_admin,
    p_client_id,
    'client_intake_updated',
    jsonb_build_object(
      'fields', (SELECT jsonb_agg(k) FROM jsonb_object_keys(v_set) AS k),
      'before', (
        SELECT COALESCE(jsonb_object_agg(k, v_before->k), '{}'::jsonb)
        FROM jsonb_object_keys(v_set) AS k
      ),
      'after', v_set,
      'reason', v_reason
    )
  );

  RETURN jsonb_build_object('client_id', p_client_id, 'updated', v_set);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_client_intake(UUID, JSONB, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_client_intake(UUID, JSONB, TEXT) TO authenticated, service_role;

COMMENT ON FUNCTION public.admin_set_client_intake(UUID, JSONB, TEXT)
  IS 'Audited admin correction of client intake (place, days, injuries, challenge, target weight). Does not regenerate a program.';

COMMIT;
