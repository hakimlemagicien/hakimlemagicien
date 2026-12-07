-- Training V2 phase 07 (2026-12-07): coach Hakim's messages on the other app pages
-- (exercise library, nutrition, water, progress). Third library next to the intro
-- motivation and set-feedback libraries. The phone picks one message for the page's real
-- state (e.g. nutrition: no meals / some / all logged), shows it once per page per day and
-- avoids repeats. Home keeps its own smart coach line. Editable in /admin/coach-messages.

create table if not exists public.coach_app_messages (
  id uuid primary key default gen_random_uuid(),
  text_ar text not null check (length(btrim(text_ar)) > 0),
  audience text not null default 'all' check (audience in ('all', 'male', 'female')),
  context text not null check (context in ('exercise_library', 'nutrition', 'water', 'progress')),
  condition text not null check (condition in (
    'weighted', 'bodyweight', 'timed', 'general',
    'no_meals', 'some_meals', 'all_meals',
    'low', 'halfway', 'goal_reached',
    'no_sessions', 'starting', 'consistent', 'comeback'
  )),
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.coach_app_messages enable row level security;

drop policy if exists coach_app_messages_read on public.coach_app_messages;
create policy coach_app_messages_read on public.coach_app_messages
  for select to authenticated
  using (is_active or public.has_role(auth.uid(), 'admin'));

drop policy if exists coach_app_messages_admin_write on public.coach_app_messages;
create policy coach_app_messages_admin_write on public.coach_app_messages
  for all to authenticated
  using (public.has_role(auth.uid(), 'admin'))
  with check (public.has_role(auth.uid(), 'admin'));

grant select on public.coach_app_messages to authenticated;

insert into public.coach_app_messages (text_ar, audience, context, condition, sort_order)
select v.text_ar, v.audience, v.context, v.condition, v.sort_order
from (values
  ('ركّز على التحكم في الحركة قبل التفكير في زيادة الوزن.', 'male', 'exercise_library', 'weighted', 1),
  ('ركّزي على التحكم في الحركة قبل التفكير في زيادة الوزن.', 'female', 'exercise_library', 'weighted', 2),
  ('شاهد الفيديو جيداً يا {name}: النزول ببطء يصنع نصف النتيجة.', 'male', 'exercise_library', 'weighted', 3),
  ('شاهدي الفيديو جيداً يا {name}: النزول ببطء يصنع نصف النتيجة.', 'female', 'exercise_library', 'weighted', 4),
  ('ابدأ بوزن تستطيع التحكم فيه لكل التكرارات، ثم نرفعه معاً.', 'male', 'exercise_library', 'weighted', 5),
  ('ابدئي بوزن تستطيعين التحكم فيه لكل التكرارات، ثم نرفعه معاً.', 'female', 'exercise_library', 'weighted', 6),
  ('وزن جسمك أداة قوية. جودة كل تكرار أهم من عددها.', 'male', 'exercise_library', 'bodyweight', 7),
  ('وزن جسمكِ أداة قوية. جودة كل تكرار أهم من عددها.', 'female', 'exercise_library', 'bodyweight', 8),
  ('إذا أصبح التمرين سهلاً، أبطئ الحركة قبل أن تزيد التكرارات.', 'male', 'exercise_library', 'bodyweight', 9),
  ('إذا أصبح التمرين سهلاً، أبطئي الحركة قبل أن تزيدي التكرارات.', 'female', 'exercise_library', 'bodyweight', 10),
  ('في التمارين الزمنية حافظ على الوضعية الصحيحة حتى آخر ثانية.', 'male', 'exercise_library', 'timed', 11),
  ('في التمارين الزمنية حافظي على الوضعية الصحيحة حتى آخر ثانية.', 'female', 'exercise_library', 'timed', 12),
  ('تنفّس بهدوء طوال المدة، لا تحبس نفَسك.', 'male', 'exercise_library', 'timed', 13),
  ('تنفّسي بهدوء طوال المدة، لا تحبسي نفَسكِ.', 'female', 'exercise_library', 'timed', 14),
  ('كل تمرين في برنامجك اخترته لهدفك يا {name}. تعرّف عليه جيداً قبل الحصة.', 'male', 'exercise_library', 'general', 15),
  ('كل تمرين في برنامجكِ اخترته لهدفكِ يا {name}. تعرّفي عليه جيداً قبل الحصة.', 'female', 'exercise_library', 'general', 16),
  ('الأداء الصحيح يحميك من الإصابة ويسرّع نتائجك.', 'male', 'exercise_library', 'general', 17),
  ('الأداء الصحيح يحميكِ من الإصابة ويسرّع نتائجكِ.', 'female', 'exercise_library', 'general', 18),
  ('يومك الغذائي جاهز يا {name}. ابدأ بالوجبة الأولى وسجّلها هنا.', 'male', 'nutrition', 'no_meals', 19),
  ('يومكِ الغذائي جاهز يا {name}. ابدئي بالوجبة الأولى وسجّليها هنا.', 'female', 'nutrition', 'no_meals', 20),
  ('التغذية نصف الطريق نحو هدفك. لا تؤجل أول وجبة.', 'male', 'nutrition', 'no_meals', 21),
  ('التغذية نصف الطريق نحو هدفكِ. لا تؤجلي أول وجبة.', 'female', 'nutrition', 'no_meals', 22),
  ('أحسنت يا {name}، التزامك بتغذيتك يدعم المجهود الذي تبذله في التدريب.', 'male', 'nutrition', 'some_meals', 23),
  ('أحسنتِ يا {name}، التزامكِ بتغذيتكِ يدعم المجهود الذي تبذلينه في التدريب.', 'female', 'nutrition', 'some_meals', 24),
  ('بداية جيدة اليوم. أكمل باقي وجباتك في وقتها.', 'male', 'nutrition', 'some_meals', 25),
  ('بداية جيدة اليوم. أكملي باقي وجباتكِ في وقتها.', 'female', 'nutrition', 'some_meals', 26),
  ('كل وجبة تسجلها تساعدني على ضبط كمياتك بدقة يا {name}.', 'male', 'nutrition', 'some_meals', 27),
  ('كل وجبة تسجلينها تساعدني على ضبط كمياتكِ بدقة يا {name}.', 'female', 'nutrition', 'some_meals', 28),
  ('يوم غذائي كامل يا {name}! هذا ما يحوّل التدريب إلى نتائج.', 'male', 'nutrition', 'all_meals', 29),
  ('يوم غذائي كامل يا {name}! هذا ما يحوّل التدريب إلى نتائج.', 'female', 'nutrition', 'all_meals', 30),
  ('أكملت كل وجباتك اليوم. جسمك يحصل على ما يحتاجه للاستشفاء.', 'male', 'nutrition', 'all_meals', 31),
  ('أكملتِ كل وجباتكِ اليوم. جسمكِ يحصل على ما يحتاجه للاستشفاء.', 'female', 'nutrition', 'all_meals', 32),
  ('ابدأ يومك بكوب ماء يا {name}، جسمك يحتاجه قبل التمرين.', 'male', 'water', 'low', 33),
  ('ابدئي يومكِ بكوب ماء يا {name}، جسمكِ يحتاجه قبل التمرين.', 'female', 'water', 'low', 34),
  ('الترطيب الجيد يحسّن أداءك في الحصة. كوب الآن؟', 'male', 'water', 'low', 35),
  ('الترطيب الجيد يحسّن أداءكِ في الحصة. كوب الآن؟', 'female', 'water', 'low', 36),
  ('نصف هدف الماء تقريباً. استمر بنفس الإيقاع.', 'male', 'water', 'halfway', 37),
  ('نصف هدف الماء تقريباً. استمري بنفس الإيقاع.', 'female', 'water', 'halfway', 38),
  ('ممتاز! حافظ على ترطيب جسمك طوال اليوم.', 'male', 'water', 'halfway', 39),
  ('ممتاز! حافظي على ترطيب جسمكِ طوال اليوم.', 'female', 'water', 'halfway', 40),
  ('وصلت لهدف الماء اليوم يا {name}! جسم مرطّب، أداء أفضل.', 'male', 'water', 'goal_reached', 41),
  ('وصلتِ لهدف الماء اليوم يا {name}! جسم مرطّب، أداء أفضل.', 'female', 'water', 'goal_reached', 42),
  ('هدف الماء مكتمل. التزام صغير يصنع فرقاً كبيراً.', 'all', 'water', 'goal_reached', 43),
  ('هنا سترى تطورك يا {name}. أول حصة تكملها تبدأ القصة.', 'male', 'progress', 'no_sessions', 44),
  ('هنا سترين تطوركِ يا {name}. أول حصة تكملينها تبدأ القصة.', 'female', 'progress', 'no_sessions', 45),
  ('بداية قوية يا {name}. كل حصة تضيف سطراً جديداً لتطورك.', 'male', 'progress', 'starting', 46),
  ('بداية قوية يا {name}. كل حصة تضيف سطراً جديداً لتطوركِ.', 'female', 'progress', 'starting', 47),
  ('الأسابيع الأولى هي الأهم. استمر وسترى الفرق في الأرقام.', 'male', 'progress', 'starting', 48),
  ('الأسابيع الأولى هي الأهم. استمري وسترين الفرق في الأرقام.', 'female', 'progress', 'starting', 49),
  ('انظر إلى الفرق بين أدائك اليوم وأدائك عندما بدأنا. استمر.', 'male', 'progress', 'consistent', 50),
  ('انظري إلى الفرق بين أدائكِ اليوم وأدائكِ عندما بدأنا. استمري.', 'female', 'progress', 'consistent', 51),
  ('التزامك واضح في الأرقام يا {name}. هكذا تُبنى النتائج.', 'male', 'progress', 'consistent', 52),
  ('التزامكِ واضح في الأرقام يا {name}. هكذا تُبنى النتائج.', 'female', 'progress', 'consistent', 53),
  ('كل حصة سجلتها هنا هي دليل على انضباطك.', 'male', 'progress', 'consistent', 54),
  ('كل حصة سجلتِها هنا هي دليل على انضباطكِ.', 'female', 'progress', 'consistent', 55),
  ('سعيد بعودتك يا {name}! دعنا نواصل الرحلة من حيث توقفنا.', 'male', 'progress', 'comeback', 56),
  ('سعيد بعودتكِ يا {name}! دعينا نواصل الرحلة من حيث توقفنا.', 'female', 'progress', 'comeback', 57),
  ('الغياب لا يمحو ما بنيته. حصة واحدة وتعود للإيقاع.', 'male', 'progress', 'comeback', 58),
  ('الغياب لا يمحو ما بنيتِه. حصة واحدة وتعودين للإيقاع.', 'female', 'progress', 'comeback', 59)
) as v(text_ar, audience, context, condition, sort_order)
where not exists (select 1 from public.coach_app_messages);
