-- Права для уже созданной базы. Новые проекты Supabase не выдают
-- service_role доступ к таблицам сами. Запускайте после 0001 и 0002.
-- Повторный запуск безопасен.
--
-- Кто что может:
--   anon            — только выполнить record_keepalive (пинг с GitHub). Таблицы не читает.
--   authenticated   — читать таблицы по правилам RLS. Запись с браузера закрыта.
--                     Ему нужны функции current_email, current_profile, is_member,
--                     is_admin, can_edit_catalog: их вызывают эти правила.
--   service_role    — полный доступ к таблицам, последовательностям и функциям.
--                     Этим ключом сервер читает profiles, пишет журналы,
--                     делает списание, импорт, стирание и восстановление
--                     (в том числе npm run seed / wipe / restore).
--                     RLS для service_role не применяется (роль обходит его),
--                     но без GRANT Postgres отвечает permission denied.

grant usage on schema public to anon, authenticated, service_role;

grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

grant select on public.profiles, public.settings, public.reagents, public.containers, public.movements to authenticated;
grant select on public.access_log, public.search_log, public.structure_edits to authenticated;

revoke insert, update, delete on public.profiles from anon, authenticated;
revoke insert, update, delete on public.settings from anon, authenticated;
revoke insert, update, delete on public.reagents from anon, authenticated;
revoke insert, update, delete on public.containers from anon, authenticated;
revoke insert, update, delete on public.movements from anon, authenticated;
revoke insert, update, delete on public.access_log from anon, authenticated;
revoke insert, update, delete on public.search_log from anon, authenticated;
revoke insert, update, delete on public.structure_edits from anon, authenticated;

revoke all on function public.current_email() from public;
revoke all on function public.current_profile() from public;
revoke all on function public.is_member() from public;
revoke all on function public.is_admin() from public;
revoke all on function public.can_edit_catalog() from public;

grant execute on function public.current_email() to authenticated, service_role;
grant execute on function public.current_profile() to authenticated, service_role;
grant execute on function public.is_member() to authenticated, service_role;
grant execute on function public.is_admin() to authenticated, service_role;
grant execute on function public.can_edit_catalog() to authenticated, service_role;

do $$
begin
  if exists (
    select 1 from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'keepalive_log'
  ) then
    execute 'grant select on public.keepalive_log to authenticated';
    execute 'grant all on table public.keepalive_log to service_role';
    execute 'revoke insert, update, delete on public.keepalive_log from anon, authenticated';
  end if;
  if exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'record_keepalive'
  ) then
    execute 'revoke all on function public.record_keepalive(text) from public';
    execute 'grant execute on function public.record_keepalive(text) to anon, service_role';
  end if;
end $$;

alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;
