-- Инвентарь реактивов. Вставьте этот файл целиком в Supabase → SQL Editor → Run.
-- Повторный запуск безопасен: объекты создаются заново только если их ещё нет.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique,
  email text not null unique,
  role text not null default 'user' check (role in ('admin', 'user')),
  name text not null default '',
  active boolean not null default true,
  added_at timestamptz not null default now(),
  added_by text not null default ''
);

create table if not exists public.settings (
  key text primary key,
  value text not null
);

insert into public.settings (key, value)
values ('add_reagents', 'admin')
on conflict (key) do nothing;

create table if not exists public.reagents (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  synonyms text not null default '',
  cas text not null default '',
  formula text not null default '',
  smiles text not null default '',
  canonical_smiles text not null default '',
  exact_key text not null default '',
  fingerprint text not null default '',
  inchi text not null default '',
  inchikey text not null default '',
  molar_mass numeric,
  molblock text not null default '',
  svg text not null default '',
  density_g_ml numeric,
  notes text not null default '',
  category text not null default '',
  source_file text not null default '',
  catalog_no text not null default '',
  structure_source text not null default '',
  structure_confidence text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by text not null default ''
);

create index if not exists reagents_exact_key_idx on public.reagents (exact_key);
create index if not exists reagents_name_idx on public.reagents (name);
create index if not exists reagents_cas_idx on public.reagents (cas);

create table if not exists public.containers (
  id uuid primary key default gen_random_uuid(),
  reagent_id uuid not null references public.reagents (id) on delete cascade,
  label text not null default '',
  room text not null default '',
  cabinet text not null default '',
  shelf text not null default '',
  position text not null default '',
  form text not null default '' check (form in ('', 'solid', 'liquid')),
  amount numeric,
  unit text not null default '',
  initial_amount numeric,
  notes text not null default '',
  status text not null default 'active' check (status in ('active', 'empty', 'unknown', 'removed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists containers_reagent_idx on public.containers (reagent_id);

create table if not exists public.movements (
  id uuid primary key default gen_random_uuid(),
  ts timestamptz not null default now(),
  user_email text not null default '',
  reagent_id uuid references public.reagents (id) on delete cascade,
  container_id uuid,
  action text not null,
  amount numeric,
  unit text not null default '',
  remaining_after numeric,
  remaining_unit text not null default '',
  note text not null default ''
);

create index if not exists movements_reagent_idx on public.movements (reagent_id, ts desc);

create table if not exists public.access_log (
  id uuid primary key default gen_random_uuid(),
  ts timestamptz not null default now(),
  user_email text not null default '',
  event text not null,
  detail text not null default ''
);

create table if not exists public.search_log (
  id uuid primary key default gen_random_uuid(),
  ts timestamptz not null default now(),
  user_email text not null default '',
  query_type text not null,
  query_text text not null default '',
  smiles text not null default '',
  mode text not null default '',
  result_count integer
);

create table if not exists public.structure_edits (
  id uuid primary key default gen_random_uuid(),
  ts timestamptz not null default now(),
  user_email text not null default '',
  reagent_id uuid,
  reagent_name text not null default '',
  old_smiles text not null default '',
  new_smiles text not null default ''
);

create or replace function public.current_email()
returns text
language sql
stable
as $$
  select lower(coalesce(auth.jwt() ->> 'email', ''));
$$;

create or replace function public.current_profile()
returns public.profiles
language sql
stable
security definer
set search_path = public
as $$
  select p.*
  from public.profiles p
  where p.active
    and (
      p.auth_user_id = auth.uid()
      or (public.current_email() <> '' and lower(p.email) = public.current_email())
    )
  order by (p.auth_user_id is not distinct from auth.uid()) desc
  limit 1;
$$;

create or replace function public.is_member()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.current_profile());
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.current_profile() p where p.role = 'admin');
$$;

-- Кто может добавлять вещества и править структуры: admin или all.
create or replace function public.can_edit_catalog()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_admin()
    or (
      public.is_member()
      and exists (
        select 1 from public.settings s
        where s.key = 'add_reagents' and s.value = 'all'
      )
    );
$$;

alter table public.profiles enable row level security;
alter table public.settings enable row level security;
alter table public.reagents enable row level security;
alter table public.containers enable row level security;
alter table public.movements enable row level security;
alter table public.access_log enable row level security;
alter table public.search_log enable row level security;
alter table public.structure_edits enable row level security;

alter table public.profiles force row level security;
alter table public.settings force row level security;
alter table public.reagents force row level security;
alter table public.containers force row level security;
alter table public.movements force row level security;
alter table public.access_log force row level security;
alter table public.search_log force row level security;
alter table public.structure_edits force row level security;

grant usage on schema public to anon, authenticated;

grant select on public.profiles, public.settings, public.reagents, public.containers, public.movements to authenticated;
grant select on public.access_log, public.search_log, public.structure_edits to authenticated;

drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select to authenticated
  using (
    public.is_admin()
    or auth_user_id = auth.uid()
    or lower(email) = public.current_email()
  );

drop policy if exists settings_select on public.settings;
create policy settings_select on public.settings
  for select to authenticated
  using (public.is_member());

drop policy if exists reagents_select on public.reagents;
create policy reagents_select on public.reagents
  for select to authenticated
  using (public.is_member());

drop policy if exists containers_select on public.containers;
create policy containers_select on public.containers
  for select to authenticated
  using (public.is_member());

drop policy if exists movements_select on public.movements;
create policy movements_select on public.movements
  for select to authenticated
  using (public.is_member());

-- Журналы читает только администратор. Запись идёт служебным ключом сервера, не из браузера.
drop policy if exists access_log_select on public.access_log;
create policy access_log_select on public.access_log
  for select to authenticated
  using (public.is_admin());

drop policy if exists search_log_select on public.search_log;
create policy search_log_select on public.search_log
  for select to authenticated
  using (public.is_admin());

drop policy if exists structure_edits_select on public.structure_edits;
create policy structure_edits_select on public.structure_edits
  for select to authenticated
  using (public.is_admin());

revoke insert, update, delete on public.profiles from anon, authenticated;
revoke insert, update, delete on public.settings from anon, authenticated;
revoke insert, update, delete on public.reagents from anon, authenticated;
revoke insert, update, delete on public.containers from anon, authenticated;
revoke insert, update, delete on public.movements from anon, authenticated;
revoke insert, update, delete on public.access_log from anon, authenticated;
revoke insert, update, delete on public.search_log from anon, authenticated;
revoke insert, update, delete on public.structure_edits from anon, authenticated;

-- Новые проекты Supabase не выдают service_role права на таблицы сами.
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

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

alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;
