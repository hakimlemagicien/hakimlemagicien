-- Training V2 (2026-12-07): coach Hakim motivational messages shown on the workout intro.
-- One message per session, chosen by gender, goal family and the client's real training
-- situation (first session, return after a break, streak, partial last session, improving).
-- History per client avoids repeats. Admins manage the library from /admin/coach-messages.

create table if not exists public.coach_motivation_messages (
  id uuid primary key default gen_random_uuid(),
  text_ar text not null check (length(btrim(text_ar)) > 0),
  audience text not null default 'all' check (audience in ('all', 'male', 'female')),
  goal_family text check (goal_family in ('muscle', 'fat_loss', 'glutes', 'shape', 'fitness')),
  situation text not null default 'general' check (
    situation in ('general', 'first_session', 'return_after_break', 'streak', 'after_partial', 'improving')
  ),
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.coach_motivation_history (
  id bigint generated always as identity primary key,
  client_id uuid not null references auth.users(id) on delete cascade,
  message_id uuid not null references public.coach_motivation_messages(id) on delete cascade,
  situation text not null,
  shown_at timestamptz not null default now()
);

create index if not exists coach_motivation_history_client_idx
  on public.coach_motivation_history (client_id, shown_at desc);

alter table public.coach_motivation_messages enable row level security;
alter table public.coach_motivation_history enable row level security;

drop policy if exists coach_motivation_messages_admin_all on public.coach_motivation_messages;
create policy coach_motivation_messages_admin_all on public.coach_motivation_messages
  for all to authenticated
  using (public.has_role(auth.uid(), 'admin'))
  with check (public.has_role(auth.uid(), 'admin'));

drop policy if exists coach_motivation_history_own_read on public.coach_motivation_history;
create policy coach_motivation_history_own_read on public.coach_motivation_history
  for select to authenticated
  using (client_id = auth.uid() or public.has_role(auth.uid(), 'admin'));

-- Situation from the client's real sessions (completed or partial).
create or replace function public._coach_motivation_situation(p_user uuid)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_total integer;
  v_last_date date;
  v_last_status text;
  v_recent integer;
  v_last_sets integer;
  v_prev_sets integer;
begin
  select count(*) into v_total
  from workout_sessions
  where user_id = p_user and status in ('COMPLETED', 'PARTIALLY_COMPLETED');

  if v_total = 0 then
    return 'first_session';
  end if;

  select session_date, status, coalesce(completed_working_sets, 0)
    into v_last_date, v_last_status, v_last_sets
  from workout_sessions
  where user_id = p_user and status in ('COMPLETED', 'PARTIALLY_COMPLETED')
  order by session_date desc, completed_at desc nulls last
  limit 1;

  if v_last_date <= current_date - 7 then
    return 'return_after_break';
  end if;

  if v_last_status = 'PARTIALLY_COMPLETED' then
    return 'after_partial';
  end if;

  select count(*) into v_recent
  from workout_sessions
  where user_id = p_user
    and status in ('COMPLETED', 'PARTIALLY_COMPLETED')
    and session_date > current_date - 8;
  if v_recent >= 3 then
    return 'streak';
  end if;

  select coalesce(completed_working_sets, 0) into v_prev_sets
  from workout_sessions
  where user_id = p_user and status in ('COMPLETED', 'PARTIALLY_COMPLETED')
  order by session_date desc, completed_at desc nulls last
  offset 1 limit 1;
  if v_prev_sets is not null and v_last_sets > v_prev_sets then
    return 'improving';
  end if;

  return 'general';
end;
$$;

-- Next message for the signed-in client; records it so the same text is not repeated soon.
create or replace function public.client_next_motivation_message(
  p_gender text default null,
  p_goal_family text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_situation text;
  v_gender text := case when p_gender in ('male', 'female') then p_gender else null end;
  v_goal text := case
    when p_goal_family in ('muscle', 'fat_loss', 'glutes', 'shape', 'fitness') then p_goal_family
    else null
  end;
  v_pick record;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  v_situation := public._coach_motivation_situation(v_uid);

  with candidates as (
    select m.id, m.text_ar, m.situation,
      (select max(h.shown_at) from coach_motivation_history h
        where h.client_id = v_uid and h.message_id = m.id) as last_shown
    from coach_motivation_messages m
    where m.is_active
      and (m.audience = 'all' or m.audience = v_gender)
      and (m.goal_family is null or m.goal_family = v_goal)
      and (
        m.situation = v_situation
        or (
          m.situation = 'general'
          -- first session / return: speak to that moment when such messages exist
          and not (
            v_situation in ('first_session', 'return_after_break')
            and exists (
              select 1 from coach_motivation_messages s
              where s.is_active and s.situation = v_situation
                and (s.audience = 'all' or s.audience = v_gender)
            )
          )
        )
      )
  )
  select * into v_pick
  from candidates
  order by last_shown asc nulls first, (situation = v_situation) desc, random()
  limit 1;

  if v_pick.id is null then
    return jsonb_build_object('id', null, 'text', null, 'situation', v_situation);
  end if;

  insert into coach_motivation_history (client_id, message_id, situation)
  values (v_uid, v_pick.id, v_situation);

  return jsonb_build_object('id', v_pick.id, 'text', v_pick.text_ar, 'situation', v_situation);
end;
$$;

revoke all on function public._coach_motivation_situation(uuid) from public, anon, authenticated;
revoke all on function public.client_next_motivation_message(text, text) from public, anon;
grant execute on function public.client_next_motivation_message(text, text) to authenticated;

-- Seed: 100 messages written for coach Hakim (owner reviews and edits them in the admin).
insert into public.coach_motivation_messages (text_ar, audience, goal_family, situation, sort_order)
select v.text_ar, v.audience, v.goal_family, v.situation, v.sort_order
from (values
  ('أهلاً {name}، هذه أول حصة لنا معاً. أنا معك خطوة بخطوة، لنبدأ!', 'male', null, 'first_session', 1),
  ('{name}، البداية هي أصعب خطوة وأنت قمت بها الآن. فخور بك.', 'male', null, 'first_session', 2),
  ('أول حصة يا {name}! ركّز على الأداء الصحيح قبل الوزن، والباقي عليّ.', 'male', null, 'first_session', 3),
  ('مرحباً بك في أول تمرين يا {name}. اليوم نضع حجر الأساس لجسمك الجديد.', 'male', null, 'first_session', 4),
  ('سعيد بعودتك يا بطل! لا تفكر في الأيام الماضية، فكّر في حصة اليوم.', 'male', null, 'return_after_break', 5),
  ('رجعت يا {name}، وهذا أهم شيء. سنبدأ بهدوء ونعود لمستواك بسرعة.', 'male', null, 'return_after_break', 6),
  ('الغياب لا يمحو تعبك السابق يا {name}. جسمك يتذكر، لنكمل.', 'male', null, 'return_after_break', 7),
  ('أهلاً من جديد يا {name}! كل بطل يتوقف أحياناً، المهم أن يعود.', 'male', null, 'return_after_break', 8),
  ('اشتقت لتمارينك يا {name}. حصة اليوم بداية جديدة، خذها خطوة بخطوة.', 'male', null, 'return_after_break', 9),
  ('التزامك هذا الأسبوع رائع يا {name}. هكذا تُبنى النتائج.', 'male', null, 'streak', 10),
  ('حصة أخرى في سلسلتك يا {name}! استمرارك يصنع الفرق.', 'male', null, 'streak', 11),
  ('{name}، أنت لا تتمرن بالصدفة، أنت تبني عادة. واصل.', 'male', null, 'streak', 12),
  ('انضباطك يتكلم عنك يا {name}. لنحافظ على هذا الإيقاع اليوم.', 'male', null, 'streak', 13),
  ('ثلاث حصص وأكثر هذا الأسبوع! أنت في الطريق الصحيح يا بطل.', 'male', null, 'streak', 14),
  ('الحصة الماضية لم تكتمل، وهذا طبيعي يا {name}. اليوم فرصتك لتكملها بقوة.', 'male', null, 'after_partial', 15),
  ('لا بأس بما فات يا {name}. أهم شيء أنك هنا الآن، لنعطِ هذه الحصة كل شيء.', 'male', null, 'after_partial', 16),
  ('{name}، كل حصة تكملها أقوى من التي قبلها. اليوم نكملها للنهاية.', 'male', null, 'after_partial', 17),
  ('خذ وقتك في الراحة اليوم يا {name}، وركّز على إنهاء كل الجولات.', 'male', null, 'after_partial', 18),
  ('أداؤك في تحسن واضح يا {name}! لنرفع المستوى خطوة اليوم.', 'male', null, 'improving', 19),
  ('أرقامك تتقدم يا {name}، وأنا أرى ذلك. استمر بنفس التركيز.', 'male', null, 'improving', 20),
  ('{name}، أنت أقوى من الحصة الماضية. أثبت ذلك اليوم.', 'male', null, 'improving', 21),
  ('تطورك حقيقي يا بطل. كل جولة اليوم تقربك أكثر من هدفك.', 'male', null, 'improving', 22),
  ('هل أنت مستعد يا {name}؟ لنبدأ!', 'male', null, 'general', 23),
  ('أنا معك يا {name}، لنبدأ!', 'male', null, 'general', 24),
  ('اليوم فرصة لتصبح أقوى يا {name}.', 'male', null, 'general', 25),
  ('حصة جديدة، خطوة جديدة نحو هدفك يا {name}.', 'male', null, 'general', 26),
  ('{name}، العضلات تُبنى بالتكرار الصحيح والراحة الكافية. ركّز على كل جولة.', 'male', 'muscle', 'general', 27),
  ('كل مجموعة اليوم رسالة لعضلاتك أن تكبر يا {name}.', 'male', 'muscle', 'general', 28),
  ('ركّز على الحركة البطيئة والتحكم يا {name}، هكذا تكبر العضلات.', 'male', 'muscle', 'general', 29),
  ('وزن مضبوط وتكرار صحيح، هذه وصفتنا اليوم يا {name}.', 'male', 'muscle', 'general', 30),
  ('{name}، القوة لا تأتي في يوم، لكنها تأتي بالتزامك كل يوم.', 'male', 'muscle', 'general', 31),
  ('اليوم نبني يا {name}. سجّل أوزانك بدقة لأتابع تطورك.', 'male', 'muscle', 'general', 32),
  ('كل دقيقة تتحرك فيها اليوم تقربك من جسمك المثالي يا {name}.', 'male', 'fat_loss', 'general', 33),
  ('{name}، الدهون لا تحب الاستمرارية، وأنت مستمر. لنبدأ!', 'male', 'fat_loss', 'general', 34),
  ('حافظ على إيقاعك ولا تطِل الراحة يا {name}، جسمك يحرق أكثر.', 'male', 'fat_loss', 'general', 35),
  ('اليوم نحرق ونقوى معاً يا {name}. ركّز على النفَس والإيقاع.', 'male', 'fat_loss', 'general', 36),
  ('{name}، النتيجة تظهر في المرآة بعد أسابيع، لكنها تُصنع اليوم.', 'male', 'fat_loss', 'general', 37),
  ('لياقتك تتحسن مع كل حصة يا {name}. لنستمتع بتمرين اليوم.', 'male', 'fitness', 'general', 38),
  ('{name}، تنفّس جيداً وحافظ على إيقاعك، اليوم نبني لياقتك.', 'male', 'fitness', 'general', 39),
  ('جسم نشيط وطاقة أعلى، هذا ما نبنيه اليوم يا {name}.', 'male', 'fitness', 'general', 40),
  ('كل حركة اليوم تجعل يومك أسهل يا {name}. لنبدأ!', 'male', 'fitness', 'general', 41),
  ('{name}، شكل جسمك يتغير بتمارين صحيحة وصبر. اليوم جزء من هذا التغيير.', 'male', 'shape', 'general', 42),
  ('نبني العضل ونخفف الدهون في نفس الوقت يا {name}. ركّز على الأداء.', 'male', 'shape', 'general', 43),
  ('جسم متناسق يحتاج التزاماً، وأنت ملتزم يا {name}.', 'male', 'shape', 'general', 44),
  ('أهلاً {name}، هذه أول حصة لنا معاً. أنا معكِ خطوة بخطوة، لنبدأ!', 'female', null, 'first_session', 45),
  ('{name}، البداية هي أصعب خطوة وأنتِ قمتِ بها الآن. فخور بكِ.', 'female', null, 'first_session', 46),
  ('أول حصة يا {name}! ركّزي على الأداء الصحيح قبل الوزن، والباقي عليّ.', 'female', null, 'first_session', 47),
  ('مرحباً بكِ في أول تمرين يا {name}. اليوم نضع أساس جسمكِ الجديد.', 'female', null, 'first_session', 48),
  ('سعيد بعودتكِ يا {name}! لا تفكري في الأيام الماضية، فكّري في حصة اليوم.', 'female', null, 'return_after_break', 49),
  ('رجعتِ يا {name}، وهذا أهم شيء. سنبدأ بهدوء ونعود لمستواكِ بسرعة.', 'female', null, 'return_after_break', 50),
  ('الغياب لا يمحو تعبكِ السابق يا {name}. جسمكِ يتذكر، لنكمل.', 'female', null, 'return_after_break', 51),
  ('أهلاً من جديد يا {name}! التوقف يحدث للجميع، المهم أنكِ عدتِ.', 'female', null, 'return_after_break', 52),
  ('حصة اليوم بداية جديدة يا {name}، خذيها خطوة بخطوة.', 'female', null, 'return_after_break', 53),
  ('التزامكِ هذا الأسبوع رائع يا {name}. هكذا تُبنى النتائج.', 'female', null, 'streak', 54),
  ('حصة أخرى في سلسلتكِ يا {name}! استمراركِ يصنع الفرق.', 'female', null, 'streak', 55),
  ('{name}، أنتِ لا تتمرنين بالصدفة، أنتِ تبنين عادة. واصلي.', 'female', null, 'streak', 56),
  ('انضباطكِ يتكلم عنكِ يا {name}. لنحافظ على هذا الإيقاع اليوم.', 'female', null, 'streak', 57),
  ('ثلاث حصص وأكثر هذا الأسبوع! أنتِ في الطريق الصحيح يا {name}.', 'female', null, 'streak', 58),
  ('الحصة الماضية لم تكتمل، وهذا طبيعي يا {name}. اليوم فرصتكِ لتكمليها بقوة.', 'female', null, 'after_partial', 59),
  ('لا بأس بما فات يا {name}. أهم شيء أنكِ هنا الآن، لنعطِ هذه الحصة كل شيء.', 'female', null, 'after_partial', 60),
  ('{name}، كل حصة تكملينها أقوى من التي قبلها. اليوم نكملها للنهاية.', 'female', null, 'after_partial', 61),
  ('خذي وقتكِ في الراحة اليوم يا {name}، وركّزي على إنهاء كل الجولات.', 'female', null, 'after_partial', 62),
  ('أداؤكِ في تحسن واضح يا {name}! لنرفع المستوى خطوة اليوم.', 'female', null, 'improving', 63),
  ('أرقامكِ تتقدم يا {name}، وأنا أرى ذلك. استمري بنفس التركيز.', 'female', null, 'improving', 64),
  ('{name}، أنتِ أقوى من الحصة الماضية. أثبتي ذلك اليوم.', 'female', null, 'improving', 65),
  ('تطوركِ حقيقي يا {name}. كل جولة اليوم تقربكِ أكثر من هدفكِ.', 'female', null, 'improving', 66),
  ('هل أنتِ مستعدة يا {name}؟ لنبدأ!', 'female', null, 'general', 67),
  ('أنا معكِ يا {name}، لنبدأ!', 'female', null, 'general', 68),
  ('اليوم فرصة لتصبحي أقوى يا {name}.', 'female', null, 'general', 69),
  ('حصة جديدة، خطوة جديدة نحو هدفكِ يا {name}.', 'female', null, 'general', 70),
  ('{name}، الأرداف تكبر بالتركيز على الانقباض في أعلى الحركة. ركّزي على كل تكرار.', 'female', 'glutes', 'general', 71),
  ('كل مجموعة اليوم تقربكِ من الشكل الذي تحلمين به يا {name}.', 'female', 'glutes', 'general', 72),
  ('اضغطي الأرداف في كل تكرار يا {name}، هنا يُصنع الفرق.', 'female', 'glutes', 'general', 73),
  ('{name}، التحكم أهم من السرعة. حركة بطيئة وانقباض قوي.', 'female', 'glutes', 'general', 74),
  ('الأوزان تتقدم تدريجياً يا {name}، سجّلي كل جولة لأتابع تطوركِ.', 'female', 'glutes', 'general', 75),
  ('اليوم نبني يا {name}. ثقي بالخطة وركّزي على الأداء.', 'female', 'glutes', 'general', 76),
  ('كل دقيقة تتحركين فيها اليوم تقربكِ من هدفكِ يا {name}.', 'female', 'fat_loss', 'general', 77),
  ('{name}، الاستمرارية سر خسارة الدهون، وأنتِ مستمرة. لنبدأ!', 'female', 'fat_loss', 'general', 78),
  ('حافظي على إيقاعكِ يا {name}، جسمكِ يحرق أكثر مع كل جولة.', 'female', 'fat_loss', 'general', 79),
  ('اليوم نحرق ونقوى معاً يا {name}. ركّزي على النفَس والإيقاع.', 'female', 'fat_loss', 'general', 80),
  ('{name}، النتيجة تظهر في المرآة بعد أسابيع، لكنها تُصنع اليوم.', 'female', 'fat_loss', 'general', 81),
  ('{name}، جسم مشدود ومتناسق يبدأ من تمارين صحيحة وصبر.', 'female', 'shape', 'general', 82),
  ('كل تكرار اليوم يشد جسمكِ أكثر يا {name}. ركّزي على الأداء.', 'female', 'shape', 'general', 83),
  ('{name}، القوام الجميل يحتاج التزاماً، وأنتِ ملتزمة.', 'female', 'shape', 'general', 84),
  ('نشد ونقوي جسمكِ خطوة بخطوة يا {name}. لنبدأ!', 'female', 'shape', 'general', 85),
  ('لياقتكِ تتحسن مع كل حصة يا {name}. لنستمتع بتمرين اليوم.', 'female', 'fitness', 'general', 86),
  ('{name}، تنفسي جيداً وحافظي على إيقاعكِ، اليوم نبني لياقتكِ.', 'female', 'fitness', 'general', 87),
  ('طاقة أعلى ويوم أفضل، هذا ما نبنيه اليوم يا {name}.', 'female', 'fitness', 'general', 88),
  ('التزامك يصنع الفرق.', 'all', null, 'general', 89),
  ('كل حصة خطوة نحو هدفك.', 'all', null, 'general', 90),
  ('اليوم يوم جديد لنصبح أقوى.', 'all', null, 'general', 91),
  ('لنبدأ بقوة ونُنهي بفخر.', 'all', null, 'general', 92),
  ('القوة تُبنى جولة بعد جولة.', 'all', null, 'general', 93),
  ('حصة اليوم استثمار في صحتك.', 'all', null, 'general', 94),
  ('التقدم الصغير كل يوم يصنع نتائج كبيرة.', 'all', null, 'general', 95),
  ('الأداء الصحيح أهم من السرعة.', 'all', null, 'general', 96),
  ('نفَس عميق، تركيز كامل، ولنبدأ.', 'all', null, 'general', 97),
  ('جسمك يستحق هذه الساعة من يومك.', 'all', null, 'general', 98),
  ('النتائج تأتي لمن يستمر، ونحن مستمرون.', 'all', null, 'general', 99),
  ('مع الكوتش حكيم، كل جولة لها هدف.', 'all', null, 'general', 100)
) as v(text_ar, audience, goal_family, situation, sort_order)
where not exists (select 1 from public.coach_motivation_messages);

do $$
begin
  if (select count(*) from public.coach_motivation_messages) < 100 then
    raise exception 'coach_motivation_messages seed incomplete';
  end if;
end;
$$;
