set test.commercial_now='2027-02-15 12:00:00-03';
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',false);
insert into public.catalog_versions(id,version,status) values('20000000-0000-4000-8000-000000000001','benefit-fixture','published');
insert into public.spreads(catalog_version_id,spread_id,name,count,sequential,purpose,occasion,offer,example_question,practice)
values('20000000-0000-4000-8000-000000000001','ori-mirror','Fixture',5,false,'Test','','','','');
insert into public.commercial_benefit_grants(user_id,product_code,source,provider,source_reference,plan_code,starts_at,ends_at)
values(auth.uid(),'spread:ori-mirror','subscription','manual','official-test','ori_plus_annual','2027-01-01','2028-01-01');
insert into public.reading_sessions(id,user_id,catalog_version_id,spread_id,status,draw_state)
select ('30000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,auth.uid(),'20000000-0000-4000-8000-000000000001','ori-mirror','created','{"total":5}'
from generate_series(1,4)n;
select public.reserve_commercial_benefit(auth.uid(),'spread:ori-mirror','first','reading','30000000-0000-4000-8000-000000000001');
update public.reading_sessions set interpretation_status='completed',interpretation='{"summary":"test"}' where id='30000000-0000-4000-8000-000000000001';
