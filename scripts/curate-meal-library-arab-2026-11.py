#!/usr/bin/env python3
"""Meal library curation for the Arab daily routine (owner decision 2026-11-30: quality over quantity).

Rules (same for the bundled catalog and the database migration it writes):
- ARCHIVE meals whose foreign ingredient is visible in the photo (tofu, tempeh, edamame, kale, corn tortilla,
  black beans, ricotta, cod, quinoa), and meals built on expensive fruit only (avocado, blueberries, mango)
  with no other fix. Archived = status 'archived', is_active false: hidden from clients, reversible.
- FIX meals whose foreign ingredient is not visible, keeping the same photo:
    lime juice -> lemon juice (same grams)
    soy milk   -> nonfat milk (same grams; adds the milk allergen, drops the vegan tag)
    soy sauce  -> garlic (max 6 g; merged into existing garlic, max +4 g)
  then recompute macros, calories (P*4 + C*4 + F*9), fiber, QA energy fields, substitution bands,
  allergens and texts (AR/EN name, description, steps, image alt).

Usage: python3 scripts/curate-meal-library-arab-2026-11.py  (rewrites the JSON + the migration file)
"""

from __future__ import annotations

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CATALOG = ROOT / "src/lib/platform/data/nutrition-library-v2.json"
MIGRATION = ROOT / "supabase/migrations/20261130120000_meal_library_arab_curation.sql"

VISIBLE_FOREIGN = {
    "tofu_firm", "tempeh_cooked", "edamame_cooked", "kale_cooked", "corn_tortilla",
    "black_beans_cooked", "ricotta_part_skim", "cod_cooked", "quinoa_cooked",
}
INVISIBLE_FIX = {"soy_sauce", "soy_milk", "lime_juice", "flaxseed", "chia_seeds"}
PRICEY = {"avocado", "blueberries", "mango"}
SOY_KEYS = {"soy_sauce", "soy_milk", "tofu_firm", "tempeh_cooked", "edamame_cooked"}

TEXT_FIELDS = ["name_ar", "name_en", "description_ar", "description_en"]
LIST_FIELDS = ["preparation_steps_ar", "preparation_steps_en"]

AR_SAUCE = [
    ("صلصة صويا قليلة الصوديوم", "ثوم طازج"),
    ("صلصة الصويا", "الثوم"),
    ("صلصة صويا", "ثوم"),
    ("والصويا", "والثوم"),
    ("بالصويا", "بالثوم"),
    ("الصويا", "الثوم"),
]
AR_MILK = [
    ("حليب صويا سادة", "حليب خالي الدسم"),
    ("حليب الصويا", "الحليب"),
    ("حليب صويا", "حليب"),
]
AR_LIME = [("الليمون الأخضر", "الليمون"), ("ليمون أخضر", "ليمون")]
EN_SAUCE = [
    (r"low-sodium soy sauce", "garlic"),
    (r"Low-Sodium Soy Sauce", "Garlic"),
    (r"soy sauce", "garlic"),
    (r"Soy Sauce", "Garlic"),
    (r"ginger-soy", "ginger-garlic"),
    (r"Ginger-Soy", "Ginger-Garlic"),
    (r"\bsoy\b", "garlic"),
    (r"\bSoy\b", "Garlic"),
]
EN_MILK = [
    (r"plain soy milk", "nonfat milk"),
    (r"soy milk", "milk"),
    (r"Soy Milk", "Milk"),
    (r"\bsoy\b", "milk"),
    (r"\bSoy\b", "Milk"),
]
EN_LIME = [(r"\blime\b", "lemon"), (r"\bLime\b", "Lemon")]


def classify(meal: dict) -> str:
    keys = {i["ingredient_key"] for i in meal["ingredients"]}
    if keys & VISIBLE_FOREIGN:
        return "archive"
    if keys & INVISIBLE_FIX:
        return "fix"
    if keys & PRICEY:
        return "archive"
    return "keep"


def reference_rows(meals: list[dict]) -> dict[str, dict]:
    refs: dict[str, dict] = {}
    for meal in meals:
        for ing in meal["ingredients"]:
            key = ing["ingredient_key"]
            if key in {"lemon_juice", "milk_nonfat", "garlic"} and key not in refs and ing["unit"] == "g":
                refs[key] = ing
    assert set(refs) == {"lemon_juice", "milk_nonfat", "garlic"}, refs.keys()
    return refs


def scaled(ref: dict, quantity: float, order: int) -> dict:
    factor = quantity / ref["quantity"]
    row = dict(ref)
    row["ingredient_order"] = order
    row["quantity"] = round(quantity, 1)
    for field in ("kcal", "protein_g", "carbs_g", "fat_g", "fiber_g"):
        if field in ref and ref[field] is not None:
            row[field] = round(ref[field] * factor, 2)
    return row


def swap_ingredients(meal: dict, refs: dict[str, dict]) -> set[str]:
    swapped: set[str] = set()
    out: list[dict] = []
    ings = meal["ingredients"]
    garlic_idx = next((n for n, i in enumerate(ings) if i["ingredient_key"] == "garlic"), None)
    extra_garlic = 0.0
    for ing in ings:
        key = ing["ingredient_key"]
        if key == "lime_juice":
            out.append(scaled(refs["lemon_juice"], ing["quantity"], ing["ingredient_order"]))
            swapped.add("lime")
        elif key == "soy_milk":
            out.append(scaled(refs["milk_nonfat"], ing["quantity"], ing["ingredient_order"]))
            swapped.add("milk")
        elif key == "soy_sauce":
            swapped.add("sauce")
            if garlic_idx is not None:
                extra_garlic += min(ing["quantity"], 4.0)
            else:
                out.append(scaled(refs["garlic"], min(ing["quantity"], 6.0), ing["ingredient_order"]))
        else:
            out.append(ing)
    if extra_garlic:
        for n, ing in enumerate(out):
            if ing["ingredient_key"] == "garlic":
                out[n] = scaled(refs["garlic"], ing["quantity"] + extra_garlic, ing["ingredient_order"])
                break
    out.sort(key=lambda i: i["ingredient_order"])
    for n, ing in enumerate(out, start=1):
        ing["ingredient_order"] = n
    meal["ingredients"] = out
    return swapped


def band(value: float, cuts: list[tuple[float, str]], last: str) -> str:
    for limit, label in cuts:
        if value < limit:
            return label
    return last


def recompute(meal: dict) -> None:
    ings = meal["ingredients"]
    p = round(sum(i["protein_g"] for i in ings), 1)
    c = round(sum(i["carbs_g"] for i in ings), 1)
    f = round(sum(i["fat_g"] for i in ings), 1)
    kcal = round(sum(i["kcal"] for i in ings), 1)
    fiber = round(sum(i.get("fiber_g") or 0 for i in ings), 1)
    calories = float(round(p * 4 + c * 4 + f * 9))
    meal.update(protein_g=p, carbs_g=c, fat_g=f, calories=calories)
    delta = round(abs(calories - kcal) / kcal * 100, 2) if kcal else 0.0
    qa = meal.get("qa") or {}
    qa.update(
        ingredient_energy_kcal=kcal,
        macro_energy_kcal=calories,
        macro_vs_ingredient_delta_pct=delta,
        source_energy_kcal=kcal,
        published_macro_energy_kcal=calories,
        energy_delta_pct=delta,
        derived_fiber_g=fiber,
    )
    meal["qa"] = qa
    sp = meal.get("substitution_profile") or {}
    sp.update(
        calorie_band_kcal=band(calories, [(300, "under_300"), (450, "300_449"), (600, "450_599")], "600_plus"),
        protein_band_g=band(p, [(20, "under_20"), (30, "20_29"), (40, "30_39")], "40_plus"),
        carb_band_g=band(c, [(25, "low"), (50, "moderate")], "high"),
        fat_band_g=band(f, [(8, "low"), (18, "moderate")], "high"),
    )
    meal["substitution_profile"] = sp
    keys = {i["ingredient_key"] for i in ings}
    allergens = [a for a in meal["allergens"] if a != "soy" or keys & SOY_KEYS]
    if "milk_nonfat" in keys and "milk" not in allergens:
        allergens.append("milk")
    meal["allergens"] = allergens
    if "milk_nonfat" in keys:
        meal["dietary_tags"] = [t for t in meal["dietary_tags"] if t != "vegan"]


def rewrite_texts(meal: dict, swapped: set[str]) -> None:
    def ar(text: str) -> str:
        if "milk" in swapped:
            for a, b in AR_MILK:
                text = text.replace(a, b)
        if "sauce" in swapped:
            for a, b in AR_SAUCE:
                text = text.replace(a, b)
        if "lime" in swapped:
            for a, b in AR_LIME:
                text = text.replace(a, b)
        text = text.replace("بالثوم والثوم", "بالثوم").replace("والثوم والثوم", "والثوم")
        return text

    def en(text: str) -> str:
        if "milk" in swapped:
            for a, b in EN_MILK:
                text = re.sub(a, b, text)
        if "sauce" in swapped:
            for a, b in EN_SAUCE:
                text = re.sub(a, b, text)
        if "lime" in swapped:
            for a, b in EN_LIME:
                text = re.sub(a, b, text)
        return re.sub(r"\b(garlic)([ -])garlic\b", r"\1", text, flags=re.I)

    for field in TEXT_FIELDS:
        if meal.get(field):
            meal[field] = (ar if field.endswith("_ar") else en)(meal[field])
    for field in LIST_FIELDS:
        meal[field] = [(ar if field.endswith("_ar") else en)(s) for s in meal.get(field) or []]
    image = meal.get("image") or {}
    if image.get("alt_ar"):
        image["alt_ar"] = ar(image["alt_ar"])
    if image.get("alt_en"):
        image["alt_en"] = en(image["alt_en"])


def q(value: str | None) -> str:
    if value is None:
        return "NULL"
    return "'" + str(value).replace("'", "''") + "'"


def arr(values: list[str]) -> str:
    return "ARRAY[]::text[]" if not values else "ARRAY[" + ",".join(q(v) for v in values) + "]::text[]"


def js(value: object) -> str:
    return q(json.dumps(value, ensure_ascii=False, separators=(",", ":"))) + "::jsonb"


def main() -> None:
    package = json.loads(CATALOG.read_text(encoding="utf-8"))
    meals = package["meals"]
    if any(m.get("status") == "archived" for m in meals):
        raise SystemExit("catalog already curated — refusing to run twice")
    refs = reference_rows(meals)
    archived: list[str] = []
    fixed: list[dict] = []
    for meal in meals:
        kind = classify(meal)
        if kind == "archive":
            meal["status"] = "archived"
            archived.append(meal["external_id"])
        elif kind == "fix":
            swapped = swap_ingredients(meal, refs)
            if swapped:
                recompute(meal)
                rewrite_texts(meal, swapped)
                fixed.append(meal)
    CATALOG.write_text(json.dumps(package, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    lines = [
        "-- Meal library curation for the Arab daily routine (owner decision 2026-11-30: quality over quantity).",
        "-- Generated by scripts/curate-meal-library-arab-2026-11.py — do not edit by hand.",
        f"-- Archives {len(archived)} meals (hidden from clients, reversible) and fixes {len(fixed)} meals whose",
        "-- foreign ingredient does not show in the photo (lime -> lemon, soy milk -> nonfat milk, soy sauce -> garlic),",
        "-- with macros, calories, allergens, bands and texts recomputed. Photos are unchanged.",
        "",
        "BEGIN;",
        "",
        "UPDATE public.meals SET status = 'archived', is_active = false, updated_at = now()",
        "WHERE external_id IN (" + ", ".join(q(x) for x in archived) + ");",
        "",
    ]
    for meal in fixed:
        image = meal.get("image") or {}
        lines.append(f"-- {meal['external_id']}")
        lines.append(
            "UPDATE public.meals SET "
            f"name_ar = {q(meal['name_ar'])}, name_en = {q(meal['name_en'])}, "
            f"description_ar = {q(meal.get('description_ar'))}, description_en = {q(meal.get('description_en'))}, "
            f"preparation_steps_ar = {arr(meal['preparation_steps_ar'])}, "
            f"preparation_steps_en = {arr(meal['preparation_steps_en'])}, "
            f"image_alt_ar = {q(image.get('alt_ar'))}, image_alt_en = {q(image.get('alt_en'))}, "
            f"calories = {meal['calories']}, protein_g = {meal['protein_g']}, carbs_g = {meal['carbs_g']}, "
            f"fat_g = {meal['fat_g']}, allergens = {arr(meal['allergens'])}, "
            f"dietary_tags = {arr(meal['dietary_tags'])}, "
            f"substitution_profile = {js(meal['substitution_profile'])}, qa = {js(meal['qa'])}, updated_at = now() "
            f"WHERE external_id = {q(meal['external_id'])};"
        )
        lines.append(
            "DELETE FROM public.meal_ingredients WHERE meal_id = "
            f"(SELECT id FROM public.meals WHERE external_id = {q(meal['external_id'])});"
        )
        values = []
        for ing in meal["ingredients"]:
            values.append(
                "("
                + ", ".join(
                    [
                        str(ing["ingredient_order"]), q(ing["ingredient_key"]), q(ing["name_en"]), q(ing["name_ar"]),
                        str(ing["quantity"]), q(ing["unit"]), str(ing["kcal"]), str(ing["protein_g"]),
                        str(ing["carbs_g"]), str(ing["fat_g"]), q(ing.get("source")), q(ing.get("source_query_url")),
                    ]
                )
                + ")"
            )
        lines.append(
            "INSERT INTO public.meal_ingredients (meal_id, ingredient_order, ingredient_key, name_en, name_ar, "
            "quantity, unit, kcal, protein_g, carbs_g, fat_g, source, source_query_url)\n"
            "SELECT m.id, v.* FROM public.meals m, (VALUES\n  " + ",\n  ".join(values) + "\n) AS v(ingredient_order, "
            "ingredient_key, name_en, name_ar, quantity, unit, kcal, protein_g, carbs_g, fat_g, source, source_query_url)\n"
            f"WHERE m.external_id = {q(meal['external_id'])};"
        )
        lines.append("")
    lines += ["COMMIT;", ""]
    MIGRATION.write_text("\n".join(lines), encoding="utf-8")
    print(f"archived={len(archived)} fixed={len(fixed)} kept_as_is={len(meals) - len(archived) - len(fixed)}")


if __name__ == "__main__":
    main()
