-- MPT4 (Matriks Pembelajaran Tahun 4): Tahun 4 only, held after UASA.
-- Overall result per subject goes into v2_academic_marks (score = peratus, grade),
-- the per-section marks and Menguasai / Belum Menguasai go into v2_mpt4_sections.

alter table public.v2_assessments drop constraint if exists v2_assessments_kind_check;
alter table public.v2_assessments add constraint v2_assessments_kind_check check (kind in ('AR','UASA','PBD','MPT4'));

create table if not exists public.v2_mpt4_sections (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.v2_assessments(id) on delete cascade,
  enrolment_id uuid not null references public.v2_enrolments(id) on delete cascade,
  subject_id uuid not null references public.v2_subjects(id) on delete cascade,
  section_key text not null,
  section_label text not null,
  domain text not null,
  sort_order smallint not null default 0,
  max_mark smallint not null check (max_mark > 0),
  mark numeric(5,2) check (mark is null or (mark >= 0 and mark <= max_mark)),
  mastered boolean,
  source text not null default 'manual' check (source in ('manual','pdf')),
  updated_at timestamptz not null default now(),
  unique(assessment_id, enrolment_id, subject_id, section_key)
);
create index if not exists v2_mpt4_sections_enrolment_id_idx on public.v2_mpt4_sections(enrolment_id);
create index if not exists v2_mpt4_sections_subject_id_idx on public.v2_mpt4_sections(subject_id);

alter table public.v2_mpt4_sections enable row level security;
drop policy if exists teacher_all on public.v2_mpt4_sections;
create policy teacher_all on public.v2_mpt4_sections for all to authenticated using (true) with check (true);
