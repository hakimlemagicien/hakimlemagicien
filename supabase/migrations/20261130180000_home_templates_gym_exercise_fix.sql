-- Home templates: remove gym-only exercises and in-day repeats (owner review 2026-11-30).
-- Home = bodyweight, dumbbells and bands; cable / machine / barbell are gym-only.
-- Mirrors src/lib/platform/training-templates/pilot-4/definitions.ts and phase9/sequence-pack.ts,
-- guarded by template-integrity.test.ts. Targets rows by template, day, exercise and sort order,
-- across every week. Re-runnable: a second run finds nothing to change.

BEGIN;

CREATE TEMP TABLE _home_fix (slug text, day_number int, sort_order int, old_id text, new_id text,
  reps_min int, reps_max int) ON COMMIT DROP;

INSERT INTO _home_fix VALUES
  -- Muscle gain · beginner · home: triceps cable pushdown -> overhead dumbbell extension
  ('MUSCLE_GAIN_FOUNDATION_BEGINNER_HOME_3D', 1, NULL, 'TR-001', 'TR-003', NULL, NULL),
  -- lat pulldown machine -> one-arm dumbbell row; barbell hip thrust -> bodyweight glute bridge
  ('MUSCLE_GAIN_FOUNDATION_BEGINNER_HOME_3D', 5, NULL, 'BA-006', 'BA-014', NULL, NULL),
  ('MUSCLE_GAIN_FOUNDATION_BEGINNER_HOME_3D', 5, NULL, 'GL-001', 'GL-019', NULL, NULL),
  -- push-up activation on lower / full-body days -> bodyweight squat (push-up stays a main on day 5)
  ('MUSCLE_GAIN_FOUNDATION_BEGINNER_HOME_3D', 3, 2, 'CH-004', 'WU-017', 10, 12),
  ('MUSCLE_GAIN_FOUNDATION_BEGINNER_HOME_3D', 5, 2, 'CH-004', 'WU-017', 10, 12),
  -- Athletic · beginner · home: lat pulldown machine -> one-arm dumbbell row
  ('ATHLETIC_PERFORMANCE_FOUNDATION_BEGINNER_HOME_3D', 3, NULL, 'BA-006', 'BA-014', NULL, NULL),
  -- Athletic · intermediate · home: walking lunge was both the power block and a main -> reverse lunge
  ('ATHLETIC_PERFORMANCE_PROGRESS_INTERMEDIATE_HOME_4D', 5, 4, 'LE-007', 'LE-008', NULL, NULL);

UPDATE public.program_template_exercises te
SET exercise_id = new_ex.id,
    reps_min = COALESCE(f.reps_min, te.reps_min),
    reps_max = COALESCE(f.reps_max, te.reps_max),
    updated_at = now()
FROM _home_fix f
JOIN public.program_templates t ON t.slug = f.slug
JOIN public.program_template_weeks w ON w.template_id = t.id
JOIN public.program_template_days d ON d.week_id = w.id AND d.day_number = f.day_number
JOIN public.exercises old_ex ON old_ex.external_id = f.old_id
JOIN public.exercises new_ex ON new_ex.external_id = f.new_id
WHERE te.day_id = d.id
  AND te.exercise_id = old_ex.id
  AND (f.sort_order IS NULL OR te.sort_order = f.sort_order);

-- Safety net: abort if any published home template still holds a gym-only exercise.
DO $$
DECLARE bad int;
BEGIN
  SELECT count(*) INTO bad
  FROM public.program_templates t
  JOIN public.program_template_weeks w ON w.template_id = t.id
  JOIN public.program_template_days d ON d.week_id = w.id
  JOIN public.program_template_exercises te ON te.day_id = d.id
  JOIN public.exercises e ON e.id = te.exercise_id
  WHERE t.is_published AND t.archived_at IS NULL AND t.slug LIKE '%\_HOME\_%'
    AND NOT ('HOME' = ANY (e.location_compatibility) OR 'NO_EQUIPMENT' = ANY (e.location_compatibility));
  IF bad > 0 THEN
    RAISE EXCEPTION 'home templates still contain % gym-only exercise rows', bad;
  END IF;
END $$;

COMMIT;
