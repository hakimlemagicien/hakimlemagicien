-- Goal programs, phase 1 (owner decision 2026-11-30): «هدف واحد = برنامج واحد باسمه».
--
-- 1. Every quiz goal (gender × goal) gets its OWN copy of each template it uses today, named after the
--    goal («نساء · خصر أنحف · صالة · مبتدئ · 3 أيام»). The goal's place × level cells are re-pointed to
--    those copies. Content is copied 1:1 (weeks, days, exercises incl. activity_role), so no client sees
--    any difference; the coach can now change one goal without touching another.
-- 2. Published templates that no goal uses any more are archived (hidden, reversible, existing client
--    assignments keep their own snapshot). Tagged metadata.archived_by = 'goal_programs_phase1'.
-- 3. Fix: admin_clone_program_template now copies program_template_exercises.activity_role
--    (warm-up / main split was lost on every copy).
--
-- Re-runnable: cells already pointing at their goal's own program are skipped.

BEGIN;

CREATE TEMP TABLE _goal_label (gender text, goal_id text, label text) ON COMMIT DROP;
INSERT INTO _goal_label VALUES
  ('male', 'fat', 'خسارة الدهون'), ('male', 'muscle', 'بناء العضلات'), ('male', 'fitness', 'تحسين اللياقة'),
  ('male', 'athletic', 'جسم رياضي ومتناسق'), ('male', 'shape', 'تغيير شكل الجسم'), ('male', 'gain', 'زيادة وزن صحي'),
  ('female', 'fat', 'خسارة الدهون'), ('female', 'glutes', 'تكبير المؤخرة'), ('female', 'waist', 'خصر أنحف'),
  ('female', 'body', 'شد الجزء السفلي'), ('female', 'fit', 'تحسين القوام'), ('female', 'tone', 'شد الصدر والظهر');

DO $$
DECLARE
  r RECORD;
  v_src public.program_templates%ROWTYPE;
  v_new UUID;
  v_week RECORD;
  v_day RECORD;
  v_new_week UUID;
  v_new_day UUID;
  v_env TEXT;
  v_lvl TEXT;
  v_days INT;
  v_name TEXT;
  v_slug TEXT;
BEGIN
  FOR r IN
    SELECT DISTINCT a.gender, a.goal_id, a.template_id, gl.label
    FROM public.goal_template_assignments a
    JOIN _goal_label gl ON gl.gender = a.gender AND gl.goal_id = a.goal_id
    JOIN public.program_templates t ON t.id = a.template_id
    WHERE NOT (t.metadata->>'program_gender' IS NOT DISTINCT FROM a.gender
               AND t.metadata->>'program_goal' IS NOT DISTINCT FROM a.goal_id)
    ORDER BY a.gender, a.goal_id, a.template_id
  LOOP
    SELECT * INTO v_src FROM public.program_templates WHERE id = r.template_id;

    v_env := upper(COALESCE(v_src.metadata->'template_contract'->'variant'->>'environment',
                            v_src.metadata->>'training_location', 'GYM'));
    v_lvl := upper(COALESCE(v_src.metadata->'template_contract'->'variant'->>'level', v_src.level::text, 'BEGINNER'));
    v_days := COALESCE((v_src.metadata->'template_contract'->'variant'->>'days_per_week')::INT, v_src.days_per_week);
    v_name := (CASE r.gender WHEN 'female' THEN 'نساء' ELSE 'رجال' END) || ' · ' || r.label || ' · '
      || (CASE v_env WHEN 'HOME' THEN 'منزل' ELSE 'صالة' END) || ' · '
      || (CASE v_lvl WHEN 'INTERMEDIATE' THEN 'متوسط' WHEN 'ADVANCED' THEN 'متقدم' ELSE 'مبتدئ' END) || ' · '
      || v_days || ' أيام';
    v_slug := 'program-' || r.gender || '-' || r.goal_id || '-' || lower(v_env) || '-' || lower(v_lvl) || '-' || v_days || 'd';
    IF EXISTS (SELECT 1 FROM public.program_templates WHERE slug = v_slug) THEN
      v_slug := v_slug || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6);
    END IF;

    INSERT INTO public.program_templates (
      slug, name_ar, name_en, description_ar, goal, level, duration_weeks, days_per_week,
      is_published, version, metadata
    ) VALUES (
      v_slug, v_name, v_src.name_en, v_src.description_ar, v_src.goal, v_src.level,
      v_src.duration_weeks, v_src.days_per_week, true, 1,
      (v_src.metadata - 'canonical_sync' - 'phase9_key')
        || jsonb_build_object(
             'program_gender', r.gender,
             'program_goal', r.goal_id,
             'program_copy_of', v_src.id,
             'program_copy_of_slug', v_src.slug,
             'target_gender', r.gender,
             'version_group_id', gen_random_uuid()::text)
    )
    RETURNING id INTO v_new;

    FOR v_week IN SELECT * FROM public.program_template_weeks WHERE template_id = v_src.id ORDER BY week_number LOOP
      INSERT INTO public.program_template_weeks (template_id, week_number, title_ar, notes_ar)
      VALUES (v_new, v_week.week_number, v_week.title_ar, v_week.notes_ar)
      RETURNING id INTO v_new_week;
      FOR v_day IN SELECT * FROM public.program_template_days WHERE week_id = v_week.id ORDER BY day_number LOOP
        INSERT INTO public.program_template_days (
          week_id, day_number, day_type, title_ar, muscle_focus, estimated_minutes, estimated_calories
        ) VALUES (
          v_new_week, v_day.day_number, v_day.day_type, v_day.title_ar, v_day.muscle_focus,
          v_day.estimated_minutes, v_day.estimated_calories
        ) RETURNING id INTO v_new_day;
        INSERT INTO public.program_template_exercises (
          day_id, exercise_id, sort_order, sets, reps_min, reps_max, reps_label,
          rest_seconds, suggested_weight_kg, notes_ar, activity_role
        )
        SELECT v_new_day, exercise_id, sort_order, sets, reps_min, reps_max, reps_label,
               rest_seconds, suggested_weight_kg, notes_ar, activity_role
        FROM public.program_template_exercises WHERE day_id = v_day.id ORDER BY sort_order;
      END LOOP;
    END LOOP;

    UPDATE public.goal_template_assignments
    SET template_id = v_new, updated_at = now()
    WHERE gender = r.gender AND goal_id = r.goal_id AND template_id = r.template_id;
  END LOOP;
END $$;

-- 2. Archive published templates no goal uses (manual templates included, per owner decision).
UPDATE public.program_templates t
SET archived_at = now(),
    metadata = t.metadata || jsonb_build_object('archived_by', 'goal_programs_phase1'),
    updated_at = now()
WHERE t.archived_at IS NULL
  AND t.is_published
  AND NOT EXISTS (SELECT 1 FROM public.goal_template_assignments a WHERE a.template_id = t.id);

-- Safety net: every cell points at its own goal's live program, and copies kept every exercise.
DO $$
DECLARE bad INT; lost INT;
BEGIN
  SELECT count(*) INTO bad
  FROM public.goal_template_assignments a JOIN public.program_templates t ON t.id = a.template_id
  WHERE t.archived_at IS NOT NULL OR NOT t.is_published
     OR t.metadata->>'program_gender' IS DISTINCT FROM a.gender
     OR t.metadata->>'program_goal' IS DISTINCT FROM a.goal_id;
  IF bad > 0 THEN RAISE EXCEPTION 'goal programs: % cells not on their own live program', bad; END IF;

  SELECT count(*) INTO lost
  FROM public.program_templates c
  JOIN public.program_templates s ON s.id = (c.metadata->>'program_copy_of')::UUID
  WHERE (SELECT count(*) FROM public.program_template_weeks w JOIN public.program_template_days d ON d.week_id = w.id
           JOIN public.program_template_exercises e ON e.day_id = d.id WHERE w.template_id = c.id)
     <> (SELECT count(*) FROM public.program_template_weeks w JOIN public.program_template_days d ON d.week_id = w.id
           JOIN public.program_template_exercises e ON e.day_id = d.id WHERE w.template_id = s.id);
  IF lost > 0 THEN RAISE EXCEPTION 'goal programs: % copies differ from their source', lost; END IF;
END $$;

-- 3. Clone keeps the warm-up / main role of each exercise.
CREATE OR REPLACE FUNCTION public.admin_clone_program_template(
  p_id UUID,
  p_mode TEXT DEFAULT 'duplicate'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin UUID;
  v_src public.program_templates%ROWTYPE;
  v_new UUID;
  v_mode TEXT := lower(btrim(COALESCE(p_mode, 'duplicate')));
  v_slug TEXT;
  v_name TEXT;
  v_version INT;
  v_group TEXT;
  v_week RECORD;
  v_day RECORD;
  v_new_week UUID;
  v_new_day UUID;
BEGIN
  v_admin := public._require_admin();
  IF v_mode NOT IN ('duplicate', 'new_version') THEN
    RAISE EXCEPTION 'invalid_clone_mode' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_src FROM public.program_templates WHERE id = p_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;

  v_group := COALESCE(v_src.metadata->>'version_group_id', v_src.id::text);
  IF v_mode = 'duplicate' THEN
    v_slug := v_src.slug || '-copy-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6);
    v_name := v_src.name_ar || ' — نسخة';
    v_version := 1;
  ELSE
    v_slug := v_src.slug || '-v' || (v_src.version + 1)::text || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 4);
    v_name := v_src.name_ar;
    v_version := v_src.version + 1;
  END IF;

  INSERT INTO public.program_templates (
    slug, name_ar, name_en, description_ar, goal, level, duration_weeks, days_per_week,
    is_published, version, metadata
  ) VALUES (
    v_slug, v_name, v_src.name_en, v_src.description_ar, v_src.goal, v_src.level,
    v_src.duration_weeks, v_src.days_per_week, false, v_version,
    (v_src.metadata || jsonb_build_object(
      'version_group_id', v_group,
      'cloned_from', v_src.id,
      'clone_mode', v_mode
    ))
  )
  RETURNING id INTO v_new;

  IF v_mode = 'new_version' AND (v_src.metadata->>'version_group_id') IS NULL THEN
    UPDATE public.program_templates
    SET metadata = metadata || jsonb_build_object('version_group_id', v_group)
    WHERE id = v_src.id;
  END IF;

  FOR v_week IN
    SELECT * FROM public.program_template_weeks WHERE template_id = v_src.id ORDER BY week_number
  LOOP
    INSERT INTO public.program_template_weeks (template_id, week_number, title_ar, notes_ar)
    VALUES (v_new, v_week.week_number, v_week.title_ar, v_week.notes_ar)
    RETURNING id INTO v_new_week;

    FOR v_day IN
      SELECT * FROM public.program_template_days WHERE week_id = v_week.id ORDER BY day_number
    LOOP
      INSERT INTO public.program_template_days (
        week_id, day_number, day_type, title_ar, muscle_focus, estimated_minutes, estimated_calories
      ) VALUES (
        v_new_week, v_day.day_number, v_day.day_type, v_day.title_ar, v_day.muscle_focus,
        v_day.estimated_minutes, v_day.estimated_calories
      )
      RETURNING id INTO v_new_day;

      INSERT INTO public.program_template_exercises (
        day_id, exercise_id, sort_order, sets, reps_min, reps_max, reps_label,
        rest_seconds, suggested_weight_kg, notes_ar, activity_role
      )
      SELECT
        v_new_day, exercise_id, sort_order, sets, reps_min, reps_max, reps_label,
        rest_seconds, suggested_weight_kg, notes_ar, activity_role
      FROM public.program_template_exercises
      WHERE day_id = v_day.id
      ORDER BY sort_order;
    END LOOP;
  END LOOP;

  PERFORM public._write_audit_event(
    v_admin,
    v_admin,
    CASE WHEN v_mode = 'new_version' THEN 'program_template_versioned' ELSE 'program_template_duplicated' END,
    jsonb_build_object(
      'source_template_id', v_src.id,
      'new_template_id', v_new,
      'mode', v_mode,
      'version', v_version
    )
  );

  RETURN public.admin_get_program_template(v_new);
END;
$$;

COMMIT;
