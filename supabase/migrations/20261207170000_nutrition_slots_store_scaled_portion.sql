-- Nutrition V2: stored plan slots keep the client's scaled portion (owner request 2026-12-07).
-- _nutrition_insert_slots_from_payload is used by automatic assignment and by swaps. Before this, the slot
-- rows always held the library meal's standard totals, so the eaten-today counter did not match the scaled
-- plan the client sees. Body = current Production/Staging definition; only the macro columns changed.

BEGIN;

CREATE OR REPLACE FUNCTION public._nutrition_insert_slots_from_payload(p_assignment_id uuid, p_slots jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_item JSONB;
  v_meal public.meals%ROWTYPE;
  v_key TEXT;
BEGIN
  FOR v_item IN SELECT * FROM jsonb_array_elements(COALESCE(p_slots, '[]'::jsonb))
  LOOP
    v_key := v_item->>'slot_key';
    SELECT * INTO v_meal
    FROM public.meals
    WHERE external_id = v_item->>'source_external_id'
      AND status = 'published'
      AND is_active IS TRUE
    LIMIT 1;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'meal_not_assignable' USING ERRCODE = '22023';
    END IF;
    IF COALESCE((v_item->>'servings')::NUMERIC, 1) <= 0 THEN
      RAISE EXCEPTION 'invalid_servings' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.client_nutrition_slots (
      assignment_id, slot_key, slot_label, time_label, hour, minute, sort_order, display_order,
      source_meal_id, source_external_id, name_ar, name_en, meal_type,
      calories, protein_g, carbs_g, fat_g, serving_size, serving_unit,
      servings, planned_servings, allergens,
      slot_state, slot_role, satisfied_by_slot_key, serving_policy, counts_toward_day_totals
    ) VALUES (
      p_assignment_id,
      v_key,
      COALESCE(v_item->>'slot_label', v_key),
      COALESCE(v_item->>'time_label', ''),
      COALESCE((v_item->>'hour')::INT, 8),
      COALESCE((v_item->>'minute')::INT, 0),
      COALESCE((v_item->>'sort_order')::INT, 0),
      COALESCE((v_item->>'display_order')::INT, (v_item->>'sort_order')::INT, 0),
      v_meal.id, v_meal.external_id, v_meal.name_ar, v_meal.name_en, v_meal.meal_type::TEXT,
      -- Per-ingredient scaled portion (2026-12-07): when the plan sends the scaled meal snapshot with its
      -- ingredient grams, store those totals so the eaten-today counter matches what the client sees.
      -- Bounded to 0.25x..3x of the library meal so a payload can never invent arbitrary values.
      CASE WHEN v_item ? 'ingredient_portions'
            AND (v_item->'meal_snapshot'->>'calories')::NUMERIC BETWEEN v_meal.calories * 0.25 AND v_meal.calories * 3
           THEN (v_item->'meal_snapshot'->>'calories')::NUMERIC ELSE v_meal.calories END,
      CASE WHEN v_item ? 'ingredient_portions'
            AND (v_item->'meal_snapshot'->>'calories')::NUMERIC BETWEEN v_meal.calories * 0.25 AND v_meal.calories * 3
           THEN (v_item->'meal_snapshot'->>'protein_g')::NUMERIC ELSE v_meal.protein_g END,
      CASE WHEN v_item ? 'ingredient_portions'
            AND (v_item->'meal_snapshot'->>'calories')::NUMERIC BETWEEN v_meal.calories * 0.25 AND v_meal.calories * 3
           THEN (v_item->'meal_snapshot'->>'carbs_g')::NUMERIC ELSE v_meal.carbs_g END,
      CASE WHEN v_item ? 'ingredient_portions'
            AND (v_item->'meal_snapshot'->>'calories')::NUMERIC BETWEEN v_meal.calories * 0.25 AND v_meal.calories * 3
           THEN (v_item->'meal_snapshot'->>'fat_g')::NUMERIC ELSE v_meal.fat_g END,
      CASE WHEN v_item ? 'ingredient_portions'
            AND (v_item->'meal_snapshot'->>'calories')::NUMERIC BETWEEN v_meal.calories * 0.25 AND v_meal.calories * 3
           THEN COALESCE((v_item->'meal_snapshot'->>'serving_size')::NUMERIC, v_meal.serving_size) ELSE v_meal.serving_size END,
      v_meal.serving_unit,
      COALESCE((v_item->>'servings')::NUMERIC, 1),
      COALESCE((v_item->>'planned_servings')::NUMERIC, (v_item->>'servings')::NUMERIC, 1),
      COALESCE(v_meal.allergens, '{}'),
      COALESCE(v_item->>'slot_state', 'ACTIVE'),
      NULLIF(v_item->>'slot_role', ''),
      NULLIF(v_item->>'satisfied_by_slot_key', ''),
      NULLIF(v_item->>'serving_policy', ''),
      COALESCE((v_item->>'counts_toward_day_totals')::BOOLEAN, true)
    );
  END LOOP;
END;
$function$;

COMMIT;
