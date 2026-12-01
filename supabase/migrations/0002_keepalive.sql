-- Пинг, чтобы бесплатный Supabase не засыпал.
-- Вставьте файл в SQL Editor один раз, после 0001_init.sql.
-- Повторный запуск безопасен.

create table if not exists public.keepalive_log (
  id bigint generated always as identity primary key,
  ts timestamptz not null default now(),
  source text not null check (source in ('github-actions', 'manual')),
  ok boolean not null default true
);

create index if not exists keepalive_log_ts_idx on public.keepalive_log (ts desc);

alter table public.keepalive_log enable row level security;
alter table public.keepalive_log force row level security;

grant select on public.keepalive_log to authenticated;
revoke insert, update, delete on public.keepalive_log from anon, authenticated;

drop policy if exists keepalive_log_select on public.keepalive_log;
create policy keepalive_log_select on public.keepalive_log
  for select to authenticated
  using (public.is_admin());

-- Пишет строку и оставляет только последние 100. Вызывает GitHub ключом anon.
create or replace function public.record_keepalive(p_source text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_source is distinct from 'github-actions' and p_source is distinct from 'manual' then
    raise exception 'Неизвестный источник пинга';
  end if;
  insert into public.keepalive_log (source, ok) values (p_source, true);
  delete from public.keepalive_log
  where id in (
    select id from public.keepalive_log
    order by ts desc, id desc
    offset 100
  );
end;
$$;

revoke all on function public.record_keepalive(text) from public;
grant execute on function public.record_keepalive(text) to anon, service_role;

grant all on table public.keepalive_log to service_role;
grant all on all sequences in schema public to service_role;
