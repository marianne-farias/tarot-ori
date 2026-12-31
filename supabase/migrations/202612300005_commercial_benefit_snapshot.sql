-- One authenticated request, no journal text, financial payloads or client clock.
create or replace function public.get_account_commercial_benefits()
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_user uuid:=auth.uid(); v_rule public.commercial_benefit_rules%rowtype;
 v_subject uuid; v_status text; v_kind text; v_start timestamptz; v_access jsonb; v_items jsonb:='[]';
begin
 if v_user is null then raise exception 'unauthenticated' using errcode='P0001'; end if;
 for v_rule in select * from public.commercial_benefit_rules order by product_code loop
  v_subject:=null;v_status:=null;
  select w.starts_at into v_start from public.commercial_calendar_window(v_rule.calendar_period,public.commercial_now()) w;
  if v_rule.kind='journey' then
   v_kind:='journey_report';
   select r.id,r.status into v_subject,v_status from public.journey_reports r
    where r.user_id=v_user and r.commercial_product_code=v_rule.product_code
      and (r.window_start=v_start or r.status in ('pending','processing','failed'))
      and r.status in ('pending','processing','failed','completed')
    order by case when r.status in ('pending','processing') then 0 else 1 end,r.created_at desc limit 1;
  else
   v_kind:='reading';
   select r.id,r.interpretation_status into v_subject,v_status from public.commercial_benefit_usage u
    join public.reading_sessions r on r.id=u.subject_id and r.user_id=u.user_id
    where u.user_id=v_user and u.product_code=v_rule.product_code and u.subject_kind='reading'
      and u.status in ('reserved','retryable') order by u.created_at desc limit 1;
  end if;
  v_access:=public.resolve_commercial_benefit(v_user,v_rule.product_code,v_subject)-'grantId'-'bucket';
  v_items:=v_items||jsonb_build_array(jsonb_build_object('productCode',v_rule.product_code,'access',v_access,
    'subject',case when v_subject is null then null else jsonb_build_object('id',v_subject,'status',v_status,'kind',v_kind) end));
 end loop;
 return v_items;
end; $$;
revoke all on function public.get_account_commercial_benefits() from public,anon,authenticated;
grant execute on function public.get_account_commercial_benefits() to authenticated;
