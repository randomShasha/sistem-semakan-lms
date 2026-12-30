-- ============================================================================
-- Sistem Semakan LMS (Layak Mendapat Sijil)
-- Complete PostgreSQL Schema for Supabase with Row Level Security (RLS)
-- Run this script in your Supabase Dashboard: SQL Editor -> New Query
-- ============================================================================

-- Enable UUID generation
create extension if not exists "pgcrypto";

-- Shared trigger helper to keep updated_at current on row modifications
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- 1. classes
-- ----------------------------------------------------------------------------
create table if not exists public.classes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  form_level text not null check (form_level in ('Tingkatan 4', 'Tingkatan 5')),
  class_name text not null check (char_length(trim(class_name)) between 1 and 60),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint classes_unique_per_user unique (user_id, form_level, class_name)
);

create index if not exists idx_classes_user_id on public.classes(user_id);

drop trigger if exists trg_classes_updated_at on public.classes;
create trigger trg_classes_updated_at
  before update on public.classes
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 2. uploaded_files (Metadata for raw attachments stored in bucket 'app-files')
-- ----------------------------------------------------------------------------
create table if not exists public.uploaded_files (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  original_name text not null check (char_length(trim(original_name)) between 1 and 180),
  storage_path text not null,
  mime_type text not null default 'application/octet-stream',
  size_bytes bigint not null default 0 check (size_bytes >= 0),
  exam_session text not null default 'PPT 2026',
  form_level text not null check (form_level in ('Tingkatan 4', 'Tingkatan 5', 'Mixed')),
  extracted_count integer not null default 0 check (extracted_count >= 0),
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_uploaded_files_user_id on public.uploaded_files(user_id);

-- ----------------------------------------------------------------------------
-- 3. students
-- ----------------------------------------------------------------------------
create table if not exists public.students (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  class_id uuid references public.classes(id) on delete set null,
  student_name text not null check (char_length(trim(student_name)) between 1 and 120),
  ic_number text not null default '' check (char_length(ic_number) <= 32),
  form_level text not null check (form_level in ('Tingkatan 4', 'Tingkatan 5')),
  class_name text not null check (char_length(trim(class_name)) between 1 and 60),
  notes text not null default '' check (char_length(notes) <= 240),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_students_user_id on public.students(user_id);
create index if not exists idx_students_class_id on public.students(class_id);

drop trigger if exists trg_students_updated_at on public.students;
create trigger trg_students_updated_at
  before update on public.students
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. examination_records
-- Stores BM & Sejarah marks/grades, TH flags, subject statuses, & layak_status
-- ----------------------------------------------------------------------------
create table if not exists public.examination_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  class_id uuid references public.classes(id) on delete set null,
  source_file_id uuid references public.uploaded_files(id) on delete set null,
  exam_session text not null default 'PPT 2026' check (char_length(trim(exam_session)) between 1 and 80),

  -- Bahasa Melayu (BM)
  bm_raw text not null default 'TH',
  bm_numeric numeric(5,2) check (bm_numeric is null or (bm_numeric >= 0 and bm_numeric <= 100)),
  bm_grade text not null default 'TH',
  bm_status text not null check (bm_status in ('Lulus', 'Gagal', 'TH', 'Invalid')),

  -- Sejarah
  sejarah_raw text not null default 'TH',
  sejarah_numeric numeric(5,2) check (sejarah_numeric is null or (sejarah_numeric >= 0 and sejarah_numeric <= 100)),
  sejarah_grade text not null default 'TH',
  sejarah_status text not null check (sejarah_status in ('Lulus', 'Gagal', 'TH', 'Invalid')),

  -- TH & Overall LMS Cross-Check
  has_th boolean not null default false,
  th_subjects text[] not null default '{}',
  layak_category text not null check (layak_category in ('LAYAK', 'TIDAK_LAYAK_1', 'TIDAK_LAYAK_2')),
  layak_status text not null check (
    layak_status in (
      'LAYAK (LMS)',
      'TIDAK LAYAK - Gagal/TH Satu Subjek',
      'TIDAK LAYAK - Gagal/TH Kedua-dua'
    )
  ),

  notes text not null default '' check (char_length(notes) <= 240),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_exam_records_user_id on public.examination_records(user_id);
create index if not exists idx_exam_records_student_id on public.examination_records(student_id);
create index if not exists idx_exam_records_class_id on public.examination_records(class_id);
create index if not exists idx_exam_records_layak_category on public.examination_records(layak_category);
create index if not exists idx_exam_records_session on public.examination_records(exam_session);

drop trigger if exists trg_exam_records_updated_at on public.examination_records;
create trigger trg_exam_records_updated_at
  before update on public.examination_records
  for each row execute function public.set_updated_at();

-- ============================================================================
-- Grant SQL Table Privileges to Authenticated Users (Required Alongside RLS)
-- ============================================================================
grant usage on schema public to authenticated;
grant select, insert, update, delete on table public.classes to authenticated;
grant select, insert, update, delete on table public.uploaded_files to authenticated;
grant select, insert, update, delete on table public.students to authenticated;
grant select, insert, update, delete on table public.examination_records to authenticated;

-- ============================================================================
-- Enable Row Level Security (RLS) on All Tables
-- ============================================================================
alter table public.classes enable row level security;
alter table public.uploaded_files enable row level security;
alter table public.students enable row level security;
alter table public.examination_records enable row level security;

-- Drop old policies safely if re-running
drop policy if exists "Teachers can view own classes" on public.classes;
drop policy if exists "Teachers can insert own classes" on public.classes;
drop policy if exists "Teachers can update own classes" on public.classes;
drop policy if exists "Teachers can delete own classes" on public.classes;

drop policy if exists "Teachers can view own uploaded_files" on public.uploaded_files;
drop policy if exists "Teachers can insert own uploaded_files" on public.uploaded_files;
drop policy if exists "Teachers can update own uploaded_files" on public.uploaded_files;
drop policy if exists "Teachers can delete own uploaded_files" on public.uploaded_files;

drop policy if exists "Teachers can view own students" on public.students;
drop policy if exists "Teachers can insert own students" on public.students;
drop policy if exists "Teachers can update own students" on public.students;
drop policy if exists "Teachers can delete own students" on public.students;

drop policy if exists "Teachers can view own examination_records" on public.examination_records;
drop policy if exists "Teachers can insert own examination_records" on public.examination_records;
drop policy if exists "Teachers can update own examination_records" on public.examination_records;
drop policy if exists "Teachers can delete own examination_records" on public.examination_records;

-- 1. classes RLS policies
create policy "Teachers can view own classes"
  on public.classes for select
  to authenticated
  using (auth.uid() = user_id);

create policy "Teachers can insert own classes"
  on public.classes for insert
  to authenticated
  with check (auth.uid() = user_id);

create policy "Teachers can update own classes"
  on public.classes for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Teachers can delete own classes"
  on public.classes for delete
  to authenticated
  using (auth.uid() = user_id);

-- 2. uploaded_files RLS policies
create policy "Teachers can view own uploaded_files"
  on public.uploaded_files for select
  to authenticated
  using (auth.uid() = user_id);

create policy "Teachers can insert own uploaded_files"
  on public.uploaded_files for insert
  to authenticated
  with check (auth.uid() = user_id);

create policy "Teachers can update own uploaded_files"
  on public.uploaded_files for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Teachers can delete own uploaded_files"
  on public.uploaded_files for delete
  to authenticated
  using (auth.uid() = user_id);

-- 3. students RLS policies
create policy "Teachers can view own students"
  on public.students for select
  to authenticated
  using (auth.uid() = user_id);

create policy "Teachers can insert own students"
  on public.students for insert
  to authenticated
  with check (auth.uid() = user_id);

create policy "Teachers can update own students"
  on public.students for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Teachers can delete own students"
  on public.students for delete
  to authenticated
  using (auth.uid() = user_id);

-- 4. examination_records RLS policies
create policy "Teachers can view own examination_records"
  on public.examination_records for select
  to authenticated
  using (auth.uid() = user_id);

create policy "Teachers can insert own examination_records"
  on public.examination_records for insert
  to authenticated
  with check (auth.uid() = user_id);

create policy "Teachers can update own examination_records"
  on public.examination_records for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Teachers can delete own examination_records"
  on public.examination_records for delete
  to authenticated
  using (auth.uid() = user_id);

-- ============================================================================
-- Private Storage Bucket 'app-files' & Per-User Folder RLS Policies
-- Files are stored at path: {auth.uid()}/{filename}
-- ============================================================================
insert into storage.buckets (id, name, public)
values ('app-files', 'app-files', false)
on conflict (id) do nothing;

drop policy if exists "Teachers can read own app-files" on storage.objects;
drop policy if exists "Teachers can upload own app-files" on storage.objects;
drop policy if exists "Teachers can update own app-files" on storage.objects;
drop policy if exists "Teachers can delete own app-files" on storage.objects;

create policy "Teachers can read own app-files"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'app-files'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "Teachers can upload own app-files"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'app-files'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "Teachers can update own app-files"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'app-files'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'app-files'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "Teachers can delete own app-files"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'app-files'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
