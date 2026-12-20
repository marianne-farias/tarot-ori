create or replace function public.lookup_email_auth_flow(p_email text)
returns text
language sql
security definer
set search_path = ''
as $$
  select case
    when exists (
      select 1
      from auth.users as account
      where lower(account.email) = lower(trim(p_email))
        and account.email_confirmed_at is not null
    ) then 'code'
    when exists (
      select 1
      from auth.users as account
      where lower(account.email) = lower(trim(p_email))
    ) then 'confirmation'
    else 'signup'
  end;
$$;

revoke all on function public.lookup_email_auth_flow(text) from public, anon, authenticated;
grant execute on function public.lookup_email_auth_flow(text) to service_role;
