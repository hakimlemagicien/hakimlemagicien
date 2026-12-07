-- Training V2 phase 5 (2026-12-07): coach Hakim's reaction after «حفظ المجموعة».
-- Separate from the intro motivation library. The app classifies the logged set
-- (improved load/reps/time, top of range, too easy, hard, below target, failed, pain)
-- and picks one message of that category; {name} {reps} {weight} {weight_phrase}
-- {duration} {delta} are filled on the phone. Admins edit them in /admin/coach-messages.

create table if not exists public.coach_performance_messages (
  id uuid primary key default gen_random_uuid(),
  text_ar text not null check (length(btrim(text_ar)) > 0),
  audience text not null default 'all' check (audience in ('all', 'male', 'female')),
  category text not null check (category in (
    'pain', 'failed', 'improved_weight', 'improved_reps', 'too_easy', 'bodyweight_easy',
    'hard_ok', 'top_range', 'good', 'low_reps', 'improved_time', 'timed_more',
    'timed_full', 'timed_short'
  )),
  -- Mentions the load (الحمل/كغ): only for weighted resistance exercises.
  requires_load boolean not null default false,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.coach_performance_messages enable row level security;

drop policy if exists coach_performance_messages_read on public.coach_performance_messages;
create policy coach_performance_messages_read on public.coach_performance_messages
  for select to authenticated
  using (is_active or public.has_role(auth.uid(), 'admin'));

drop policy if exists coach_performance_messages_admin_write on public.coach_performance_messages;
create policy coach_performance_messages_admin_write on public.coach_performance_messages
  for all to authenticated
  using (public.has_role(auth.uid(), 'admin'))
  with check (public.has_role(auth.uid(), 'admin'));

grant select on public.coach_performance_messages to authenticated;

insert into public.coach_performance_messages (text_ar, audience, category, requires_load, sort_order)
select v.text_ar, v.audience, v.category, v.requires_load, v.sort_order
from (values
  ('أحسنت يا {name}! {reps} تكراراً، أكثر من الجولة السابقة ({delta}). هكذا تتقدم نحو هدفك.', 'male', 'improved_reps', false, 1),
  ('أحسنتِ يا {name}! {reps} تكراراً، أكثر من الجولة السابقة ({delta}). هكذا تتقدمين نحو هدفكِ.', 'female', 'improved_reps', false, 2),
  ('تقدّم حقيقي يا {name}: {delta} مقارنة بالجولة الماضية. استمر بنفس التحكم.', 'male', 'improved_reps', false, 3),
  ('تقدّم حقيقي يا {name}: {delta} مقارنة بالجولة الماضية. استمري بنفس التحكم.', 'female', 'improved_reps', false, 4),
  ('{reps} تكراراً {weight_phrase}، وهذا أفضل من الجولة السابقة. ممتاز يا {name}!', 'male', 'improved_reps', false, 5),
  ('{reps} تكراراً {weight_phrase}، وهذا أفضل من الجولة السابقة. رائعة يا {name}!', 'female', 'improved_reps', false, 6),
  ('زدت التكرارات يا {name} ({delta}). عضلاتك تستجيب، واصل.', 'male', 'improved_reps', false, 7),
  ('زدتِ التكرارات يا {name} ({delta}). عضلاتكِ تستجيب، واصلي.', 'female', 'improved_reps', false, 8),
  ('رائع يا {name}! رفعت الحمل إلى {weight} كغ وحافظت على {reps} تكراراً.', 'male', 'improved_weight', true, 9),
  ('رائع يا {name}! رفعتِ الحمل إلى {weight} كغ وحافظتِ على {reps} تكراراً.', 'female', 'improved_weight', true, 10),
  ('{delta} على الحمل مقارنة بالجولة السابقة. هذا هو التقدم الذي أبحث عنه يا {name}.', 'male', 'improved_weight', true, 11),
  ('{delta} على الحمل مقارنة بالجولة السابقة. هذا هو التقدم الذي أنتظره منكِ يا {name}.', 'female', 'improved_weight', true, 12),
  ('حمل أعلى وأداء ثابت يا {name}. أنت أقوى من الجولة الماضية.', 'male', 'improved_weight', true, 13),
  ('حمل أعلى وأداء ثابت يا {name}. أنتِ أقوى من الجولة الماضية.', 'female', 'improved_weight', true, 14),
  ('{weight} كغ × {reps} تكراراً! خطوة واضحة للأمام يا {name}.', 'male', 'improved_weight', true, 15),
  ('{weight} كغ × {reps} تكراراً! خطوة واضحة للأمام يا {name}.', 'female', 'improved_weight', true, 16),
  ('رائع يا {name}! {reps} تكراراً {weight_phrase} وبمجهود مناسب. استمر بهذا التركيز.', 'male', 'top_range', false, 17),
  ('رائع يا {name}! {reps} تكراراً {weight_phrase} وبمجهود مناسب. استمري بهذا التركيز.', 'female', 'top_range', false, 18),
  ('وصلت لأعلى الهدف يا {name}: {reps} تكراراً. أداء ممتاز.', 'male', 'top_range', false, 19),
  ('وصلتِ لأعلى الهدف يا {name}: {reps} تكراراً. أداء ممتاز.', 'female', 'top_range', false, 20),
  ('{reps} تكراراً كاملة {weight_phrase}. هذه جولة نموذجية يا {name}.', 'male', 'top_range', false, 21),
  ('{reps} تكراراً كاملة {weight_phrase}. هذه جولة نموذجية يا {name}.', 'female', 'top_range', false, 22),
  ('أكملت كل التكرارات المطلوبة يا {name}. إذا بقيت بنفس السهولة، سنرفع الحمل قريباً.', 'male', 'top_range', true, 23),
  ('أكملتِ كل التكرارات المطلوبة يا {name}. إذا بقيت بنفس السهولة، سنرفع الحمل قريباً.', 'female', 'top_range', true, 24),
  ('جولة قوية يا {name}! حافظ على نفس الجودة في الجولة القادمة.', 'male', 'top_range', false, 25),
  ('جولة قوية يا {name}! حافظي على نفس الجودة في الجولة القادمة.', 'female', 'top_range', false, 26),
  ('{reps} تكراراً وكانت أسهل من المطلوب يا {name}. جرّب زيادة الحمل قليلاً في الجولة القادمة.', 'male', 'too_easy', true, 27),
  ('{reps} تكراراً وكانت أسهل من المطلوب يا {name}. جرّبي زيادة الحمل قليلاً في الجولة القادمة.', 'female', 'too_easy', true, 28),
  ('سهلة عليك يا {name}؟ هذا يعني أنك جاهز لتحدٍّ أكبر. زد الحمل خطوة صغيرة.', 'male', 'too_easy', true, 29),
  ('سهلة عليكِ يا {name}؟ هذا يعني أنكِ جاهزة لتحدٍّ أكبر. زيدي الحمل خطوة صغيرة.', 'female', 'too_easy', true, 30),
  ('ممتاز يا {name}، {weight} كغ أصبحت سهلة لك. سأراعي ذلك في تطوير برنامجك.', 'male', 'too_easy', true, 31),
  ('ممتاز يا {name}، {weight} كغ أصبحت سهلة لكِ. سأراعي ذلك في تطوير برنامجكِ.', 'female', 'too_easy', true, 32),
  ('أكملت الهدف بسهولة يا {name}. ارفع الحمل قليلاً أو أبطئ النزول لتصعيب الحركة.', 'male', 'too_easy', true, 33),
  ('أكملتِ الهدف بسهولة يا {name}. ارفعي الحمل قليلاً أو أبطئي النزول لتصعيب الحركة.', 'female', 'too_easy', true, 34),
  ('{reps} تكراراً بوزن جسمك وكانت سهلة يا {name}. أبطئ الحركة لتصبح أصعب.', 'male', 'bodyweight_easy', false, 35),
  ('{reps} تكراراً بوزن جسمكِ وكانت سهلة يا {name}. أبطئي الحركة لتصبح أصعب.', 'female', 'bodyweight_easy', false, 36),
  ('أكملت الهدف بسهولة يا {name}. إذا استمر ذلك سأطوّر التمرين في برنامجك.', 'male', 'bodyweight_easy', false, 37),
  ('أكملتِ الهدف بسهولة يا {name}. إذا استمر ذلك سأطوّر التمرين في برنامجكِ.', 'female', 'bodyweight_easy', false, 38),
  ('أداء جيد يا {name}، {reps} تكراراً داخل الهدف. حافظ على نفس الجودة.', 'male', 'good', false, 39),
  ('أداء جيد يا {name}، {reps} تكراراً داخل الهدف. حافظي على نفس الجودة.', 'female', 'good', false, 40),
  ('أحسنت يا {name}، استمر بنفس التركيز وحافظ على التحكم في الحركة.', 'male', 'good', false, 41),
  ('أحسنتِ يا {name}، استمري بنفس التركيز وحافظي على التحكم في الحركة.', 'female', 'good', false, 42),
  ('{reps} تكراراً {weight_phrase}. جولة ثابتة يا {name}، واصل.', 'male', 'good', false, 43),
  ('{reps} تكراراً {weight_phrase}. جولة ثابتة يا {name}، واصلي.', 'female', 'good', false, 44),
  ('جيد يا {name}. في الجولة القادمة حاول إضافة تكرار واحد بنفس الجودة.', 'male', 'good', false, 45),
  ('جيد يا {name}. في الجولة القادمة حاولي إضافة تكرار واحد بنفس الجودة.', 'female', 'good', false, 46),
  ('سجّلت {reps} تكراراً يا {name}، أداء مناسب. خذ راحتك كاملة.', 'male', 'good', false, 47),
  ('سجّلتِ {reps} تكراراً يا {name}، أداء مناسب. خذي راحتكِ كاملة.', 'female', 'good', false, 48),
  ('كانت جولة صعبة يا {name} لكنك أكملتها. حافظ على نفس الحمل وركّز على التنفس.', 'male', 'hard_ok', true, 49),
  ('كانت جولة صعبة يا {name} لكنكِ أكملتِها. حافظي على نفس الحمل وركّزي على التنفس.', 'female', 'hard_ok', true, 50),
  ('صعبة لكن داخل الهدف يا {name}. هذا هو المجهود الذي يبني العضلات.', 'male', 'hard_ok', false, 51),
  ('صعبة لكن داخل الهدف يا {name}. هذا هو المجهود الذي يبني القوة.', 'female', 'hard_ok', false, 52),
  ('{reps} تكراراً بمجهود عالٍ. استرح جيداً يا {name}، وركّز على جودة الحركة.', 'male', 'hard_ok', false, 53),
  ('{reps} تكراراً بمجهود عالٍ. استريحي جيداً يا {name}، وركّزي على جودة الحركة.', 'female', 'hard_ok', false, 54),
  ('مجهود قوي يا {name}. لا تزد الحمل الآن، ثبّت الأداء أولاً.', 'male', 'hard_ok', true, 55),
  ('مجهود قوي يا {name}. لا تزيدي الحمل الآن، ثبّتي الأداء أولاً.', 'female', 'hard_ok', true, 56),
  ('لا بأس يا {name}، خذ وقتك في الراحة وحاول الحفاظ على جودة الأداء في الجولة القادمة.', 'male', 'low_reps', false, 57),
  ('لا بأس يا {name}، خذي وقتكِ في الراحة وحاولي الحفاظ على جودة الأداء في الجولة القادمة.', 'female', 'low_reps', false, 58),
  ('{reps} تكراراً، أقل من الهدف قليلاً. يمكنك تخفيف الحمل قليلاً ومواصلة الحصة يا {name}.', 'male', 'low_reps', true, 59),
  ('{reps} تكراراً، أقل من الهدف قليلاً. يمكنكِ تخفيف الحمل قليلاً ومواصلة الحصة يا {name}.', 'female', 'low_reps', true, 60),
  ('التعب طبيعي يا {name}. استرح جيداً وركّز على الحركة الصحيحة قبل العدد.', 'male', 'low_reps', false, 61),
  ('التعب طبيعي يا {name}. استريحي جيداً وركّزي على الحركة الصحيحة قبل العدد.', 'female', 'low_reps', false, 62),
  ('أقل من المطلوب هذه المرة يا {name}، وهذا لا يقلقني. الجودة أهم من الرقم.', 'male', 'low_reps', false, 63),
  ('أقل من المطلوب هذه المرة يا {name}، وهذا لا يقلقني. الجودة أهم من الرقم.', 'female', 'low_reps', false, 64),
  ('سجّلت أداءك الحقيقي يا {name}، وهذا ما أحتاجه. الجولة القادمة لك.', 'male', 'low_reps', false, 65),
  ('سجّلتِ أداءكِ الحقيقي يا {name}، وهذا ما أحتاجه. الجولة القادمة لكِ.', 'female', 'low_reps', false, 66),
  ('كانت هذه الجولة صعبة عليك يا {name}، يمكنك تخفيف الحمل قليلاً ومواصلة الحصة.', 'male', 'failed', true, 67),
  ('كانت هذه الجولة صعبة عليكِ يا {name}، يمكنكِ تخفيف الحمل قليلاً ومواصلة الحصة.', 'female', 'failed', true, 68),
  ('لا بأس يا {name}، كل جولة صعبة تعلّمنا شيئاً. سأعدّل برنامجك حسب أدائك.', 'male', 'failed', false, 69),
  ('لا بأس يا {name}، كل جولة صعبة تعلّمنا شيئاً. سأعدّل برنامجكِ حسب أدائكِ.', 'female', 'failed', false, 70),
  ('خذ راحة أطول قليلاً يا {name}، وابدأ الجولة القادمة بحمل أخف.', 'male', 'failed', true, 71),
  ('خذي راحة أطول قليلاً يا {name}، وابدئي الجولة القادمة بحمل أخف.', 'female', 'failed', true, 72),
  ('شكراً على صراحتك يا {name}. التسجيل الحقيقي هو ما يجعل برنامجك يناسبك.', 'male', 'failed', false, 73),
  ('شكراً على صراحتكِ يا {name}. التسجيل الحقيقي هو ما يجعل برنامجكِ يناسبكِ.', 'female', 'failed', false, 74),
  ('سلامتك أولاً يا {name}. إذا استمر الألم أوقف هذا التمرين وأخبرني في الرسائل.', 'male', 'pain', false, 75),
  ('سلامتكِ أولاً يا {name}. إذا استمر الألم أوقفي هذا التمرين وأخبريني في الرسائل.', 'female', 'pain', false, 76),
  ('سجّلت ألماً يا {name}. خفّف الشدة أو تخطَّ التمرين، ولا تكمل على ألم.', 'male', 'pain', false, 77),
  ('سجّلتِ ألماً يا {name}. خفّفي الشدة أو تخطّي التمرين، ولا تكملي على ألم.', 'female', 'pain', false, 78),
  ('أكملت {duration} يا {name}. أداء ثابت، استمر.', 'male', 'timed_full', false, 79),
  ('أكملتِ {duration} يا {name}. أداء ثابت، استمري.', 'female', 'timed_full', false, 80),
  ('{duration} كاملة كما هو مطلوب. ممتاز يا {name}!', 'male', 'timed_full', false, 81),
  ('{duration} كاملة كما هو مطلوب. ممتاز يا {name}!', 'female', 'timed_full', false, 82),
  ('التزمت بالوقت كاملاً يا {name}. هذا ما يصنع الفرق.', 'male', 'timed_full', false, 83),
  ('التزمتِ بالوقت كاملاً يا {name}. هذا ما يصنع الفرق.', 'female', 'timed_full', false, 84),
  ('جيد يا {name}، {duration} بإيقاع ثابت. جهّز نفسك للجولة القادمة.', 'male', 'timed_full', false, 85),
  ('جيد يا {name}، {duration} بإيقاع ثابت. جهّزي نفسكِ للجولة القادمة.', 'female', 'timed_full', false, 86),
  ('رائع يا {name}! {duration}، أكثر من المطلوب. تحمّلك يتحسن.', 'male', 'timed_more', false, 87),
  ('رائع يا {name}! {duration}، أكثر من المطلوب. تحمّلكِ يتحسن.', 'female', 'timed_more', false, 88),
  ('تجاوزت الوقت المطلوب يا {name} ({delta}). أحسنت!', 'male', 'timed_more', false, 89),
  ('تجاوزتِ الوقت المطلوب يا {name} ({delta}). أحسنتِ!', 'female', 'timed_more', false, 90),
  ('{duration} هذه المرة، أطول من الجولة السابقة ({delta}). تقدّم واضح يا {name}.', 'male', 'improved_time', false, 91),
  ('{duration} هذه المرة، أطول من الجولة السابقة ({delta}). تقدّم واضح يا {name}.', 'female', 'improved_time', false, 92),
  ('زدت مدة التمرين يا {name} مقارنة بالجولة الماضية. واصل!', 'male', 'improved_time', false, 93),
  ('زدتِ مدة التمرين يا {name} مقارنة بالجولة الماضية. واصلي!', 'female', 'improved_time', false, 94),
  ('{duration} هذه المرة يا {name}. لا بأس، حاول الوصول للمدة الكاملة في الجولة القادمة.', 'male', 'timed_short', false, 95),
  ('{duration} هذه المرة يا {name}. لا بأس، حاولي الوصول للمدة الكاملة في الجولة القادمة.', 'female', 'timed_short', false, 96),
  ('أقل من المدة المطلوبة قليلاً يا {name}. تنفّس بهدوء وحافظ على الوضعية الصحيحة.', 'male', 'timed_short', false, 97),
  ('أقل من المدة المطلوبة قليلاً يا {name}. تنفّسي بهدوء وحافظي على الوضعية الصحيحة.', 'female', 'timed_short', false, 98),
  ('سجّلت المدة الحقيقية يا {name}، وهذا أهم شيء. سنبنيها خطوة بخطوة.', 'male', 'timed_short', false, 99),
  ('سجّلتِ المدة الحقيقية يا {name}، وهذا أهم شيء. سنبنيها خطوة بخطوة.', 'female', 'timed_short', false, 100)
) as v(text_ar, audience, category, requires_load, sort_order)
where not exists (select 1 from public.coach_performance_messages);

do $$
begin
  if (select count(*) from public.coach_performance_messages) < 100 then
    raise exception 'coach_performance_messages seed incomplete';
  end if;
end;
$$;
