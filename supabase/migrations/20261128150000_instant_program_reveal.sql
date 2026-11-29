-- Instant program reveal (conversion strategy, 2026-11-28).
--   * No artificial 2-hour preparation wait: the program is matched on the first app open.
--     (The assessment chat already shows a short "preparing your plan" step.)
--   * The free preview reports how many exercises were swapped for a safe alternative, so the
--     app can show real personalization proof ("استبدلت 3 تمارين بسبب إصابة الركبة").

BEGIN;

-- Allow 0 = instant (was 1..1440).
ALTER TABLE public.product_runtime_settings
  DROP CONSTRAINT IF EXISTS product_runtime_settings_first_app_preparation_minutes_check;
ALTER TABLE public.product_runtime_settings
  ADD CONSTRAINT product_runtime_settings_first_app_preparation_minutes_check
  CHECK (first_app_preparation_minutes BETWEEN 0 AND 1440);

-- Admin save RPC clamped the value to >= 1; let it store 0.
DO $$
DECLARE v_def TEXT; v_new TEXT;
BEGIN
  IF to_regprocedure('public.admin_save_runtime_settings(jsonb)') IS NULL THEN RETURN; END IF;
  v_def := pg_get_functiondef('public.admin_save_runtime_settings(jsonb)'::regprocedure);
  v_new := replace(v_def,
    $s$(p_payload->>'first_app_preparation_minutes')::INT,first_app_preparation_minutes),1),1440)$s$,
    $s$(p_payload->>'first_app_preparation_minutes')::INT,first_app_preparation_minutes),0),1440)$s$);
  IF v_new <> v_def THEN EXECUTE v_new; END IF;
END $$;

UPDATE public.product_runtime_settings
SET first_app_preparation_minutes = 0, updated_at = now()
WHERE singleton = true;

DO $$
DECLARE
  v_def TEXT;
  v_new TEXT;
BEGIN
  IF to_regprocedure('public.client_get_my_training_preview()') IS NULL THEN
    RETURN;
  END IF;
  v_def := pg_get_functiondef('public.client_get_my_training_preview()'::regprocedure);
  IF v_def LIKE '%safety_adjusted%' THEN
    RETURN;
  END IF;
  v_new := replace(
    v_def,
    $s$RETURN jsonb_build_object('reason','ok','current_week_number',v_week,$s$,
    $s$RETURN jsonb_build_object('reason','ok','current_week_number',v_week,
    'safety_adjusted',(SELECT count(*) FROM public.client_program_exercises x
      JOIN public.client_program_days d ON d.id=x.day_id
      JOIN public.client_program_weeks w ON w.id=d.week_id
      WHERE w.assignment_id=v_row.id AND x.notes_ar LIKE '%بديل آمن%'),$s$
  );
  IF v_new = v_def THEN
    RAISE EXCEPTION 'client_get_my_training_preview: return anchor not found';
  END IF;
  EXECUTE v_new;
END $$;

COMMIT;
