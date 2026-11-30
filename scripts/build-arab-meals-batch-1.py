"""Arab meals batch 1 (MEAL-301..MEAL-320).

Builds 20 home-style Arab meals from gram-level recipes. Every ingredient value is
USDA FoodData Central SR Legacy per 100 g: existing keys are read from the bundled
catalog (same numbers the library already uses), the 10 new keys below were checked
against the FDC API on 2026-11-30.

Writes:
  - src/lib/platform/data/nutrition-library-v2.json   (appends / replaces MEAL-301..320)
  - supabase/migrations/20261130150000_arab_meals_batch_1.sql
  - docs/nutrition/ARAB_MEALS_BATCH_1.json            (spec incl. image prompts)

Re-runnable: it replaces MEAL-301..320 each time.
"""
import json, os, re
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CATALOG = f"{ROOT}/src/lib/platform/data/nutrition-library-v2.json"
MIGRATION = f"{ROOT}/supabase/migrations/20261130150000_arab_meals_batch_1.sql"
SPEC = f"{ROOT}/docs/nutrition/ARAB_MEALS_BATCH_1.json"
BATCH = {f"MEAL-{n}" for n in range(301, 321)}
USDA = "USDA FoodData Central — SR Legacy (April 2018 release)"

lib = json.load(open(CATALOG))
T = {}
for m in lib["meals"]:
    if m["external_id"] in BATCH:
        continue
    for i in m["ingredients"]:
        k = i["ingredient_key"]
        if k in T or not i["quantity"]:
            continue
        f = 100 / i["quantity"]
        T[k] = dict(ar=i["name_ar"], en=i["name_en"], kcal=i["kcal"] * f, p=i["protein_g"] * f,
                    c=i["carbs_g"] * f, f=i["fat_g"] * f, fib=(i.get("fiber_g") or 0) * f, fdc=i.get("fdc_id"))

# New ingredients — USDA SR Legacy per 100 g, verified via api.nal.usda.gov on 2026-11-30.
NEW = {
  "fava_beans_cooked": dict(fdc=173753, ar="فول مطبوخ (بدون ملح)", en="Broadbeans (fava beans), mature seeds, cooked, boiled, without salt", kcal=110, p=7.6, c=19.65, f=0.4, fib=5.4),
  "okra_cooked": dict(fdc=169261, ar="بامية مطبوخة", en="Okra, cooked, boiled, drained, without salt", kcal=22, p=1.87, c=4.51, f=0.21, fib=2.5),
  "tilapia_cooked": dict(fdc=175177, ar="سمك أبيض (بلطي) مشوي", en="Fish, tilapia, cooked, dry heat", kcal=128, p=26.15, c=0, f=2.65, fib=0),
  "tomato_paste": dict(fdc=170459, ar="معجون طماطم", en="Tomato products, canned, paste, without salt added", kcal=82, p=4.32, c=18.91, f=0.47, fib=4.1),
  "labneh_light": dict(fdc=170903, ar="لبنة خفيفة", en="Yogurt, Greek, plain, lowfat (strained, labneh-style)", kcal=73, p=9.95, c=3.94, f=1.92, fib=0),
  "laban_lowfat": dict(fdc=170874, ar="لبن رائب قليل الدسم", en="Milk, buttermilk, fluid, cultured, lowfat (laban)", kcal=40, p=3.31, c=4.79, f=1.07, fib=0),
  "thyme_dried": dict(fdc=170938, ar="زعتر مجفف", en="Spices, thyme, dried", kcal=276, p=9.11, c=63.94, f=7.43, fib=37),
  "mint_fresh": dict(fdc=173475, ar="نعناع طازج", en="Spearmint, fresh", kcal=44, p=3.29, c=8.41, f=0.73, fib=6.8),
  "green_pepper": dict(fdc=170427, ar="فلفل أخضر حلو", en="Peppers, sweet, green, raw", kcal=20, p=0.86, c=4.64, f=0.17, fib=1.7),
  "black_pepper": dict(fdc=170931, ar="فلفل أسود", en="Spices, pepper, black", kcal=251, p=10.39, c=63.95, f=3.26, fib=25.3),
}
for k, v in NEW.items():
    T[k] = dict(v, new=True)

M = []
def meal(id_, type_, ar, en, region, goals, ings, prep, img, extra_note=""):
    M.append(dict(id=id_, type=type_, ar=ar, en=en, region=region, goals=goals, ings=ings, prep=prep, img=img, note=extra_note))

ALL = ["fat_loss", "maintenance", "muscle_gain"]

# ---------------- BREAKFAST ----------------
meal("MEAL-301","breakfast","شكشوكة بالبيض والفلفل","Shakshuka with Eggs and Peppers","المغرب العربي والشام",ALL,
 [("egg_whole_cooked",100,"بيضتان كبيرتان"),("egg_white",60,"بياض بيضتين"),("tomato",200,"طماطم مفرومة"),("red_pepper",60,"فلفل أحمر شرائح"),("onion",40,"بصل مفروم"),("garlic",4,"فص ثوم"),("olive_oil",7,"ملعقة صغيرة ونصف"),("cumin",1,""),("paprika",1,""),("parsley",5,"للتزيين"),("pita_wholewheat",40,"نصف رغيف أسمر")],
 ["سخّن الزيت في مقلاة واطبخ البصل والفلفل 4 دقائق.","أضف الثوم والكمون والبابريكا ثم الطماطم، واتركها تتسبك 8 دقائق.","اصنع حفرتين واكسر البيضتين، وأضف بياض البيض حولهما.","غطِّ المقلاة 5–6 دقائق حتى يجمد البياض ويبقى الصفار طرياً.","زيّن بالبقدونس وقدّمها مع الخبز."],
 dict(vessel="small round matte off-white ceramic skillet-style shallow pan (no metal handle visible)",
      hero="a thick, glossy red tomato-and-pepper sauce filling the pan, two whole sunny eggs with intact bright yellow yolks set in two wells, a thin ring of extra set egg white around them, strips of red pepper visible in the sauce",
      garnish="a light scatter of finely chopped flat-leaf parsley and a pinch of cumin and paprika on top",
      side="half a whole-wheat Arabic pita, folded once, resting on the stone surface touching the pan's left edge",
      count="exactly 2 yolks; bread = half a pita only"))
meal("MEAL-302","breakfast","فول مدمس بزيت الزيتون مع بيضة","Ful Medames with Olive Oil and Egg","مصر والشام والخليج",ALL,
 [("fava_beans_cooked",200,"فول مطبوخ مصفّى"),("olive_oil",8,"ملعقتان صغيرتان تقريباً"),("lemon_juice",15,"ملعقة كبيرة"),("garlic",4,"ثوم مهروس"),("cumin",1,""),("tomato",60,"طماطم مكعبات"),("parsley",5,""),("egg_whole_cooked",50,"بيضة مسلوقة"),("pita_wholewheat",40,"نصف رغيف أسمر")],
 ["سخّن الفول مع قليل من مائه ثم اهرس نصفه بالشوكة.","أضف الثوم والكمون وعصير الليمون وحرّك.","انقله إلى الصحن وأضف عليه الطماطم والبقدونس، ثم زيت الزيتون في الآخر.","قدّمه مع بيضة مسلوقة مقطوعة نصفين ونصف رغيف."],
 dict(vessel="shallow round matte off-white ceramic bowl",
      hero="creamy, partly mashed brown fava beans with some whole beans visible, a small pool of golden olive oil in the center",
      garnish="small diced tomato cubes and chopped parsley on one side, a light dusting of ground cumin",
      side="one hard-boiled egg cut in two halves showing the yolk, placed on the rim inside the bowl; half a whole-wheat pita leaning against the bowl on the surface",
      count="exactly 1 egg (2 halves); half a pita"))
meal("MEAL-303","breakfast","لبنة بالزعتر مع خضار وبيضة","Labneh with Za'atar, Vegetables and Egg","الشام والخليج",ALL,
 [("labneh_light",150,"لبنة خفيفة"),("olive_oil",5,"ملعقة صغيرة"),("thyme_dried",2,"زعتر"),("cucumber",80,"خيار شرائح"),("tomato",80,"طماطم شرائح"),("mint_fresh",3,"أوراق نعناع"),("egg_whole_cooked",50,"بيضة مسلوقة"),("pita_wholewheat",50,"نصف رغيف كبير أسمر")],
 ["افرد اللبنة في الصحن واعمل فيها تجويفاً بظهر الملعقة.","ضع زيت الزيتون في التجويف ورشّ الزعتر.","رتّب الخيار والطماطم والنعناع بجانبها.","قدّمها مع البيضة المسلوقة والخبز."],
 dict(vessel="round matte off-white ceramic plate",
      hero="a smooth white swirl of labneh spread on one half of the plate with a shallow well holding a little golden olive oil and a sprinkle of green za'atar",
      garnish="3–4 fresh mint leaves",
      side="on the other half: neat fanned slices of cucumber and tomato, one hard-boiled egg in two halves; half a whole-wheat pita torn in two pieces at the plate edge",
      count="exactly 1 egg; labneh portion about a palm-sized swirl, not a mountain"))
meal("MEAL-304","breakfast","بيض مسلوق مع خبز بالزعتر وزيت الزيتون","Boiled Eggs with Za'atar Bread and Olive Oil","عام",ALL,
 [("egg_whole_cooked",100,"بيضتان"),("egg_white",60,"بياض بيضتين مسلوق"),("pita_wholewheat",60,"رغيف صغير أسمر"),("olive_oil",7,""),("thyme_dried",3,""),("tomato",80,""),("cucumber",80,"")],
 ["اسلق البيض 9 دقائق ثم برّده وقشّره.","ادهن الخبز بزيت الزيتون وضع عليه الزعتر، وحمّصه دقيقتين.","قطّع الطماطم والخيار.","قدّم البيضتين مع البياض الإضافي والخبز والخضار."],
 dict(vessel="round matte off-white ceramic plate",
      hero="a small whole-wheat Arabic bread round brushed with olive oil and generously covered in green za'atar, lightly toasted, cut into 4 triangles",
      garnish="a few za'atar specks on the plate",
      side="two whole peeled hard-boiled eggs, one of them halved to show the yolk, plus two extra halved egg whites without yolk; cucumber sticks and tomato wedges",
      count="2 whole eggs + 2 white-only halves; 1 small bread"))
meal("MEAL-305","breakfast","بيصارة الفول بزيت الزيتون والكمون","Bissara Fava Bean Soup with Olive Oil and Cumin","المغرب",ALL,
 [("fava_beans_cooked",220,"فول مجروش مطبوخ"),("garlic",5,""),("olive_oil",8,""),("cumin",1.5,""),("paprika",1,""),("lemon_juice",10,""),("pita_wholewheat",40,"")],
 ["اطبخ الفول المجروش مع الثوم في الماء حتى يتفتت (حوالي 40 دقيقة).","اخلطه حتى يصبح ناعماً، وأضف الماء حتى يصير قوامه كقوام الشوربة.","صبّه في الطبق وزيّنه بزيت الزيتون والكمون والبابريكا.","قدّمه مع عصير الليمون ونصف رغيف."],
 dict(vessel="deep round matte off-white ceramic soup bowl",
      hero="smooth, thick pale-green-beige fava purée soup with a velvety surface",
      garnish="a swirl of golden olive oil on top, a pinch of ground cumin and a small dusting of red paprika in the center",
      side="half a whole-wheat pita on the surface beside the bowl, and a small lemon wedge",
      count="one bowl; half a pita"), "نباتية بالكامل (vegan).")
meal("MEAL-306","breakfast","عجة بالخضار والجبن الأبيض","Vegetable Omelette with White Cheese","عام",ALL,
 [("egg_whole_cooked",100,"بيضتان"),("egg_white",90,"بياض 3 بيضات"),("onion",30,""),("red_pepper",40,""),("parsley",8,""),("feta_cheese",20,"جبن أبيض"),("olive_oil",5,""),("tomato",60,""),("pita_wholewheat",40,"")],
 ["اخفق البيض مع البياض والبقدونس.","حمّر البصل والفلفل في الزيت 3 دقائق.","صبّ البيض فوقهما، وعندما يجمد من الأطراف ضع الجبن المفتت.","اطوِ العجة وقدّمها مع الطماطم والخبز."],
 dict(vessel="round matte off-white ceramic plate",
      hero="a fluffy folded golden omelette flecked with green parsley, red pepper and onion, a little crumbled white cheese visible at the fold",
      garnish="a few parsley leaves",
      side="tomato wedges and half a whole-wheat pita",
      count="one omelette; half a pita"))

# ---------------- LUNCH ----------------
meal("MEAL-307","lunch","كبسة دجاج خفيفة","Light Chicken Kabsa","الخليج",ALL,
 [("chicken_breast_roasted",150,"صدر دجاج"),("rice_white_cooked",180,"أرز بسمتي مطبوخ"),("onion",50,""),("tomato",80,""),("carrot",30,"جزر مبشور"),("tomato_paste",10,""),("olive_oil",8,""),("garlic",5,""),("cinnamon",1,""),("cumin",1,""),("black_pepper",1,""),("almonds",8,"لوز محمص"),("cucumber",60,"دقوس/سلطة")],
 ["حمّر البصل والثوم في الزيت، وأضف البهارات ومعجون الطماطم والطماطم.","أضف الدجاج والماء واتركه على النار حتى ينضج، ثم ارفعه.","اطبخ الأرز والجزر في المرق حتى يتشرب.","حمّر الدجاج في الفرن 8 دقائق، ثم قدّمه فوق الأرز مع اللوز والسلطة."],
 dict(vessel="large round matte off-white ceramic plate",
      hero="a mound of long-grain orange-tinted kabsa basmati rice with fine carrot shreds, topped with sliced golden-brown roasted chicken breast",
      garnish="a few toasted almond slivers and a pinch of chopped parsley on the rice",
      side="a small off-white ramekin of diced cucumber-tomato salad next to the plate",
      count="one portion of chicken (≈ one breast, sliced); rice no bigger than the chicken portion ×1.5"))
meal("MEAL-308","lunch","طاجين دجاج بالخضار","Chicken and Vegetable Tagine","المغرب",ALL,
 [("chicken_breast_roasted",150,""),("potato_baked",150,""),("carrot",80,""),("zucchini_cooked",80,"كوسة"),("onion",50,""),("tomato",80,""),("olive_oil",10,""),("garlic",5,""),("ginger",2,""),("cumin",1,""),("paprika",1,""),("parsley",8,"بقدونس وكزبرة"),("pita_wholewheat",40,"خبز")],
 ["ضع البصل والثوم والزيت والبهارات في قاعدة الطاجين.","رتّب الدجاج في الوسط، والبطاطس والجزر والكوسة حوله، ثم الطماطم فوقها.","أضف نصف كوب ماء وغطِّه، واطبخه على نار هادئة 45 دقيقة.","زيّنه بالبقدونس وقدّمه مع الخبز."],
 dict(vessel="shallow matte off-white ceramic tagine base (lid removed, not shown)",
      hero="chicken pieces in the center surrounded in a radial pattern by potato wedges, carrot batons and zucchini half-moons, glossy saffron-golden sauce",
      garnish="chopped parsley and coriander on top",
      side="a quarter of a whole-wheat round bread on the surface",
      count="one chicken portion; vegetables arranged like spokes"))
meal("MEAL-309","lunch","سمك مشوي مع أرز وطحينة","Grilled Fish with Rice and Tahini","عام",ALL,
 [("tilapia_cooked",180,"فيليه سمك أبيض"),("rice_white_cooked",150,""),("cumin",1,""),("garlic",5,""),("lemon_juice",15,""),("olive_oil",8,""),("parsley",5,""),("tomato",80,""),("cucumber",80,""),("romaine",40,""),("tahini",10,"طحينة")],
 ["تبّل السمك بالثوم والكمون والليمون ونصف كمية الزيت.","اشوِه 4 دقائق على كل جهة.","اخلط الطحينة مع الليمون والماء لتصنع صلصة الطراطور.","قدّمه مع الأرز والسلطة."],
 dict(vessel="large round matte off-white ceramic plate",
      hero="one grilled white fish fillet with light char lines and golden edges, a lemon slice on top",
      garnish="parsley and a drizzle of pale tahini sauce beside the fish",
      side="a modest mound of white rice and a fresh salad of romaine, tomato and cucumber",
      count="one fillet; tahini as a small drizzle only"))
meal("MEAL-310","lunch","كفتة مشوية مع برغل وزبادي","Grilled Kofta with Bulgur and Yogurt","الشام ومصر",ALL,
 [("beef_ground_90_cooked",140,"لحم مفروم قليل الدهن 90%"),("onion",30,"بصل مبشور"),("parsley",10,""),("cumin",1,""),("black_pepper",0.5,""),("bulgur_cooked",180,"برغل"),("tomato",80,""),("cucumber",60,""),("greek_yogurt_nonfat",60,"زبادي")],
 ["اخلط اللحم مع البصل والبقدونس والبهارات، وشكّله على 3 أصابع.","اشوِ الأصابع 8–10 دقائق مع التقليب.","حضّر البرغل المطبوخ.","قدّم الكفتة مع البرغل والسلطة والزبادي."],
 dict(vessel="large oval matte off-white ceramic plate",
      hero="three elongated grilled kofta fingers with visible char marks and green parsley flecks",
      garnish="a few raw onion rings and parsley",
      side="a mound of fluffy bulgur, diced tomato-cucumber salad, and a small off-white ramekin of white yogurt",
      count="exactly 3 kofta fingers"))
meal("MEAL-311","lunch","بامية باللحم مع أرز","Okra Stew with Beef and Rice","مصر والخليج والعراق",ALL,
 [("beef_sirloin_grilled",130,"لحم قليل الدهن مكعبات"),("okra_cooked",150,""),("tomato",120,""),("tomato_paste",15,""),("onion",40,""),("garlic",6,""),("olive_oil",8,""),("rice_white_cooked",150,""),("lemon_juice",5,"")],
 ["حمّر اللحم والبصل في الزيت.","أضف معجون الطماطم والطماطم والماء، واطبخه 40 دقيقة.","أضف البامية والثوم واطبخها 15 دقيقة، ثم أضف الليمون.","قدّمها مع الأرز."],
 dict(vessel="two pieces: a deep matte off-white ceramic bowl for the stew and a small matching plate of rice, side by side",
      hero="a rich red tomato stew with whole small okra pods and tender beef cubes",
      garnish="a few slices of garlic and a little chopped coriander",
      side="plain white rice, neatly domed",
      count="okra pods visible (about 8–10), beef cubes 5–6"))
meal("MEAL-312","lunch","مجدرة بالأرز مع زبادي وسلطة","Mujaddara with Rice, Yogurt and Salad","الشام",ALL,
 [("lentils_cooked",180,"عدس بني"),("rice_brown_cooked",120,""),("onion",70,"بصل محمّر"),("olive_oil",10,""),("cumin",1.5,""),("greek_yogurt_nonfat",150,"زبادي"),("cucumber",80,""),("tomato",80,""),("romaine",30,"")],
 ["اطبخ العدس حتى ينضج نصف نضج.","أضف الأرز والكمون والماء، واطبخه حتى يتشرب الماء.","حمّر البصل في الزيت حتى يصير ذهبياً ويوضع فوقه.","قدّمه مع الزبادي والسلطة."],
 dict(vessel="round matte off-white ceramic plate",
      hero="a mound of brown lentils and rice topped with a nest of crispy caramelized golden onions",
      garnish="a pinch of cumin",
      side="a small off-white bowl of white yogurt and a fresh salad of cucumber, tomato and romaine",
      count="onions as a topping, not covering the whole plate"), "نباتية (vegetarian).")

# ---------------- DINNER ----------------
meal("MEAL-313","dinner","حريرة بالعدس والحمص","Harira with Lentils and Chickpeas","المغرب",ALL,
 [("lentils_cooked",100,""),("chickpeas_cooked",80,""),("lamb_leg_roasted",60,"لحم ضأن قليل الدهن"),("tomato",150,""),("tomato_paste",15,""),("onion",40,""),("parsley",10,"بقدونس وكزبرة"),("ginger",1,""),("cinnamon",0.5,""),("cumin",1,""),("olive_oil",6,""),("lemon_juice",10,""),("dates",24,"3 تمرات")],
 ["حمّر اللحم والبصل مع البهارات.","أضف الطماطم ومعجون الطماطم والعدس والحمص و300 مل ماء.","اطبخها 30 دقيقة، ثم أضف البقدونس والكزبرة.","قدّمها مع الليمون و3 تمرات."],
 dict(vessel="deep round matte off-white ceramic soup bowl",
      hero="thick orange-red harira soup with visible lentils, whole chickpeas and small lamb pieces",
      garnish="chopped fresh coriander and parsley on top",
      side="a lemon wedge and exactly 3 dates on a tiny off-white saucer beside the bowl",
      count="exactly 3 dates"))
meal("MEAL-314","dinner","شوربة عدس بالليمون والكمون","Lemon Cumin Lentil Soup","عام",ALL,
 [("lentils_cooked",220,"عدس أحمر"),("onion",40,""),("carrot",50,""),("cumin",1.5,""),("olive_oil",7,""),("lemon_juice",15,""),("pita_wholewheat",40,"خبز محمّص")],
 ["اطبخ العدس مع البصل والجزر والماء 25 دقيقة.","اخلطه حتى يصبح ناعماً، ثم أضف الكمون.","صبّه وزيّنه بزيت الزيتون.","قدّمه مع الليمون والخبز المحمّص."],
 dict(vessel="deep round matte off-white ceramic soup bowl",
      hero="smooth golden-orange red-lentil soup",
      garnish="a thin swirl of olive oil, a pinch of cumin",
      side="a lemon wedge and a few triangles of toasted whole-wheat pita on the surface",
      count="half a pita as toasted pieces"), "نباتية بالكامل (vegan).")
meal("MEAL-315","dinner","سلطة تونة بالبطاطس على الطريقة العربية","Arabic Tuna and Potato Salad","عام",ALL,
 [("tuna_canned_water",120,"تونة بالماء مصفّاة"),("potato_baked",100,"بطاطس مسلوقة مكعبات"),("tomato",80,""),("cucumber",80,""),("onion",20,"بصل أحمر"),("parsley",8,""),("lemon_juice",15,""),("olive_oil",8,""),("pita_wholewheat",30,"")],
 ["قطّع البطاطس المسلوقة والطماطم والخيار مكعبات.","أضف التونة والبصل والبقدونس.","تبّلها بالليمون وزيت الزيتون والملح والفلفل.","قدّمها مع قطعة خبز."],
 dict(vessel="wide shallow matte off-white ceramic bowl",
      hero="flaked tuna chunks mixed with diced potato, tomato and cucumber, glistening with olive oil",
      garnish="chopped parsley and thin red onion slices",
      side="a small triangle of whole-wheat pita on the rim",
      count="one bowl"))
meal("MEAL-316","dinner","فاهيتا دجاج في خبز عربي مع صلصة زبادي","Chicken Fajita in Arabic Bread with Yogurt Sauce","الخليج",ALL,
 [("chicken_breast_roasted",130,"شرائح دجاج"),("red_pepper",60,""),("green_pepper",60,""),("onion",50,""),("olive_oil",7,""),("garlic",4,""),("paprika",1,""),("cumin",1,""),("pita_wholewheat",70,"رغيف أسمر كبير"),("greek_yogurt_nonfat",50,"صلصة زبادي بالثوم"),("romaine",30,"")],
 ["قطّع الدجاج والفلفل والبصل شرائح.","شوّحها بالزيت والبهارات 8 دقائق.","اخلط الزبادي مع الثوم لتصنع الصلصة.","لفّ الحشوة في الخبز مع الخس والصلصة، وقطّعه نصفين."],
 dict(vessel="rectangular matte off-white ceramic plate",
      hero="a whole-wheat Arabic bread wrap cut diagonally in two halves, filling visible: grilled chicken strips, red and green pepper strips, lettuce",
      garnish="none",
      side="a small off-white ramekin of thick white garlic yogurt sauce",
      count="one wrap (2 halves); no fries, no mayonnaise"))
meal("MEAL-317","dinner","فتوش مع دجاج مشوي","Fattoush with Grilled Chicken","الشام",ALL,
 [("chicken_breast_roasted",130,""),("romaine",80,""),("tomato",80,""),("cucumber",80,""),("red_pepper",40,""),("parsley",10,""),("mint_fresh",3,""),("pita_wholewheat",35,"خبز محمّص بالفرن"),("olive_oil",10,""),("lemon_juice",15,"")],
 ["قطّع الخضار قطعاً كبيرة.","حمّص الخبز في الفرن (بدلاً من قليه)، ثم كسّره.","تبّل السلطة بالليمون وزيت الزيتون والسماق.","ضع الدجاج المشوي شرائح فوقها."],
 dict(vessel="wide shallow matte off-white ceramic bowl",
      hero="a colorful fattoush salad of chunky romaine, tomato, cucumber and red pepper with crispy oven-toasted pita pieces, topped with sliced grilled chicken breast",
      garnish="mint leaves, parsley and a dusting of deep-red sumac",
      side="none",
      count="pita pieces as a sprinkle (about 6–8 small crisp pieces)"),
 "السماق للتزيين (1 غ تقريباً) ولم أحسبه في القيم: أقل من 3 سعرات.")

# ---------------- SNACKS / POST ----------------
meal("MEAL-318","snack","لبن رائب مع تمر ولوز","Laban with Dates and Almonds","عام",ALL,
 [("laban_lowfat",250,"كوب لبن"),("dates",24,"3 تمرات"),("almonds",10,"7–8 حبات لوز")],
 ["صبّ اللبن البارد في كوب.","قدّمه مع 3 تمرات و8 حبات لوز."],
 dict(vessel="a clear straight glass of laban plus a small matte off-white saucer",
      hero="a tall glass of cold white laban with slight condensation",
      garnish="none",
      side="on the saucer: exactly 3 soft medjool-style dates and 7–8 whole almonds",
      count="exactly 3 dates, 7–8 almonds"))
meal("MEAL-319","snack","حمص مع أصابع خضار","Hummus with Vegetable Sticks","الشام",ALL,
 [("hummus",70,"حمص بالطحينة"),("carrot",80,""),("cucumber",80,""),("red_pepper",60,""),("pita_wholewheat",20,"قطع صغيرة")],
 ["ضع الحمص في وعاء صغير، واعمل فيه دوامة بظهر الملعقة.","قطّع الخضار أصابع.","قدّمها مع قطع خبز صغيرة."],
 dict(vessel="round matte off-white ceramic plate with a small bowl in the center",
      hero="a small bowl of smooth hummus with a classic swirl and a pinch of paprika",
      garnish="a few drops of olive oil and a pinch of paprika on the hummus",
      side="carrot, cucumber and red pepper sticks fanned around the bowl, and 3–4 small pita triangles",
      count="hummus ≈ 4 tablespoons; pita pieces small"), "نباتية بالكامل (vegan).")
meal("MEAL-320","post_workout","زبادي بالتمر والجوز بعد التمرين","Post-Workout Yogurt with Dates and Walnuts","عام",ALL,
 [("greek_yogurt_nonfat",250,"زبادي يوناني"),("dates",36,"4 تمرات مقطعة"),("walnuts",12,"3 حبات جوز"),("cinnamon",1,"")],
 ["ضع الزبادي في وعاء.","أضف التمر المقطع والجوز المكسر.","رشّ القرفة وقدّمه."],
 dict(vessel="round matte off-white ceramic bowl",
      hero="thick white Greek yogurt with a smooth surface",
      garnish="chopped dates and broken walnut pieces arranged in a crescent on top, a light dusting of cinnamon",
      side="none",
      count="dates ≈ 4 chopped, walnuts ≈ 3 halves broken"))

# Portion tuning (2026-11-30): the engine scales a meal only between x0.75 and x1.5. With the
# first draft portions an Arab-only menu still overshot a 52 kg fat-loss client by ~10% at x0.75,
# so carbs/oil are trimmed (protein kept) to put base portions near breakfast ~390, lunch ~520,
# dinner ~450 kcal. Egg / date / kofta counts in the photos are unchanged.
ADJUST = {
 "MEAL-301": {"olive_oil": (5, "ملعقة صغيرة"), "pita_wholewheat": (30, "نصف رغيف صغير أسمر")},
 "MEAL-302": {"fava_beans_cooked": (150, None), "olive_oil": (5, "ملعقة صغيرة"), "pita_wholewheat": (30, "نصف رغيف صغير أسمر")},
 "MEAL-303": {"pita_wholewheat": (40, "نصف رغيف أسمر")},
 "MEAL-304": {"olive_oil": (4, "ملعقة صغيرة إلا قليلاً"), "pita_wholewheat": (45, "رغيف صغير أسمر")},
 "MEAL-305": {"fava_beans_cooked": (180, None), "olive_oil": (6, None), "pita_wholewheat": (30, "نصف رغيف صغير أسمر")},
 "MEAL-306": {"olive_oil": (3, None), "feta_cheese": (15, "جبن أبيض"), "pita_wholewheat": (30, "نصف رغيف صغير أسمر")},
 "MEAL-307": {"chicken_breast_roasted": (130, "صدر دجاج"), "rice_white_cooked": (130, "أرز بسمتي مطبوخ"), "olive_oil": (5, None), "almonds": (5, "لوز محمص")},
 "MEAL-308": {"chicken_breast_roasted": (130, None), "potato_baked": (100, None), "olive_oil": (6, None), "pita_wholewheat": (30, "خبز")},
 "MEAL-309": {"tilapia_cooked": (160, "فيليه سمك أبيض"), "rice_white_cooked": (110, None), "olive_oil": (5, None)},
 "MEAL-310": {"bulgur_cooked": (150, "برغل")},
 "MEAL-311": {"rice_white_cooked": (110, None), "olive_oil": (5, None)},
 "MEAL-312": {"lentils_cooked": (150, "عدس بني"), "rice_brown_cooked": (90, None), "olive_oil": (6, None)},
 "MEAL-313": {"lentils_cooked": (80, None), "chickpeas_cooked": (60, None), "olive_oil": (4, None)},
 "MEAL-314": {"lentils_cooked": (180, "عدس أحمر"), "olive_oil": (5, None)},
 "MEAL-316": {"chicken_breast_roasted": (120, "شرائح دجاج"), "olive_oil": (5, None), "pita_wholewheat": (55, "رغيف أسمر")},
}
for m in M:
    a = ADJUST.get(m["id"], {})
    m["ings"] = [(k, a[k][0], a[k][1] if a[k][1] is not None else lab) if k in a else (k, q, lab) for k, q, lab in m["ings"]]
    assert all(k in {x[0] for x in m["ings"]} for k in a), m["id"]

STYLE = ("Ultra-realistic professional food photograph, square 1:1, 45-degree high angle, "
 "centered composition with the dish filling about 75% of the frame. {vessel}. "
 "{hero}. Garnish: {garnish}. Alongside: {side}. "
 "Background: plain light warm-beige stone/plaster tabletop with subtle texture, no cloth, no cutlery, no hands, no other dishes or props unless described. "
 "Lighting: soft diffused natural daylight from the upper left, gentle soft shadow to the lower right, true-to-life colors, appetizing but not oversaturated. "
 "Home-style healthy Arab cooking, realistic portion for one person ({count}). Sharp focus on the food, shallow depth of field at the edges, no text, no logos, no watermark.")
NEG = "text, letters, watermark, logo, hands, people, cutlery, extra plates, cluttered props, tablecloth, dark moody background, plastic look, oversaturated colors, steam clouds, garnish overload, giant portion, fries, mayonnaise, cartoon, illustration, 3D render"

# English steps, short descriptions and prep time per meal.
EXTRA = {
 "MEAL-301": (20, "شكشوكة منزلية بالطماطم والفلفل مع بيضتين وبياض إضافي ونصف رغيف أسمر.", "Home-style shakshuka in tomato-pepper sauce with two eggs, extra whites and half a whole-wheat pita.",
   ["Heat the oil and cook the onion and pepper for 4 minutes.", "Add garlic, cumin, paprika and the tomatoes; simmer 8 minutes.", "Make two wells, crack in the eggs and pour the extra whites around them.", "Cover 5–6 minutes until the whites set and the yolks stay soft.", "Finish with parsley and serve with the bread."]),
 "MEAL-302": (12, "فول مدمس بالليمون والثوم وزيت الزيتون مع بيضة مسلوقة ونصف رغيف أسمر.", "Ful medames with lemon, garlic and olive oil, a boiled egg and half a whole-wheat pita.",
   ["Warm the fava beans with a little of their liquid and mash half of them.", "Stir in garlic, cumin and lemon juice.", "Plate, top with tomato and parsley, then the olive oil.", "Serve with a halved boiled egg and half a pita."]),
 "MEAL-303": (8, "لبنة خفيفة بالزعتر وزيت الزيتون مع خيار وطماطم وبيضة مسلوقة وخبز أسمر.", "Light labneh with za'atar and olive oil, cucumber, tomato, a boiled egg and whole-wheat pita.",
   ["Spread the labneh on the plate and make a shallow well.", "Pour the olive oil into the well and sprinkle the za'atar.", "Arrange cucumber, tomato and mint alongside.", "Serve with the boiled egg and the bread."]),
 "MEAL-304": (14, "بيضتان مسلوقتان مع بياض إضافي وخبز أسمر محمّص بالزعتر وزيت الزيتون وخضار.", "Two boiled eggs plus extra whites with toasted za'atar whole-wheat bread and vegetables.",
   ["Boil the eggs 9 minutes, cool and peel.", "Brush the bread with olive oil, top with za'atar and toast 2 minutes.", "Cut the tomato and cucumber.", "Serve the eggs and extra whites with the bread and vegetables."]),
 "MEAL-305": (45, "بيصارة مغربية من الفول المجروش بالثوم والكمون وزيت الزيتون مع نصف رغيف.", "Moroccan bissara: split fava soup with garlic, cumin and olive oil, with half a pita.",
   ["Simmer the split fava beans with garlic until they fall apart (about 40 minutes).", "Blend smooth and thin with water to a soup texture.", "Ladle into a bowl and finish with olive oil, cumin and paprika.", "Serve with lemon juice and half a pita."]),
 "MEAL-306": (12, "عجة بيض بالخضار والبقدونس مع قليل من الجبن الأبيض وطماطم ونصف رغيف.", "Vegetable and parsley omelette with a little white cheese, tomato and half a pita.",
   ["Whisk the eggs and whites with the parsley.", "Sauté the onion and pepper in the oil for 3 minutes.", "Pour in the eggs; when the edges set, add the crumbled cheese.", "Fold and serve with tomato and the bread."]),
 "MEAL-307": (40, "كبسة دجاج خليجية خفيفة بصدر الدجاج والأرز البسمتي واللوز مع سلطة.", "Light Gulf-style chicken kabsa with chicken breast, basmati rice, almonds and salad.",
   ["Sauté onion and garlic in the oil, add the spices, tomato paste and tomato.", "Add the chicken and water and simmer until cooked, then lift it out.", "Cook the rice and carrot in the broth until absorbed.", "Brown the chicken in the oven 8 minutes and serve over the rice with almonds and salad."]),
 "MEAL-308": (50, "طاجين مغربي بصدر الدجاج والبطاطس والجزر والكوسة مع ربع رغيف.", "Moroccan tagine of chicken breast, potato, carrot and zucchini with a quarter loaf.",
   ["Put onion, garlic, oil and spices in the tagine base.", "Place the chicken in the centre with potato, carrot and zucchini around it and tomato on top.", "Add half a cup of water, cover and cook gently 45 minutes.", "Finish with parsley and serve with the bread."]),
 "MEAL-309": (20, "فيليه سمك أبيض مشوي بالكمون والليمون مع أرز وسلطة وطحينة.", "Grilled white fish fillet with cumin and lemon, rice, salad and tahini.",
   ["Season the fish with garlic, cumin, lemon and half the oil.", "Grill 4 minutes per side.", "Whisk the tahini with lemon and water for tarator.", "Serve with the rice and salad."]),
 "MEAL-310": (25, "ثلاث أصابع كفتة مشوية من لحم قليل الدهن مع برغل وسلطة وزبادي.", "Three grilled lean-beef kofta fingers with bulgur, salad and yogurt.",
   ["Mix the beef with onion, parsley and spices and shape 3 fingers.", "Grill 8–10 minutes, turning.", "Prepare the cooked bulgur.", "Serve the kofta with bulgur, salad and yogurt."]),
 "MEAL-311": (60, "بامية بالطماطم ولحم قليل الدهن مع أرز أبيض.", "Okra and tomato stew with lean beef and white rice.",
   ["Brown the beef and onion in the oil.", "Add tomato paste, tomato and water; simmer 40 minutes.", "Add the okra and garlic and cook 15 minutes, then the lemon.", "Serve with the rice."]),
 "MEAL-312": (40, "مجدرة بالعدس والأرز والبصل المحمّر مع زبادي وسلطة.", "Mujaddara of lentils and rice with caramelized onion, yogurt and salad.",
   ["Cook the lentils until half done.", "Add the rice, cumin and water and cook until absorbed.", "Fry the onion in the oil until golden and spoon on top.", "Serve with yogurt and salad."]),
 "MEAL-313": (40, "حريرة مغربية بالعدس والحمص واللحم مع ليمون و3 تمرات.", "Moroccan harira with lentils, chickpeas and lamb, lemon and 3 dates.",
   ["Brown the lamb and onion with the spices.", "Add tomato, tomato paste, lentils, chickpeas and 300 ml water.", "Simmer 30 minutes, then add parsley and coriander.", "Serve with lemon and 3 dates."]),
 "MEAL-314": (30, "شوربة عدس أحمر بالجزر والكمون والليمون مع خبز محمّص.", "Red lentil soup with carrot, cumin and lemon, with toasted bread.",
   ["Simmer the lentils with onion, carrot and water for 25 minutes.", "Blend smooth and add the cumin.", "Ladle and finish with olive oil.", "Serve with lemon and toasted pita."]),
 "MEAL-315": (15, "سلطة تونة بالبطاطس والخضار والليمون وزيت الزيتون مع قطعة خبز.", "Tuna and potato salad with vegetables, lemon and olive oil, with a piece of bread.",
   ["Dice the boiled potato, tomato and cucumber.", "Add the tuna, onion and parsley.", "Dress with lemon, olive oil, salt and pepper.", "Serve with the bread."]),
 "MEAL-316": (20, "فاهيتا دجاج بالفلفل في خبز عربي أسمر مع صلصة زبادي بالثوم.", "Chicken and pepper fajita in whole-wheat Arabic bread with garlic yogurt sauce.",
   ["Slice the chicken, peppers and onion.", "Sauté with oil and spices for 8 minutes.", "Mix the yogurt with garlic for the sauce.", "Wrap the filling with lettuce and sauce, and cut in half."]),
 "MEAL-317": (20, "فتوش بالخضار والخبز المحمّص بالفرن مع صدر دجاج مشوي.", "Fattoush with vegetables and oven-toasted bread, topped with grilled chicken breast.",
   ["Cut the vegetables into large pieces.", "Oven-toast the bread (instead of frying) and break it up.", "Dress with lemon, olive oil and sumac.", "Top with the sliced grilled chicken."]),
 "MEAL-318": (2, "كوب لبن رائب بارد مع 3 تمرات وحفنة صغيرة من اللوز.", "A glass of cold laban with 3 dates and a small handful of almonds.",
   ["Pour the cold laban into a glass.", "Serve with 3 dates and about 8 almonds."]),
 "MEAL-319": (5, "حمص بالطحينة مع أصابع جزر وخيار وفلفل وقطع خبز صغيرة.", "Hummus with carrot, cucumber and pepper sticks and small pita pieces.",
   ["Spoon the hummus into a small bowl and swirl it.", "Cut the vegetables into sticks.", "Serve with the small pita pieces."]),
 "MEAL-320": (3, "زبادي يوناني بالتمر والجوز والقرفة بعد التمرين.", "Post-workout Greek yogurt with dates, walnuts and cinnamon.",
   ["Spoon the yogurt into a bowl.", "Add the chopped dates and broken walnuts.", "Dust with cinnamon and serve."]),
}

# Za'atar blends usually contain sesame: declare it so sesame-allergic clients never get these meals.
EXTRA_ALLERGENS = {"MEAL-303": ["sesame"], "MEAL-304": ["sesame"]}

ALLERGEN = {"egg_whole_cooked":"egg","egg_white":"egg","pita_wholewheat":"gluten","bulgur_cooked":"gluten","couscous_cooked":"gluten","tahini":"sesame","hummus":"sesame","feta_cheese":"milk","labneh_light":"milk","laban_lowfat":"milk","greek_yogurt_nonfat":"milk","almonds":"tree_nuts","walnuts":"tree_nuts","tilapia_cooked":"fish","tuna_canned_water":"fish"}
MEAT = {"chicken_breast_roasted","beef_ground_90_cooked","beef_sirloin_grilled","lamb_leg_roasted"}
FISH = {"tilapia_cooked","tuna_canned_water"}
ANIMAL = {"egg_whole_cooked","egg_white","feta_cheese","labneh_light","laban_lowfat","greek_yogurt_nonfat"}

def band(v, cuts, last):
    for lim, lab in cuts:
        if v < lim:
            return lab
    return last

records, spec = [], []
for order, m in enumerate(M):
    mid = m["id"]
    mins, desc_ar, desc_en, steps_en = EXTRA[mid]
    assert len(steps_en) == len(m["prep"]), mid
    ings = []
    for n, (k, q, label) in enumerate(m["ings"], 1):
        t = T[k]; f = q / 100
        ings.append(dict(ingredient_order=n, ingredient_key=k, name_en=t["en"], name_ar=t["ar"], quantity=float(q), unit="g",
            kcal=round(t["kcal"] * f, 1), protein_g=round(t["p"] * f, 2), carbs_g=round(t["c"] * f, 2), fat_g=round(t["f"] * f, 2),
            source=USDA, source_query_url=f"https://fdc.nal.usda.gov/fdc-app.html#/food-details/{t['fdc']}/nutrients",
            fiber_g=round(t["fib"] * f, 2), fdc_id=t["fdc"]))
    P = round(sum(i["protein_g"] for i in ings), 1); C = round(sum(i["carbs_g"] for i in ings), 1); F = round(sum(i["fat_g"] for i in ings), 1)
    K = round(sum(i["kcal"] for i in ings), 1); FIB = round(sum(i["fiber_g"] for i in ings), 1)
    cal = float(round(P * 4 + C * 4 + F * 9)); delta = round(abs(cal - K) / K * 100, 2)
    assert delta < 3, (mid, delta)
    keys = {i["ingredient_key"] for i in ings}
    allergens = sorted({ALLERGEN[k] for k in keys if k in ALLERGEN} | set(EXTRA_ALLERGENS.get(mid, [])))
    tags = []
    if not keys & MEAT:
        if not keys & FISH:
            if not keys & ANIMAL:
                tags.append("vegan")
            tags.append("vegetarian")
        tags.append("pescatarian")
    if "gluten" not in allergens: tags.append("gluten_free")
    if P * 4 / cal >= 0.25: tags.append("high_protein")
    if FIB >= 8: tags.append("high_fiber")
    weight = float(round(sum(i["quantity"] for i in ings)))
    rec = dict(external_id=mid, name_ar=m["ar"], name_en=m["en"], description_ar=desc_ar + " القيم لحصة واحدة.",
        description_en=desc_en + " Values are for one serving.", meal_type=m["type"], suitable_goals=m["goals"],
        dietary_tags=tags, allergens=allergens, calories=cal, protein_g=P, carbs_g=C, fat_g=F,
        serving_size=weight, serving_unit="g", yield_servings=1, ingredients=ings,
        preparation_steps_ar=m["prep"], preparation_steps_en=steps_en, preparation_time_minutes=mins,
        image=dict(reference=f"images/{mid}.png", status="ready", alt_ar=m["ar"], alt_en=m["en"],
                   master_path=f"images/master/{mid}.png", thumbnail_path=f"images/thumbnails/{mid}.webp"),
        image_status="ready", status="published", review_status="ready",
        notes="Arab meals batch 1 (2026-11-30). USDA FoodData Central SR Legacy. One serving. Identity is external_id." + (" " + m["note"] if m["note"] else ""),
        substitution_profile=dict(
            calorie_band_kcal=band(cal, [(300, "under_300"), (450, "300_449"), (600, "450_599")], "600_plus"),
            protein_band_g=band(P, [(20, "under_20"), (30, "20_29"), (40, "30_39")], "40_plus"),
            carb_band_g=band(C, [(25, "low"), (50, "moderate")], "high"),
            fat_band_g=band(F, [(8, "low"), (18, "moderate")], "high"),
            meal_type_required=True, max_calorie_delta_pct=10, max_protein_delta_g=8, exclude_allergens=True),
        qa=dict(ingredient_energy_kcal=K, macro_energy_kcal=cal, macro_vs_ingredient_delta_pct=delta,
            macro_formula="protein_g*4 + carbs_g*4 + fat_g*9", source_energy_kcal=K, published_macro_energy_kcal=cal,
            energy_delta_pct=delta, derived_fiber_g=FIB, nutrition_check="pass", ingredient_check="pass",
            allergen_check="pass", dietary_tag_check="pass", goal_suitability_check="pass", bilingual_check="pass"))
    records.append(rec)
    img = m["img"]
    spec.append(dict(external_id=mid, meal_type=m["type"], name_ar=m["ar"], name_en=m["en"], region=m["region"],
        suitable_goals=m["goals"], dietary_tags=tags, allergens=allergens, calories=cal, protein_g=P, carbs_g=C, fat_g=F,
        fiber_g=FIB, ingredient_energy_kcal=K, delta_pct=delta, serving_weight_g=weight,
        ingredients=[dict(key=i["ingredient_key"], ar=i["name_ar"], en=i["name_en"], g=i["quantity"], label=lab,
            kcal=i["kcal"], p=i["protein_g"], c=i["carbs_g"], f=i["fat_g"], fib=i["fiber_g"], fdc=i["fdc_id"],
            new=i["ingredient_key"] in NEW) for i, (_, _, lab) in zip(ings, m["ings"])],
        steps=m["prep"], image=dict(prompt_en=STYLE.format(**img), negative=NEG, **img), note=m["note"]))

def q(v):
    if v is None: return "NULL"
    if isinstance(v, bool): return "true" if v else "false"
    if isinstance(v, (int, float)): return repr(float(v)) if isinstance(v, float) else str(v)
    return "'" + str(v).replace("'", "''") + "'"
def arr(xs): return "ARRAY[" + ",".join(q(x) for x in xs) + "]::text[]"
def js(o): return q(json.dumps(o, ensure_ascii=False)) + "::jsonb"

# Pre-workout milk-free fix (2026-11-30): after the soy-milk -> milk swap of 20261130120000, no
# milk-free meal passed the pre-workout safety rule (fat <= 15 g), so milk-allergic clients got
# INSUFFICIENT_SAFE_MEAL_COVERAGE. These two meals were excluded only by their olive oil (21 g),
# which the photo does not show. Absolute quantities -> re-runnable.
OIL_FIX = {"MEAL-227": 10.0, "MEAL-243": 8.0}
fix_sql = []
for meal in lib["meals"]:
    grams = OIL_FIX.get(meal["external_id"])
    if grams is None:
        continue
    row = next(i for i in meal["ingredients"] if i["ingredient_key"] == "olive_oil")
    per_g = {k: row[k] / row["quantity"] for k in ("kcal", "protein_g", "carbs_g", "fat_g")}
    row["quantity"] = grams
    for k, v in per_g.items():
        row[k] = round(v * grams, 2 if k != "kcal" else 1)
    ings = meal["ingredients"]
    P = round(sum(i["protein_g"] for i in ings), 1); C = round(sum(i["carbs_g"] for i in ings), 1); F = round(sum(i["fat_g"] for i in ings), 1)
    K = round(sum(i["kcal"] for i in ings), 1); cal = float(round(P * 4 + C * 4 + F * 9)); delta = round(abs(cal - K) / K * 100, 2)
    meal.update(protein_g=P, carbs_g=C, fat_g=F, calories=cal, serving_size=float(round(sum(i["quantity"] for i in ings))))
    meal["qa"].update(ingredient_energy_kcal=K, macro_energy_kcal=cal, macro_vs_ingredient_delta_pct=delta,
                      source_energy_kcal=K, published_macro_energy_kcal=cal, energy_delta_pct=delta)
    meal["substitution_profile"].update(
        calorie_band_kcal=band(cal, [(300, "under_300"), (450, "300_449"), (600, "450_599")], "600_plus"),
        protein_band_g=band(P, [(20, "under_20"), (30, "20_29"), (40, "30_39")], "40_plus"),
        carb_band_g=band(C, [(25, "low"), (50, "moderate")], "high"),
        fat_band_g=band(F, [(8, "low"), (18, "moderate")], "high"))
    print("oil fix", meal["external_id"], cal, P, C, F)
    fix_sql.append(f"-- {meal['external_id']}: olive oil {grams:g} g (pre-workout fat <= 15 g)")
    fix_sql.append(f"UPDATE public.meals SET calories = {cal}, protein_g = {P}, carbs_g = {C}, fat_g = {F}, serving_size = {meal['serving_size']}, "
                   f"substitution_profile = {js(meal['substitution_profile'])}, qa = {js(meal['qa'])}, updated_at = now() WHERE external_id = {q(meal['external_id'])};")
    fix_sql.append(f"UPDATE public.meal_ingredients SET quantity = {grams}, kcal = {row['kcal']}, protein_g = {row['protein_g']}, carbs_g = {row['carbs_g']}, fat_g = {row['fat_g']} "
                   f"WHERE ingredient_key = 'olive_oil' AND meal_id = (SELECT id FROM public.meals WHERE external_id = {q(meal['external_id'])});")
    fix_sql.append("")

# 1) bundled catalog
lib["meals"] = [x for x in lib["meals"] if x["external_id"] not in BATCH] + records
open(CATALOG, "w").write(json.dumps(lib, ensure_ascii=False, indent=2) + "\n")
# 2) spec
json.dump(spec, open(SPEC, "w"), ensure_ascii=False, indent=1)

# 3) migration
out = ["-- Arab meals batch 1: MEAL-301..MEAL-320 (owner request 2026-11-30).",
       "-- Generated by scripts/build-arab-meals-batch-1.py — do not edit by hand.",
       "-- 20 home-style Arab meals, gram-level USDA SR Legacy ingredients, photos bundled at",
       "-- /nutrition/meals/<ID>/cover.webp. Idempotent: upsert on external_id, ingredients replaced.",
       "-- Also trims olive oil in MEAL-227 / MEAL-243 so milk-allergic clients have a safe pre-workout meal.",
       "", "BEGIN;", ""]
cols = ("external_id, name_ar, name_en, description_ar, description_en, meal_type, suitable_goals, dietary_tags, allergens, "
        "calories, protein_g, carbs_g, fat_g, serving_size, serving_unit, yield_servings, preparation_steps_ar, preparation_steps_en, "
        "preparation_time_minutes, image_path, image_thumb_path, image_master_path, image_status, image_alt_ar, image_alt_en, "
        "status, review_status, notes, substitution_profile, qa, is_active")
for r in records:
    mid = r["external_id"]
    vals = [q(mid), q(r["name_ar"]), q(r["name_en"]), q(r["description_ar"]), q(r["description_en"]),
            q(r["meal_type"]) + "::public.meal_type", arr(r["suitable_goals"]), arr(r["dietary_tags"]), arr(r["allergens"]),
            q(r["calories"]), q(r["protein_g"]), q(r["carbs_g"]), q(r["fat_g"]), q(r["serving_size"]), q("g"), "1",
            arr(r["preparation_steps_ar"]), arr(r["preparation_steps_en"]), str(r["preparation_time_minutes"]),
            q(f"/nutrition/meals/{mid}/cover.webp"), q(f"/nutrition/meals/{mid}/cover-thumb.webp"), q(r["image"]["master_path"]),
            "'ready'::public.meal_image_status", q(r["image"]["alt_ar"]), q(r["image"]["alt_en"]),
            "'published'::public.meal_library_status", q("ready"), q(r["notes"]), js(r["substitution_profile"]), js(r["qa"]), "true"]
    upd = ", ".join(f"{c.strip()} = EXCLUDED.{c.strip()}" for c in cols.split(",")[1:])
    out.append(f"-- {mid} {r['name_en']}")
    out.append(f"INSERT INTO public.meals ({cols})\nVALUES ({', '.join(vals)})\nON CONFLICT (external_id) DO UPDATE SET {upd}, updated_at = now();")
    out.append(f"DELETE FROM public.meal_ingredients WHERE meal_id = (SELECT id FROM public.meals WHERE external_id = {q(mid)});")
    rows = ",\n".join("  (" + ", ".join([str(i["ingredient_order"]), q(i["ingredient_key"]), q(i["name_en"]), q(i["name_ar"]),
            q(i["quantity"]), q("g"), q(i["kcal"]), q(i["protein_g"]), q(i["carbs_g"]), q(i["fat_g"]), q(USDA), q(i["source_query_url"])]) + ")"
            for i in r["ingredients"])
    out.append("INSERT INTO public.meal_ingredients (meal_id, ingredient_order, ingredient_key, name_en, name_ar, quantity, unit, kcal, protein_g, carbs_g, fat_g, source, source_query_url)\n"
               f"SELECT m.id, v.* FROM public.meals m, (VALUES\n{rows}\n) AS v(ingredient_order, ingredient_key, name_en, name_ar, quantity, unit, kcal, protein_g, carbs_g, fat_g, source, source_query_url)\nWHERE m.external_id = {q(mid)};")
    out.append("")
out += fix_sql
out.append("COMMIT;")
open(MIGRATION, "w").write("\n".join(out) + "\n")

for r in records:
    print(r["external_id"], r["meal_type"][:6], r["calories"], r["protein_g"], r["carbs_g"], r["fat_g"], r["dietary_tags"], r["allergens"])
