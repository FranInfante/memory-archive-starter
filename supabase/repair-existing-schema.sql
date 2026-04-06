alter table public.allowed_users
  add column if not exists created_at timestamptz not null default timezone('utc', now());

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

create index if not exists memories_end_date_idx
  on public.memories (end_date desc);

alter table public.memory_photos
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

notify pgrst, 'reload schema';
