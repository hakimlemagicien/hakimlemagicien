-- Staging-only DB test for 20261208150000_client_program_quick_edit (rolled back).
\set ON_ERROR_STOP 0
\set ON_ERROR_ROLLBACK on
\pset tuples_only on
\pset format unaligned
BEGIN;
select id as admin from auth.users where email='staging-admin@qa.test' \gset
-- an active assignment where some exercise repeats
select a.id as asg, a.client_id as client, a.source_template_id as tpl, x.id as row1, x.exercise_id as ex1, x.exercise_name_ar as ex1name
from client_program_assignments a
join client_program_weeks w on w.assignment_id=a.id join client_program_days d on d.week_id=w.id join client_program_exercises x on x.day_id=d.id
where a.status='active' and x.exercise_id is not null
  and (select count(*) from client_program_exercises x2 join client_program_days d2 on d2.id=x2.day_id join client_program_weeks w2 on w2.id=d2.week_id where w2.assignment_id=a.id and x2.exercise_id=x.exercise_id) > 1
limit 1 \gset
select '00 picked ' || :'ex1name' || ' occurrences=' || (select count(*) from client_program_exercises x join client_program_days d on d.id=x.day_id join client_program_weeks w on w.id=d.week_id where w.assignment_id=:'asg' and x.exercise_id=:'ex1');
select count(*) as tpl_before from program_template_exercises where true \gset
SET LOCAL ROLE authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'client','role','authenticated')::text, true) \g /dev/null
select concat('01 client calls -> ', admin_client_program_quick_edit(:'row1','remove'));
select set_config('request.jwt.claims', json_build_object('sub', :'admin','role','authenticated')::text, true) \g /dev/null
select concat('02 alternatives=', jsonb_array_length(admin_client_exercise_alternatives(:'row1')), ' first=', admin_client_exercise_alternatives(:'row1')->0->>'name_ar', ' same_group=', admin_client_exercise_alternatives(:'row1')->0->>'same_group');
select (admin_client_exercise_alternatives(:'row1')->0->>'id') as newex \gset
select concat('03 replace this -> rows=', (admin_client_program_quick_edit(:'row1','replace',:'newex','this','test'))->>'rows');
select concat('04 remaining old occurrences=', (select count(*) from client_program_exercises x join client_program_days d on d.id=x.day_id join client_program_weeks w on w.id=d.week_id where w.assignment_id=:'asg' and x.exercise_id=:'ex1'));
select concat('05 same exercise again -> ', admin_client_program_quick_edit(:'row1','replace',:'newex','this'));
select x.id as row2 from client_program_exercises x join client_program_days d on d.id=x.day_id join client_program_weeks w on w.id=d.week_id where w.assignment_id=:'asg' and x.exercise_id=:'ex1' limit 1 \gset
select concat('06 replace all -> rows=', (admin_client_program_quick_edit(:'row2','replace',:'newex','all'))->>'rows');
select concat('07 old left=', (select count(*) from client_program_exercises x join client_program_days d on d.id=x.day_id join client_program_weeks w on w.id=d.week_id where w.assignment_id=:'asg' and x.exercise_id=:'ex1'));
select concat('08 remove this -> rows=', (admin_client_program_quick_edit(:'row1','remove'))->>'rows');
select concat('09 row gone=', not exists(select 1 from client_program_exercises where id=:'row1'));
-- empty-day guard: try to remove every exercise of one day
select d.id as dayid from client_program_days d join client_program_weeks w on w.id=d.week_id where w.assignment_id=:'asg' and (select count(*) from client_program_exercises where day_id=d.id)=1 limit 1 \gset
select x.id as lonely from client_program_exercises x where x.day_id=:'dayid' limit 1 \gset
select concat('10 remove last exercise of a day -> ', admin_client_program_quick_edit(:'lonely','remove'));
select concat('11 status still=', status, ' starts_on unchanged') from client_program_assignments where id=:'asg';
RESET ROLE;
select concat('12 template rows unchanged=', (select count(*) from program_template_exercises) = :tpl_before);
select concat('13 audit events=', count(*)) from audit_events where event_type like 'client_program_exercise_quick_%' and created_at > now() - interval '1 minute';
ROLLBACK;

-- empty-day guard
\set ON_ERROR_STOP 0
\set ON_ERROR_ROLLBACK on
\pset tuples_only on
\pset format unaligned
BEGIN;
select id as admin from auth.users where email='staging-admin@qa.test' \gset
select d.id as dayid from client_program_days d join client_program_weeks w on w.id=d.week_id join client_program_assignments a on a.id=w.assignment_id where a.status='active' and (select count(*) from client_program_exercises where day_id=d.id)>1 limit 1 \gset
select x.id as keep from client_program_exercises x where x.day_id=:'dayid' order by sort_order limit 1 \gset
delete from client_program_exercises where day_id=:'dayid' and id<>:'keep';
SET LOCAL ROLE authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'admin','role','authenticated')::text, true) \g /dev/null
select concat('10 remove last exercise of a day -> ', admin_client_program_quick_edit(:'keep','remove'));
select concat('11 still there=', exists(select 1 from client_program_exercises where id=:'keep'));
ROLLBACK;
