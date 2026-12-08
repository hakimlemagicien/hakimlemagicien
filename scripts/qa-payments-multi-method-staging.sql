-- Staging-only DB journey test for 20261208120000_payments_multi_method_v1 (everything is rolled back).
-- Run: psql "<STAGING pooler url>" -e -f scripts/qa-payments-multi-method-staging.sql
\set ON_ERROR_STOP 0
\set ON_ERROR_ROLLBACK on
\pset format unaligned
\pset tuples_only on
BEGIN;
select id as client from auth.users where email='p3-free@qa.test' \gset
select id as other from auth.users where email='staging-client-free@qa.test' \gset
select id as admin from auth.users where email='staging-admin@qa.test' \gset
SET LOCAL ROLE authenticated;
-- helper identity switch
select set_config('request.jwt.claims', json_build_object('sub', :'client', 'role','authenticated')::text, true) \g /dev/null
select concat('01 create while gate OFF -> ', coalesce((select (create_payment_request('premium',3,'whatsapp'))->>'id'),'?'));
select set_config('request.jwt.claims', json_build_object('sub', :'admin', 'role','authenticated')::text, true) \g /dev/null
select concat('02 admin gate ON -> ', (admin_save_payment_settings('{"accepting_payments":true}'))->>'accepting_payments');
select (admin_save_bank_account('{"country":"المغرب","currency":"MAD","beneficiary_name":"TEST ONLY","bank_name":"Test Bank","iban":"MA64011519000001205000534921","swift":"BCMAMAMC"}'))->>'id' as bank \gset
select concat('03 bank saved ', :'bank');
select concat('04 bad iban -> ', (admin_save_bank_account('{"country":"x1","currency":"USD","beneficiary_name":"ab","bank_name":"ab","iban":"123"}'))->>'id');
select concat('05 whatsapp phone -> ', ((admin_save_payment_method('{"key":"whatsapp","whatsapp_phone":"+212 600-000000"}'))->'config'->>'phone'));
select concat('06 card available blocked -> ', (admin_save_payment_method('{"key":"visa","status":"available"}'))->>'status');
select set_config('request.jwt.claims', json_build_object('sub', :'client', 'role','authenticated')::text, true) \g /dev/null
select concat('07 config methods=', jsonb_array_length(c->'methods') || ' banks=' || jsonb_array_length(c->'bank_accounts')) from get_payment_checkout_config() c;
select (create_payment_request('premium',3,'bank_transfer', :'bank'::uuid)) as r1 \gset
select concat('08 created ', (:'r1'::jsonb->>'reference_code') || ' amount=' || (:'r1'::jsonb->>'amount') || ' status=' || (:'r1'::jsonb->>'display_status'));
select :'r1'::jsonb->>'id' as p1 \gset
select concat('09 idempotent same id -> ', ((create_payment_request('premium',3,'bank_transfer', :'bank'::uuid))->>'id' = :'p1'));
insert into payments(user_id,amount,method) values (:'client',1,'other');
select '10b direct update -> ' ; update payments set amount=1 where id=:'p1';
select concat('11 bad proof path -> ', (submit_payment_request(:'p1', 'someone/payments/x/a.jpg'))->>'status');
select concat('12 bank without proof -> ', (submit_payment_request(:'p1', null))->>'status');
select concat('13 submit -> ', (submit_payment_request(:'p1', :'client' || '/payments/' || :'p1' || '/proof.jpg'))->>'display_status');
select concat('14 new request while under review -> ', (create_payment_request('essential',3,'whatsapp'))->>'id');
select set_config('request.jwt.claims', json_build_object('sub', :'other', 'role','authenticated')::text, true) \g /dev/null
select concat('15 other client cancels -> ', (cancel_my_payment_request(:'p1'))->>'status');
select concat('16 other client admin list -> ', (admin_list_payment_requests('{}'))::text);
select concat('16b other client sees rows=', count(*)) from payments where id=:'p1';
select set_config('request.jwt.claims', json_build_object('sub', :'admin', 'role','authenticated')::text, true) \g /dev/null
select concat('17 pulse ', admin_payment_requests_pulse()::text);
select concat('18 approve -> ', (admin_review_payment_request(:'p1','approve','received'))->>'display_status');
select concat('19 approve again -> ', (admin_review_payment_request(:'p1','approve',null))->>'status');
select concat('20 membership ', tier || ' ends ' || to_char(ends_at,'YYYY-MM-DD') || ' src=' || source) from memberships where user_id=:'client' and is_active;
select set_config('request.jwt.claims', json_build_object('sub', :'client', 'role','authenticated')::text, true) \g /dev/null
select concat('21 downgrade -> ', (create_payment_request('essential',3,'whatsapp'))->>'id');
select (create_payment_request('premium',6,'whatsapp'))->>'id' as p2 \gset
select concat('22 renewal amount ', amount) from payments where id=:'p2';
select concat('23 whatsapp submit -> ', (submit_payment_request(:'p2'))->>'display_status');
select set_config('request.jwt.claims', json_build_object('sub', :'admin', 'role','authenticated')::text, true) \g /dev/null
select concat('24 approve renewal -> ', (admin_review_payment_request(:'p2','approve',null))->>'membership_ends_at');
select concat('25 rows active=', count(*)) from memberships where user_id=:'client' and is_active;
select set_config('request.jwt.claims', json_build_object('sub', :'client', 'role','authenticated')::text, true) \g /dev/null
select (create_payment_request('vip',3,'whatsapp'))->>'id' as p3 \gset
select submit_payment_request(:'p3') \g /dev/null
select set_config('request.jwt.claims', json_build_object('sub', :'admin', 'role','authenticated')::text, true) \g /dev/null
select concat('26 reject no note -> ', (admin_review_payment_request(:'p3','reject',''))->>'status');
select concat('27 reject -> ', (admin_review_payment_request(:'p3','reject','لم يصل المبلغ'))->>'display_status');
select concat('28 refund p2 -> ', (admin_refund_payment(:'p2','طلب العميل', true))->>'membership_revoked');
select concat('29 membership after refund ', tier || ' src=' || source) from memberships where user_id=:'client' and is_active;
select concat('30 stats ', (admin_list_payment_requests('{}'))->'stats');
select concat('31 search by ref count=', jsonb_array_length((admin_list_payment_requests(jsonb_build_object('search', lower((select reference_code) from payments where id=:'p1')))))->'items');
-- expiry
RESET ROLE;
update memberships set is_active=false where user_id=:'client' and is_active;
update memberships set is_active=true, ends_at=now()-interval '1 day' where user_id=:'client' and tier='premium';
SET LOCAL ROLE authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'client', 'role','authenticated')::text, true) \g /dev/null
select concat('32 history count=', jsonb_array_length(get_my_payment_requests(30)));
select concat('33 after expiry active=', tier) from memberships where user_id=:'client' and is_active;
select concat('34 client notifications=', jsonb_array_length(client_list_product_notifications(30)));
ROLLBACK;
