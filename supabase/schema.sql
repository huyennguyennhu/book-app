-- Run this SQL in your Supabase Dashboard -> SQL Editor
-- 1. Create Storage Bucket for PDF books (supports files up to 50MB on Free tier)
insert into storage.buckets (id, name, public)
values ('books', 'books', false)
on conflict (id) do nothing;

-- Allow public/anon read & upload for personal single-user setup,
-- or restrict to authenticated users if you enable Supabase Auth.
create policy "Allow all operations on books bucket"
on storage.objects for all
using (bucket_id = 'books')
with check (bucket_id = 'books');

-- 2. Books table
create table if not exists public.books (
  id uuid primary key,
  title text not null,
  file_name text not null,
  file_size bigint not null default 0,
  total_pages integer not null default 0,
  current_page integer not null default 1,
  notebook text not null default '',
  storage_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.books add column if not exists notebook text not null default '';

-- 3. Bookmarks table (with note on each bookmark tag)
create table if not exists public.bookmarks (
  id uuid primary key,
  book_id uuid not null references public.books(id) on delete cascade,
  page_number integer not null,
  title text not null default '',
  note text not null default '',
  color text not null default 'amber',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4. Highlights table (phrase highlight + explanation note + normalized rects)
create table if not exists public.highlights (
  id uuid primary key,
  book_id uuid not null references public.books(id) on delete cascade,
  page_number integer not null,
  text text not null,
  note text not null default '',
  color text not null default 'yellow',
  rects jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 5. Page Notes table (exact x%, y% pinned notes on any page)
create table if not exists public.page_notes (
  id uuid primary key,
  book_id uuid not null references public.books(id) on delete cascade,
  page_number integer not null,
  x double precision not null,
  y double precision not null,
  title text not null default '',
  content text not null default '',
  color text not null default 'amber',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_bookmarks_book_page on public.bookmarks(book_id, page_number);
create index if not exists idx_highlights_book_page on public.highlights(book_id, page_number);
create index if not exists idx_page_notes_book_page on public.page_notes(book_id, page_number);

-- Enable RLS (open policy for personal workspace; tighten with auth.uid() if multi-user)
alter table public.books enable row level security;
alter table public.bookmarks enable row level security;
alter table public.highlights enable row level security;
alter table public.page_notes enable row level security;

create policy "books_all" on public.books for all using (true) with check (true);
create policy "bookmarks_all" on public.bookmarks for all using (true) with check (true);
create policy "highlights_all" on public.highlights for all using (true) with check (true);
create policy "page_notes_all" on public.page_notes for all using (true) with check (true);

-- 6. Study Notes (iPad-style typed + drawing notes)
insert into storage.buckets (id, name, public)
values ('note-images', 'note-images', true)
on conflict (id) do nothing;

create policy "Allow all operations on note-images bucket"
on storage.objects for all
using (bucket_id = 'note-images')
with check (bucket_id = 'note-images');

create table if not exists public.study_notes (
  id uuid primary key,
  title text not null default 'Ghi chú mới',
  folder text not null default 'Chung',
  mode text not null default 'text',
  content text not null default '',
  images jsonb not null default '[]'::jsonb,
  canvas_data jsonb not null default '{"paperStyle":"dotted","paperColor":"warm","strokes":[],"images":[]}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.study_notes add column if not exists content text not null default '';
alter table public.study_notes add column if not exists images jsonb not null default '[]'::jsonb;
alter table public.study_notes add column if not exists canvas_data jsonb not null default '{"paperStyle":"dotted","paperColor":"warm","strokes":[],"images":[]}'::jsonb;

alter table public.study_notes enable row level security;
create policy "study_notes_all" on public.study_notes for all using (true) with check (true);

create table if not exists public.note_folders (
  id uuid primary key,
  name text not null unique,
  parent_id uuid references public.note_folders(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.note_folders add column if not exists parent_id uuid references public.note_folders(id) on delete set null;

alter table public.note_folders enable row level security;
create policy "note_folders_all" on public.note_folders for all using (true) with check (true);
