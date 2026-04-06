create extension if not exists pgcrypto;

create table if not exists public.allowed_users (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  created_at timestamptz not null default timezone('utc', now()),
  constraint allowed_users_email_lowercase check (email = lower(email))
);

create unique index if not exists allowed_users_email_key on public.allowed_users (email);

alter table public.allowed_users
  add column if not exists created_at timestamptz not null default timezone('utc', now());

create table if not exists public.memories (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(trim(title)) between 1 and 120),
  description text not null check (char_length(trim(description)) between 1 and 1200),
  date date not null,
  end_date date not null,
  location text,
  cover_photo_path text,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint memories_date_range_check check (end_date >= date)
);

create index if not exists memories_date_idx on public.memories (date desc);
create index if not exists memories_end_date_idx on public.memories (end_date desc);
create index if not exists memories_created_at_idx on public.memories (created_at desc);

alter table public.memories
  add column if not exists title text,
  add column if not exists description text,
  add column if not exists date date,
  add column if not exists end_date date,
  add column if not exists location text,
  add column if not exists cover_photo_path text,
  add column if not exists created_by uuid references auth.users (id) on delete set null default auth.uid(),
  add column if not exists created_at timestamptz not null default timezone('utc', now()),
  add column if not exists updated_at timestamptz not null default timezone('utc', now());

update public.memories
set end_date = date
where end_date is null;

alter table public.memories
  alter column end_date set not null;

alter table public.memories
  drop constraint if exists memories_date_range_check;

alter table public.memories
  add constraint memories_date_range_check
  check (end_date >= date);

create table if not exists public.memory_photos (
  id uuid primary key default gen_random_uuid(),
  memory_id uuid not null references public.memories (id) on delete cascade,
  storage_path text not null unique,
  file_name text not null,
  mime_type text not null default 'image/webp' check (mime_type in ('image/webp', 'video/webm')),
  width integer,
  height integer,
  bytes integer,
  position integer not null default 0 check (position >= 0),
  created_at timestamptz not null default timezone('utc', now())
);

alter table public.memory_photos
  add column if not exists memory_id uuid references public.memories (id) on delete cascade,
  add column if not exists storage_path text,
  add column if not exists file_name text,
  add column if not exists mime_type text default 'image/webp',
  add column if not exists width integer,
  add column if not exists height integer,
  add column if not exists bytes integer,
  add column if not exists position integer not null default 0,
  add column if not exists created_at timestamptz not null default timezone('utc', now());

alter table public.memory_photos
  drop constraint if exists memory_photos_mime_type_check;

alter table public.memory_photos
  add constraint memory_photos_mime_type_check
  check (mime_type in ('image/webp', 'video/webm'));

create unique index if not exists memory_photos_storage_path_key
  on public.memory_photos (storage_path);

create index if not exists memory_photos_memory_id_idx
  on public.memory_photos (memory_id, position);

create or replace function public.set_current_timestamp()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

drop trigger if exists set_memories_updated_at on public.memories;

create trigger set_memories_updated_at
before update on public.memories
for each row
execute function public.set_current_timestamp();

create or replace function public.is_allowed_user(
  user_email text default lower((select auth.jwt() ->> 'email'))
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.allowed_users allowed
    where allowed.email = lower(coalesce(user_email, ''))
  );
$$;

grant execute on function public.is_allowed_user(text) to anon, authenticated;

alter table public.allowed_users enable row level security;
alter table public.memories enable row level security;
alter table public.memory_photos enable row level security;

drop policy if exists "Allowed user can see own allowlist row" on public.allowed_users;
create policy "Allowed user can see own allowlist row"
on public.allowed_users
for select
to authenticated
using (email = lower(coalesce((select auth.jwt() ->> 'email'), '')));

drop policy if exists "Allowed users can read memories" on public.memories;
create policy "Allowed users can read memories"
on public.memories
for select
to authenticated
using ((select public.is_allowed_user()));

drop policy if exists "Allowed users can insert memories" on public.memories;
create policy "Allowed users can insert memories"
on public.memories
for insert
to authenticated
with check ((select public.is_allowed_user()));

drop policy if exists "Allowed users can update memories" on public.memories;
create policy "Allowed users can update memories"
on public.memories
for update
to authenticated
using ((select public.is_allowed_user()))
with check ((select public.is_allowed_user()));

drop policy if exists "Allowed users can delete memories" on public.memories;
create policy "Allowed users can delete memories"
on public.memories
for delete
to authenticated
using ((select public.is_allowed_user()));

drop policy if exists "Allowed users can read memory photos rows" on public.memory_photos;
create policy "Allowed users can read memory photos rows"
on public.memory_photos
for select
to authenticated
using ((select public.is_allowed_user()));

drop policy if exists "Allowed users can insert memory photos rows" on public.memory_photos;
create policy "Allowed users can insert memory photos rows"
on public.memory_photos
for insert
to authenticated
with check ((select public.is_allowed_user()));

drop policy if exists "Allowed users can update memory photos rows" on public.memory_photos;
create policy "Allowed users can update memory photos rows"
on public.memory_photos
for update
to authenticated
using ((select public.is_allowed_user()))
with check ((select public.is_allowed_user()));

drop policy if exists "Allowed users can delete memory photos rows" on public.memory_photos;
create policy "Allowed users can delete memory photos rows"
on public.memory_photos
for delete
to authenticated
using ((select public.is_allowed_user()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'memory-photos',
  'memory-photos',
  false,
  52428800,
  array['image/webp', 'video/webm']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Allowed users can read memory photo objects" on storage.objects;
create policy "Allowed users can read memory photo objects"
on storage.objects
for select
to authenticated
using (
  bucket_id = 'memory-photos'
  and (select public.is_allowed_user())
);

drop policy if exists "Allowed users can upload memory photo objects" on storage.objects;
create policy "Allowed users can upload memory photo objects"
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'memory-photos'
  and (select public.is_allowed_user())
);

drop policy if exists "Allowed users can update memory photo objects" on storage.objects;
create policy "Allowed users can update memory photo objects"
on storage.objects
for update
to authenticated
using (
  bucket_id = 'memory-photos'
  and (select public.is_allowed_user())
)
with check (
  bucket_id = 'memory-photos'
  and (select public.is_allowed_user())
);

drop policy if exists "Allowed users can delete memory photo objects" on storage.objects;
create policy "Allowed users can delete memory photo objects"
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'memory-photos'
  and (select public.is_allowed_user())
);

notify pgrst, 'reload schema';
