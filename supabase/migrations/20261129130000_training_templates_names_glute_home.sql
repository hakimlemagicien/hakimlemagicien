-- Training templates audit fixes (owner request 2026-11-29).
--   1. Clear names: 33 of 37 template names were descriptions ("مقاومة منزلية + مشي سريع 10 د …").
--      Every published template is renamed «الهدف · المستوى · المكان · N أيام». The old name is kept in
--      metadata.legacy_name_ar. Active/scheduled client assignments that still carry the old template
--      name get the new one, so clients see the same clear name.
--   2. Coverage gap: a woman choosing «تكبير المؤخرة» at home got a generic body-recomposition program
--      because no HOME glute template existed. Two HOME glute templates are created from the GYM glute
--      templates (same days, sets, reps, roles); every GYM-only exercise is replaced with a home-friendly
--      one from the same movement family (explicit coach mapping first, then same substitution group,
--      then same muscle).

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Home glute templates (idempotent: skipped when the slug already exists)
-- ---------------------------------------------------------------------------
CREATE TEMP TABLE _glute_home_map (src_slug TEXT, src_ext TEXT, dst_ext TEXT) ON COMMIT DROP;
INSERT INTO _glute_home_map VALUES
  -- beginner (from GLUTE_FOCUS_FOUNDATION_BEGINNER_GYM_3D)
  ('GLUTE_FOCUS_FOUNDATION_BEGINNER_GYM_3D', 'GL-001', 'GL-008'),  -- hip thrust → banded bridge
  ('GLUTE_FOCUS_FOUNDATION_BEGINNER_GYM_3D', 'GL-003', 'GL-021'),  -- cable kickback → standing kickback
  ('GLUTE_FOCUS_FOUNDATION_BEGINNER_GYM_3D', 'BA-023', 'GL-019'),  -- RDL → cup glute bridge
  ('GLUTE_FOCUS_FOUNDATION_BEGINNER_GYM_3D', 'GL-007', 'GL-010'),  -- abduction machine → clamshell
  ('GLUTE_FOCUS_FOUNDATION_BEGINNER_GYM_3D', 'LE-004', 'LE-013'),  -- leg press → step-up
  ('GLUTE_FOCUS_FOUNDATION_BEGINNER_GYM_3D', 'GL-006', 'GL-014'),  -- single-leg thrust → donkey kick
  ('GLUTE_FOCUS_FOUNDATION_BEGINNER_GYM_3D', 'CH-012', 'CH-004'),  -- chest press machine → push-up
  ('GLUTE_FOCUS_FOUNDATION_BEGINNER_GYM_3D', 'BA-016', 'BA-013'),  -- seated cable row → DB bent row
  -- intermediate (from GLUTE_FOCUS_PROGRESS_INTERMEDIATE_GYM_4D)
  ('GLUTE_FOCUS_PROGRESS_INTERMEDIATE_GYM_4D', 'GL-001', 'GL-008'),
  ('GLUTE_FOCUS_PROGRESS_INTERMEDIATE_GYM_4D', 'BA-023', 'GL-017'),  -- RDL → kettlebell swing
  ('GLUTE_FOCUS_PROGRESS_INTERMEDIATE_GYM_4D', 'LE-001', 'LE-003'),  -- back squat → goblet squat
  ('GLUTE_FOCUS_PROGRESS_INTERMEDIATE_GYM_4D', 'GL-003', 'GL-021'),
  ('GLUTE_FOCUS_PROGRESS_INTERMEDIATE_GYM_4D', 'LE-009', 'LE-042'),  -- leg extension → wall sit
  ('GLUTE_FOCUS_PROGRESS_INTERMEDIATE_GYM_4D', 'GL-007', 'GL-024'),  -- abduction machine → band side walk
  ('GLUTE_FOCUS_PROGRESS_INTERMEDIATE_GYM_4D', 'BA-006', 'BA-014'),  -- lat pulldown → one-arm DB row
  ('GLUTE_FOCUS_PROGRESS_INTERMEDIATE_GYM_4D', 'BA-016', 'BA-013'),
  ('GLUTE_FOCUS_PROGRESS_INTERMEDIATE_GYM_4D', 'GL-006', 'GL-014'),
  ('GLUTE_FOCUS_PROGRESS_INTERMEDIATE_GYM_4D', 'LE-005', 'LE-013'),  -- hack squat → step-up
  ('GLUTE_FOCUS_PROGRESS_INTERMEDIATE_GYM_4D', 'CH-012', 'CH-004'),
  ('GLUTE_FOCUS_PROGRESS_INTERMEDIATE_GYM_4D', 'BA-010', 'BA-013'),
  ('GLUTE_FOCUS_PROGRESS_INTERMEDIATE_GYM_4D', 'BA-017', 'BA-014');

DO $$
DECLARE
  v_pair RECORD;
  v_src public.program_templates%ROWTYPE;
  v_new_id UUID;
  v_week RECORD;
  v_new_week UUID;
  v_day RECORD;
  v_new_day UUID;
  v_ex RECORD;
  v_dst UUID;
  v_home_elig JSONB := '{"rules": ["HOME_ENVIRONMENT"], "review_conditions": ["HOME_CLIENT_CAPABILITY_REVIEW_REQUIRED"], "equipment_requirements": [], "capability_requirements": [], "environment_requirements": ["HOME"], "unknown_required_capability_policy": "REVIEW_REQUIRED"}';
BEGIN
  FOR v_pair IN
    SELECT * FROM (VALUES
      ('GLUTE_FOCUS_FOUNDATION_BEGINNER_GYM_3D', 'GLUTE_FOCUS_FOUNDATION_BEGINNER_HOME_3D',
       'مبتدئة/مبتدئ في المنزل لتكبير وشد الألوية — دمبل وأشرطة مقاومة، مع دعم سفلي وجذع.'),
      ('GLUTE_FOCUS_PROGRESS_INTERMEDIATE_GYM_4D', 'GLUTE_FOCUS_PROGRESS_INTERMEDIATE_HOME_4D',
       'متوسط في المنزل لتكبير الألوية بحجم أعلى — دمبل وكيتل بيل وأشرطة، مع دعم علوي متوازن.')
    ) AS p(src_slug, dst_slug, description)
  LOOP
    CONTINUE WHEN EXISTS (SELECT 1 FROM public.program_templates WHERE slug = v_pair.dst_slug);
    SELECT * INTO v_src FROM public.program_templates WHERE slug = v_pair.src_slug;
    CONTINUE WHEN NOT FOUND;

    INSERT INTO public.program_templates (slug, name_ar, name_en, description_ar, goal, level, duration_weeks,
      days_per_week, is_published, version, metadata)
    VALUES (
      v_pair.dst_slug,
      v_src.name_ar,  -- renamed below with every other template
      replace(COALESCE(v_src.name_en, ''), 'GYM', 'HOME'),
      v_pair.description,
      v_src.goal, v_src.level, v_src.duration_weeks, v_src.days_per_week, true, 1,
      jsonb_set(jsonb_set(jsonb_set(jsonb_set(
        v_src.metadata - 'phase9_key' - 'phase9_import'
          || jsonb_build_object('training_location', 'HOME', 'equipment', 'home',
                                'derived_from_slug', v_src.slug, 'derived_reason', 'HOME_GLUTE_COVERAGE_2026_11_29'),
        '{template_contract,variant,environment}', '"HOME"'),
        '{template_contract,eligibility}', v_home_elig),
        '{template_contract,admin_summary}',
        to_jsonb(replace(COALESCE(v_src.metadata->'template_contract'->>'admin_summary', ''), 'GYM', 'HOME'))),
        '{template_contract,target_audience}', to_jsonb(v_pair.description))
    )
    RETURNING id INTO v_new_id;

    FOR v_week IN SELECT * FROM public.program_template_weeks WHERE template_id = v_src.id ORDER BY week_number LOOP
      INSERT INTO public.program_template_weeks (template_id, week_number, title_ar, notes_ar)
      VALUES (v_new_id, v_week.week_number, v_week.title_ar, v_week.notes_ar)
      RETURNING id INTO v_new_week;

      FOR v_day IN SELECT * FROM public.program_template_days WHERE week_id = v_week.id ORDER BY day_number LOOP
        INSERT INTO public.program_template_days (week_id, day_number, day_type, title_ar, muscle_focus,
          estimated_minutes, estimated_calories)
        VALUES (v_new_week, v_day.day_number, v_day.day_type, v_day.title_ar, v_day.muscle_focus,
          v_day.estimated_minutes, v_day.estimated_calories)
        RETURNING id INTO v_new_day;

        FOR v_ex IN
          SELECT x.*, e.external_id AS ext, e.location_compatibility AS loc, e.substitution_group AS grp,
                 e.primary_muscle_canonical AS muscle
          FROM public.program_template_exercises x JOIN public.exercises e ON e.id = x.exercise_id
          WHERE x.day_id = v_day.id ORDER BY x.sort_order
        LOOP
          v_dst := NULL;
          IF 'HOME' = ANY (COALESCE(v_ex.loc, '{}')) THEN
            v_dst := v_ex.exercise_id;
          ELSE
            -- explicit coach mapping (skip when that exercise is already in the day)
            SELECT e.id INTO v_dst FROM _glute_home_map m JOIN public.exercises e ON e.external_id = m.dst_ext
            WHERE m.src_slug = v_src.slug AND m.src_ext = v_ex.ext AND e.is_active
              AND NOT EXISTS (SELECT 1 FROM public.program_template_exercises o WHERE o.day_id = v_new_day AND o.exercise_id = e.id)
            LIMIT 1;
            -- same family, then same muscle
            IF v_dst IS NULL THEN
              SELECT c.id INTO v_dst FROM public.exercises c
              WHERE c.is_active AND 'HOME' = ANY (COALESCE(c.location_compatibility, '{}'))
                AND c.external_id NOT LIKE 'EX-%'
                AND (v_src.level::text <> 'beginner' OR COALESCE(c.beginner_eligible, true))
                AND (c.substitution_group = v_ex.grp OR c.primary_muscle_canonical = v_ex.muscle)
                AND NOT EXISTS (SELECT 1 FROM public.program_template_exercises o WHERE o.day_id = v_new_day AND o.exercise_id = c.id)
              ORDER BY CASE WHEN c.substitution_group = v_ex.grp THEN 0 ELSE 1 END, COALESCE(c.sort_order, 9999), c.external_id
              LIMIT 1;
            END IF;
          END IF;
          CONTINUE WHEN v_dst IS NULL;
          INSERT INTO public.program_template_exercises (day_id, exercise_id, sort_order, sets, reps_min, reps_max,
            reps_label, rest_seconds, suggested_weight_kg, notes_ar, activity_role)
          VALUES (v_new_day, v_dst, v_ex.sort_order, v_ex.sets, v_ex.reps_min, v_ex.reps_max, v_ex.reps_label,
            v_ex.rest_seconds, NULL, v_ex.notes_ar, v_ex.activity_role);
        END LOOP;
      END LOOP;
    END LOOP;
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- 2. Clear names for every published template
-- ---------------------------------------------------------------------------
WITH named AS (
  SELECT t.id, t.name_ar AS old_name,
    concat_ws(' · ',
      CASE COALESCE(t.metadata->'template_contract'->>'primary_strategy', t.metadata->>'primary_strategy')
        WHEN 'FAT_LOSS' THEN 'خسارة الدهون'
        WHEN 'MUSCLE_GAIN' THEN 'بناء العضلات'
        WHEN 'GLUTE_FOCUS' THEN 'تكبير المؤخرة'
        WHEN 'BODY_RECOMPOSITION' THEN 'شد وتناسق الجسم'
        WHEN 'GENERAL_FITNESS' THEN 'لياقة عامة'
        WHEN 'ATHLETIC_PERFORMANCE' THEN 'أداء رياضي'
        WHEN 'STRENGTH' THEN 'القوة'
        WHEN 'ENDURANCE' THEN 'التحمل'
        WHEN 'HEALTHY_AGING_ACTIVE_LIFE' THEN 'حياة نشطة وصحية'
        WHEN 'MOBILITY_FUNCTIONAL' THEN 'الحركة والمرونة'
        ELSE NULL END,
      CASE upper(COALESCE(t.metadata->'template_contract'->'variant'->>'level', t.level::text))
        WHEN 'BEGINNER' THEN 'مبتدئ' WHEN 'INTERMEDIATE' THEN 'متوسط' WHEN 'ADVANCED' THEN 'متقدم' ELSE NULL END,
      CASE upper(COALESCE(t.metadata->'template_contract'->'variant'->>'environment', t.metadata->>'training_location'))
        WHEN 'HOME' THEN 'منزل' WHEN 'GYM' THEN 'صالة' ELSE NULL END,
      COALESCE((t.metadata->'template_contract'->'variant'->>'days_per_week')::INT, t.days_per_week)::TEXT || ' أيام'
    ) AS new_name
  FROM public.program_templates t
  WHERE t.is_published AND t.archived_at IS NULL
    AND COALESCE(t.metadata->'template_contract'->>'primary_strategy', t.metadata->>'primary_strategy') IS NOT NULL
),
upd_assign AS (
  UPDATE public.client_program_assignments a
  SET name_ar = n.new_name, updated_at = now()
  FROM named n
  WHERE a.source_template_id = n.id AND a.status IN ('active', 'scheduled')
    AND a.name_ar = n.old_name AND n.new_name <> n.old_name
  RETURNING a.id
)
UPDATE public.program_templates t
SET name_ar = n.new_name,
    metadata = CASE WHEN t.metadata ? 'legacy_name_ar' THEN t.metadata
                    ELSE t.metadata || jsonb_build_object('legacy_name_ar', n.old_name) END,
    updated_at = now()
FROM named n
WHERE t.id = n.id AND n.new_name <> t.name_ar;

COMMIT;
