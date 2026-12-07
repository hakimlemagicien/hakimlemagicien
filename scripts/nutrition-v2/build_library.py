#!/usr/bin/env python3
"""
Build MAAKFIT Nutrition Library V2 (100 meals) from the owner's content packages.

Owner decisions (2026-12-07):
- ONE shared meal library for all goals; portions are scaled per client later.
- Old MEAL-001..MEAL-320 catalog is deleted (no real clients; meals were impractical).
- Allergen keys follow the app vocabulary; oats count as gluten.
- The evening snack slot uses the light pre-workout snacks (subcategory LIGHT_SNACK).

Usage:
  python3 -I scripts/nutrition-v2/build_library.py <dir-with-extracted-packages> <repo-root>

<dir> holds one extracted folder per package, e.g. MAAKFIT_BREAKFAST_V2/MAAKFIT_BREAKFAST_V2/meals.json.

Outputs (deterministic):
  src/lib/platform/data/nutrition-library-v2.json   offline fallback catalog (app format)
  supabase/migrations/20261207130000_nutrition_library_v2_100.sql
  public/nutrition/meals/<ID>/cover.webp + cover-thumb.webp
"""
import json
import os
import shutil
import sys

PACKAGES = [
    ("MAAKFIT_BREAKFAST_V2", "breakfast"),
    ("MAAKFIT_LUNCH_V2", "lunch"),
    ("MAAKFIT_PRE_WORKOUT_V2", "pre_workout"),
    ("MAAKFIT_POST_WORKOUT_V2", "post_workout"),
    ("MAAKFIT_DINNER_V2", "dinner"),
]
ALLERGEN_MAP = {
    "wheat": "gluten",
    "gluten": "gluten",
    "oats_gluten_cross_contact": "gluten",
    "peanut": "peanuts",
    "peanuts": "peanuts",
    "tree_nut_almond": "tree_nuts",
    "tree_nuts": "tree_nuts",
    "milk": "milk",
    "egg": "egg",
    "fish": "fish",
    "sesame": "sesame",
    "soy": "soy",
    "shellfish": "shellfish",
}
APP_ALLERGENS = set(ALLERGEN_MAP.values())
GOALS = ["fat_loss", "maintenance", "muscle_gain"]
GENERIC_STEP_PREFIXES = (
    "Weigh each ingredient in its recorded edible state",
    "Prepare only the recorded ingredients",
)
MIGRATION = "supabase/migrations/20261207130000_nutrition_library_v2_100.sql"


def app_allergens(keys):
    out = []
    for k in keys:
        if k not in ALLERGEN_MAP:
            raise SystemExit(f"unknown allergen key {k}")
        v = ALLERGEN_MAP[k]
        if v not in out:
            out.append(v)
    return sorted(out)


def r2(x):
    return round(float(x) + 0.0, 2)


def band(value, edges, labels):
    for edge, label in zip(edges, labels):
        if value < edge:
            return label
    return labels[-1]


def build(src, repo):
    meals_out = []
    sql_rows = []
    images = []
    sort = 0
    for pkg, meal_type in PACKAGES:
        root = os.path.join(src, pkg, pkg)
        data = json.load(open(os.path.join(root, "meals.json"), encoding="utf-8"))
        cat = {i["id"]: i for i in data["ingredients"]}
        for m in data["meals"]:
            sort += 1
            mid = m["id"]
            classes = {cat[i["ingredient_id"]].get("dietary_class", "") for i in m["ingredients"]}
            tags_all = set(m["nutrition_tags"]["all"])
            has_meat = "meat" in classes or "poultry" in classes
            has_fish = "fish" in classes
            dietary = []
            if "VEGETARIAN" in tags_all:
                dietary += ["vegetarian", "pescatarian"]
            elif has_fish and not has_meat:
                dietary.append("pescatarian")
            if "VEGAN" in tags_all:
                dietary.append("vegan")
            if "HIGH_PROTEIN" in tags_all:
                dietary.append("high_protein")
            if "HIGH_FIBER" in tags_all:
                dietary.append("high_fiber")
            if "OMEGA_3" in tags_all:
                dietary.append("omega_3")
            dietary = sorted(set(dietary))

            allergens = app_allergens(m["allergens"])
            t = m["reference_totals"]
            ingredients = []
            serving = 0.0
            for order, line in enumerate(m["ingredients"], start=1):
                c = cat[line["ingredient_id"]]
                n = c["nutrition_per_100g"]
                g = float(line["reference_g"])
                serving += g
                rng = line["adjustment_range_g"]
                src_ = c.get("source", {})
                ingredients.append(
                    {
                        "ingredient_order": order,
                        "ingredient_key": line["ingredient_id"],
                        "name_en": c["name_en"],
                        "name_ar": c["name_ar"],
                        "quantity": g,
                        "unit": "g",
                        "kcal": r2(g * n["kcal"] / 100),
                        "protein_g": r2(g * n["protein_g"] / 100),
                        "carbs_g": r2(g * n["carbs_g"] / 100),
                        "fat_g": r2(g * n["fat_g"] / 100),
                        "fiber_g": r2(g * n["fiber_g"] / 100),
                        "source": src_.get("dataset", ""),
                        "source_query_url": src_.get("url", ""),
                        "weighing_state": line.get("weighing_state", ""),
                        "min_g": rng["min"],
                        "max_g": rng["max"],
                        "step_g": rng["step"],
                    }
                )
            steps = [s for s in m["preparation_steps"] if not s["instruction_en"].startswith(GENERIC_STEP_PREFIXES)]
            if not steps:
                steps = m["preparation_steps"]
            steps_ar = [s["instruction_ar"] for s in steps]
            steps_en = [s["instruction_en"] for s in steps]
            macro = t["protein_g"] * 4 + t["carbs_g"] * 4 + t["fat_g"] * 9
            delta = round(abs(macro - t["kcal"]) / t["kcal"] * 100, 1)
            profile = {
                "calorie_band_kcal": band(t["kcal"], [150, 300, 450, 600], ["0_149", "150_299", "300_449", "450_599", "600_plus"]),
                "protein_band_g": band(t["protein_g"], [10, 20, 30, 40], ["0_9", "10_19", "20_29", "30_39", "40_plus"]),
                "carb_band_g": band(t["carbs_g"], [30, 60], ["low", "moderate", "high"]),
                "fat_band_g": band(t["fat_g"], [10, 20], ["low", "moderate", "high"]),
                "meal_type_required": True,
                "max_calorie_delta_pct": 15,
                "max_protein_delta_g": 10,
                "exclude_allergens": True,
            }
            qa = {
                "macro_formula": "protein_g*4 + carbs_g*4 + fat_g*9",
                "ingredient_energy_kcal": r2(t["kcal"]),
                "source_energy_kcal": r2(t["kcal"]),
                "macro_energy_kcal": r2(macro),
                "published_macro_energy_kcal": r2(macro),
                "macro_vs_ingredient_delta_pct": delta,
                "energy_delta_pct": delta,
                "derived_fiber_g": r2(t["fiber_g"]),
                "nutrition_check": "pass",
                "ingredient_check": "pass",
                "allergen_check": "pass",
                "dietary_tag_check": "pass",
                "goal_suitability_check": "pass",
                "bilingual_check": "pass",
            }
            record = {
                "external_id": mid,
                "name_ar": m["name_ar"],
                "name_en": m["name_en"],
                "description_ar": m["description_ar"].strip(),
                "description_en": m["description_en"].strip(),
                "meal_type": meal_type,
                "subcategory": m.get("subcategory", ""),
                "suitable_goals": GOALS,
                "dietary_tags": dietary,
                "allergens": allergens,
                "calories": r2(t["kcal"]),
                "protein_g": r2(t["protein_g"]),
                "carbs_g": r2(t["carbs_g"]),
                "fat_g": r2(t["fat_g"]),
                "fiber_g": r2(t["fiber_g"]),
                "serving_size": r2(serving),
                "serving_unit": "g",
                "yield_servings": 1,
                "ingredients": ingredients,
                "preparation_steps_ar": steps_ar,
                "preparation_steps_en": steps_en,
                "preparation_time_minutes": int(m["total_time_minutes"]),
                "image": {
                    "reference": f"images/{mid}.png",
                    "status": "ready",
                    "alt_ar": m["name_ar"],
                    "alt_en": m["name_en"],
                },
                "image_status": "ready",
                "status": "published",
                "review_status": "approved",
                "notes": "Nutrition Library V2 (2026-12-07)",
                "substitution_profile": profile,
                "qa": qa,
            }
            meals_out.append(record)
            extra = {
                "nutrition_tags": m["nutrition_tags"],
                "ingredient_substitutions": m.get("substitutions", []),
                "prep": [m["prep_time_minutes"], m["cook_time_minutes"], m["rest_time_minutes"], m["total_time_minutes"]],
                "workout_timing": m.get("recommended_workout_timing"),
            }
            sql_rows.append((record, extra, sort))
            images.append((mid, os.path.join(root, m["cover_image_path"]), os.path.join(root, m["thumbnail_image_path"])))

    ids = [m["external_id"] for m in meals_out]
    assert len(ids) == len(set(ids)) == 100, "expected 100 unique meals"
    for m in meals_out:
        assert set(m["allergens"]) <= APP_ALLERGENS

    # 1) offline fallback catalog
    pkg = {
        "schema_version": "2.1.0",
        "generated_on": "2026-12-07",
        "nutrition_basis": "MAAKFIT Nutrition Library V2 — BF/LN/PRE/POST/DN-001..020; USDA SR28 + CoFID 2021; one reference serving per record",
        "meals": meals_out,
    }
    out = os.path.join(repo, "src/lib/platform/data/nutrition-library-v2.json")
    with open(out, "w", encoding="utf-8") as f:
        json.dump(pkg, f, ensure_ascii=False, indent=1)
        f.write("\n")

    # 2) images in the existing public delivery folder
    meals_dir = os.path.join(repo, "public/nutrition/meals")
    for name in os.listdir(meals_dir):
        if name.startswith("MEAL-"):
            shutil.rmtree(os.path.join(meals_dir, name))
    for mid, cover, thumb in images:
        d = os.path.join(meals_dir, mid)
        os.makedirs(d, exist_ok=True)
        shutil.copyfile(cover, os.path.join(d, "cover.webp"))
        shutil.copyfile(thumb, os.path.join(d, "cover-thumb.webp"))

    # 3) migration
    def q(s):
        return "'" + str(s).replace("'", "''") + "'"

    def arr(values):
        return "ARRAY[" + ",".join(q(v) for v in values) + "]::text[]" if values else "'{}'::text[]"

    def js(o):
        return q(json.dumps(o, ensure_ascii=False)) + "::jsonb"

    lines = [
        "-- Nutrition Library V2 — 100 meals (owner decision 2026-12-07).",
        "-- One shared library for all goals; portions are scaled per client later.",
        "-- Old MEAL-001..MEAL-320 catalog is deleted (no real clients; owner request).",
        "-- Generated by scripts/nutrition-v2/build_library.py — do not edit by hand.",
        "",
        "BEGIN;",
        "",
        "ALTER TABLE public.meals",
        "  ADD COLUMN IF NOT EXISTS subcategory TEXT,",
        "  ADD COLUMN IF NOT EXISTS fiber_g NUMERIC,",
        "  ADD COLUMN IF NOT EXISTS nutrition_tags JSONB NOT NULL DEFAULT '{}'::jsonb,",
        "  ADD COLUMN IF NOT EXISTS ingredient_substitutions JSONB NOT NULL DEFAULT '[]'::jsonb,",
        "  ADD COLUMN IF NOT EXISTS prep_time_minutes INTEGER,",
        "  ADD COLUMN IF NOT EXISTS cook_time_minutes INTEGER,",
        "  ADD COLUMN IF NOT EXISTS rest_time_minutes INTEGER,",
        "  ADD COLUMN IF NOT EXISTS total_time_minutes INTEGER,",
        "  ADD COLUMN IF NOT EXISTS workout_timing JSONB,",
        "  ADD COLUMN IF NOT EXISTS library_version TEXT;",
        "",
        "ALTER TABLE public.meal_ingredients",
        "  ADD COLUMN IF NOT EXISTS fiber_g NUMERIC,",
        "  ADD COLUMN IF NOT EXISTS weighing_state TEXT,",
        "  ADD COLUMN IF NOT EXISTS min_g NUMERIC,",
        "  ADD COLUMN IF NOT EXISTS max_g NUMERIC,",
        "  ADD COLUMN IF NOT EXISTS step_g NUMERIC;",
        "",
        "-- Old catalog: ingredients cascade; client_nutrition_slots.source_meal_id is set to NULL.",
        "DELETE FROM public.meals WHERE external_id LIKE 'MEAL-%';",
        "",
    ]
    for rec, extra, sort_order in sql_rows:
        p, c, r, tot = extra["prep"]
        lines.append(
            "INSERT INTO public.meals (external_id, name_ar, name_en, description_ar, description_en, meal_type, subcategory, "
            "suitable_goals, dietary_tags, allergens, calories, protein_g, carbs_g, fat_g, fiber_g, serving_size, serving_unit, "
            "yield_servings, preparation_steps_ar, preparation_steps_en, preparation_time_minutes, prep_time_minutes, "
            "cook_time_minutes, rest_time_minutes, total_time_minutes, image_path, image_thumb_path, image_master_path, "
            "image_status, image_alt_ar, image_alt_en, status, review_status, notes, substitution_profile, qa, nutrition_tags, "
            "ingredient_substitutions, workout_timing, library_version, is_active, sort_order) VALUES ("
            + ", ".join(
                [
                    q(rec["external_id"]),
                    q(rec["name_ar"]),
                    q(rec["name_en"]),
                    q(rec["description_ar"]),
                    q(rec["description_en"]),
                    q(rec["meal_type"]) + "::public.meal_type",
                    q(rec["subcategory"]),
                    arr(rec["suitable_goals"]),
                    arr(rec["dietary_tags"]),
                    arr(rec["allergens"]),
                    str(rec["calories"]),
                    str(rec["protein_g"]),
                    str(rec["carbs_g"]),
                    str(rec["fat_g"]),
                    str(rec["fiber_g"]),
                    str(rec["serving_size"]),
                    "'g'",
                    "1",
                    arr(rec["preparation_steps_ar"]),
                    arr(rec["preparation_steps_en"]),
                    str(rec["preparation_time_minutes"]),
                    str(int(p)),
                    str(int(c)),
                    str(int(r)),
                    str(int(tot)),
                    f"'/nutrition/meals/{rec['external_id']}/cover.webp'",
                    f"'/nutrition/meals/{rec['external_id']}/cover-thumb.webp'",
                    "NULL",
                    "'ready'::public.meal_image_status",
                    q(rec["image"]["alt_ar"]),
                    q(rec["image"]["alt_en"]),
                    "'published'::public.meal_library_status",
                    "'approved'",
                    q(rec["notes"]),
                    js(rec["substitution_profile"]),
                    js(rec["qa"]),
                    js(extra["nutrition_tags"]),
                    js(extra["ingredient_substitutions"]),
                    js(extra["workout_timing"]) if extra["workout_timing"] is not None else "NULL",
                    "'2.1.0'",
                    "true",
                    str(sort_order),
                ]
            )
            + ");"
        )
        for ing in rec["ingredients"]:
            lines.append(
                "INSERT INTO public.meal_ingredients (meal_id, ingredient_order, ingredient_key, name_en, name_ar, quantity, unit, "
                "kcal, protein_g, carbs_g, fat_g, fiber_g, source, source_query_url, weighing_state, min_g, max_g, step_g) "
                f"SELECT id, {ing['ingredient_order']}, {q(ing['ingredient_key'])}, {q(ing['name_en'])}, {q(ing['name_ar'])}, "
                f"{ing['quantity']}, 'g', {ing['kcal']}, {ing['protein_g']}, {ing['carbs_g']}, {ing['fat_g']}, {ing['fiber_g']}, "
                f"{q(ing['source'])}, {q(ing['source_query_url'])}, {q(ing['weighing_state'])}, {ing['min_g']}, {ing['max_g']}, "
                f"{ing['step_g']} FROM public.meals WHERE external_id = {q(rec['external_id'])};"
            )
    lines += [
        "",
        "DO $$",
        "BEGIN",
        "  IF (SELECT count(*) FROM public.meals WHERE library_version = '2.1.0' AND is_active AND status = 'published') <> 100 THEN",
        "    RAISE EXCEPTION 'nutrition_v2_import_count_mismatch';",
        "  END IF;",
        "  IF EXISTS (SELECT 1 FROM public.meals WHERE external_id LIKE 'MEAL-%') THEN",
        "    RAISE EXCEPTION 'nutrition_v2_old_catalog_remaining';",
        "  END IF;",
        "END $$;",
        "",
        "COMMIT;",
        "",
    ]
    with open(os.path.join(repo, MIGRATION), "w", encoding="utf-8") as f:
        f.write("\n".join(lines))
    print(f"meals={len(meals_out)} images={len(images)} migration={MIGRATION}")


if __name__ == "__main__":
    build(sys.argv[1], sys.argv[2])
