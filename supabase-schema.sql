-- Daymark multi-user schema. Run this in Supabase SQL Editor.
-- Supabase Auth owns credentials; passwords are never stored in the Daymark tables.

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  updated_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''))
  on conflict (id) do update set full_name = excluded.full_name, updated_at = now();
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
drop trigger if exists on_auth_user_metadata_updated on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_user();
create trigger on_auth_user_metadata_updated
after update of raw_user_meta_data on auth.users
for each row execute procedure public.handle_new_user();

create table if not exists public.tasks (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  description text not null default '',
  date date not null,
  "time" text not null,
  priority text not null default 'medium' check (priority in ('low','medium','high')),
  category text not null default 'Personal',
  done boolean not null default false,
  remind boolean not null default false,
  notified boolean not null default false,
  tags text[] not null default '{}',
  recurrence text not null default 'none' check (recurrence in ('none','daily','weekly','monthly')),
  parent_id text
);

-- Safe to re-run when upgrading an earlier Daymark schema.
alter table public.tasks add column if not exists tags text[] not null default '{}';
alter table public.tasks add column if not exists recurrence text not null default 'none';
alter table public.tasks add column if not exists parent_id text;

alter table public.profiles enable row level security;
alter table public.tasks enable row level security;

drop policy if exists "Users can read their own profile" on public.profiles;
drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can read their own profile" on public.profiles
  for select using (auth.uid() = id);
create policy "Users can update their own profile" on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);

drop policy if exists "Users can manage their own tasks" on public.tasks;
create policy "Users can manage their own tasks" on public.tasks
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Backfill profiles for accounts that existed before this schema was installed.
insert into public.profiles (id, full_name)
select id, coalesce(raw_user_meta_data ->> 'full_name', '') from auth.users
on conflict (id) do nothing;
