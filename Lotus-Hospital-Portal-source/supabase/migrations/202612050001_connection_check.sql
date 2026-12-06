create or replace function public.connection_check()
returns boolean
language sql
stable
security invoker
as $$
  select true;
$$;

revoke all on function public.connection_check() from public;
grant execute on function public.connection_check() to anon, authenticated;