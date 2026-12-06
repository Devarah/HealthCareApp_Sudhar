-- Healthcare portal schema for Supabase Postgres.
-- Run after 202612050001_connection_check.sql, or paste this entire file into
-- Supabase SQL Editor. This is a one-time migration; do not rerun after success.

create extension if not exists pgcrypto;
create extension if not exists btree_gist;
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

do $$ begin
  create type public.app_role as enum ('patient', 'doctor', 'admin');
exception when duplicate_object then null;
end $$;
do $$ begin
  create type public.visit_mode as enum ('virtual', 'in_person');
exception when duplicate_object then null;
end $$;
do $$ begin
  create type public.appointment_status as enum ('requested', 'confirmed', 'completed', 'cancelled', 'no_show');
exception when duplicate_object then null;
end $$;
do $$ begin
  create type public.clinical_record_kind as enum ('note', 'diagnosis', 'lab_report', 'imaging', 'summary');
exception when duplicate_object then null;
end $$;
do $$ begin
  create type public.prescription_status as enum ('active', 'completed', 'cancelled');
exception when duplicate_object then null;
end $$;
do $$ begin
  create type public.access_request_status as enum ('pending', 'approved', 'rejected');
exception when duplicate_object then null;
end $$;
do $$ begin
  create type public.invoice_status as enum ('draft', 'pending', 'paid', 'cancelled', 'refunded');
exception when duplicate_object then null;
end $$;
do $$ begin
  create type public.task_status as enum ('pending', 'completed', 'cancelled');
exception when duplicate_object then null;
end $$;

-- Auth owns credentials. This table contains only the app-facing profile.
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  phone text unique,
  role public.app_role not null default 'patient',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.profiles add column if not exists full_name text not null default '';
alter table public.profiles add column if not exists phone text;
alter table public.profiles add column if not exists role public.app_role not null default 'patient';
alter table public.profiles add column if not exists is_active boolean not null default true;
alter table public.profiles add column if not exists updated_at timestamptz not null default now();

create table if not exists public.patients (
  id uuid primary key references public.profiles(id) on delete cascade,
  date_of_birth date,
  blood_type text check (blood_type is null or blood_type in ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.clinicians (
  id uuid primary key references public.profiles(id) on delete cascade,
  specialty text not null default 'General Medicine',
  department text,
  license_number text unique,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.patient_care_team (
  patient_id uuid not null references public.patients(id) on delete cascade,
  clinician_id uuid not null references public.clinicians(id) on delete cascade,
  assigned_by uuid references public.profiles(id) on delete set null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (patient_id, clinician_id)
);

create table if not exists public.clinician_availability (
  id uuid primary key default gen_random_uuid(),
  clinician_id uuid not null references public.clinicians(id) on delete cascade,
  day_of_week smallint not null check (day_of_week between 1 and 7),
  starts_at time not null,
  ends_at time not null,
  time_zone text not null default 'UTC',
  valid_from date not null default current_date,
  valid_to date,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  check (starts_at < ends_at),
  check (valid_to is null or valid_to >= valid_from),
  unique (clinician_id, day_of_week, starts_at, ends_at, valid_from)
);

create table if not exists public.appointments (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id),
  clinician_id uuid not null references public.clinicians(id),
  start_at timestamptz not null,
  end_at timestamptz not null,
  visit_mode public.visit_mode not null,
  status public.appointment_status not null default 'requested',
  check_in_status text not null default 'not_started' check (check_in_status in ('not_started', 'in_progress', 'complete')),
  checked_in_at timestamptz,
  cancelled_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_at > start_at),
  constraint appointments_no_clinician_overlap
    exclude using gist (
      clinician_id with =,
      tstzrange(start_at, end_at, '[)') with &&
    ) where (status in ('requested', 'confirmed'))
);
create index if not exists appointments_patient_start_idx on public.appointments (patient_id, start_at desc);
create index if not exists appointments_clinician_start_idx on public.appointments (clinician_id, start_at desc);

create table if not exists public.appointment_details (
  appointment_id uuid primary key references public.appointments(id) on delete cascade,
  patient_id uuid not null references public.patients(id),
  reason text,
  created_at timestamptz not null default now()
);

create table if not exists public.care_tasks (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id) on delete cascade,
  appointment_id uuid references public.appointments(id) on delete set null,
  title text not null,
  details text,
  status public.task_status not null default 'pending',
  due_at timestamptz,
  completed_at timestamptz,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.clinical_records (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id),
  clinician_id uuid not null references public.clinicians(id),
  appointment_id uuid references public.appointments(id) on delete set null,
  kind public.clinical_record_kind not null,
  title text not null,
  body text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists clinical_records_patient_created_idx on public.clinical_records (patient_id, created_at desc);

create table if not exists public.prescriptions (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id),
  clinician_id uuid not null references public.clinicians(id),
  clinical_record_id uuid references public.clinical_records(id) on delete set null,
  status public.prescription_status not null default 'active',
  issued_at timestamptz not null default now(),
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  check (expires_at is null or expires_at > issued_at)
);

create table if not exists public.prescription_items (
  id uuid primary key default gen_random_uuid(),
  prescription_id uuid not null references public.prescriptions(id) on delete cascade,
  medication_name text not null,
  strength text,
  route text,
  frequency text not null,
  duration_days integer check (duration_days is null or duration_days > 0),
  quantity text,
  instructions text,
  created_at timestamptz not null default now()
);

create table if not exists public.vitals (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id),
  recorded_by uuid not null references public.profiles(id),
  metric text not null check (metric in ('heart_rate', 'systolic_bp', 'diastolic_bp', 'weight', 'temperature', 'oxygen_saturation', 'height')),
  value numeric(10, 2) not null check (value > 0),
  unit text not null,
  measured_at timestamptz not null default now(),
  notes text,
  created_at timestamptz not null default now()
);
create index if not exists vitals_patient_measured_idx on public.vitals (patient_id, measured_at desc);

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id),
  clinician_id uuid not null references public.clinicians(id),
  subject text not null default 'Care team message',
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (patient_id, clinician_id)
);

create table if not exists public.conversation_members (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references public.profiles(id),
  body text not null check (length(trim(body)) between 1 and 10000),
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists messages_conversation_created_idx on public.messages (conversation_id, created_at);

create table if not exists public.earlier_slot_requests (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id) on delete cascade,
  clinician_id uuid references public.clinicians(id) on delete set null,
  visit_mode public.visit_mode not null,
  earliest_at timestamptz,
  latest_at timestamptz,
  is_active boolean not null default true,
  notified_at timestamptz,
  created_at timestamptz not null default now(),
  check (latest_at is null or earliest_at is null or latest_at >= earliest_at)
);

create table if not exists public.clinical_inbox_items (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id) on delete cascade,
  clinician_id uuid not null references public.clinicians(id) on delete cascade,
  source_kind text not null check (source_kind in ('record', 'message', 'prescription', 'appointment')),
  source_id uuid,
  title text not null,
  status public.task_status not null default 'pending',
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id),
  uploaded_by uuid not null references public.profiles(id),
  clinical_record_id uuid references public.clinical_records(id) on delete set null,
  document_kind public.clinical_record_kind not null,
  bucket_id text not null default 'clinical-documents',
  object_path text not null unique,
  file_name text not null,
  mime_type text,
  byte_size bigint check (byte_size is null or byte_size >= 0),
  created_at timestamptz not null default now()
);

create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id),
  appointment_id uuid references public.appointments(id) on delete set null,
  amount_minor bigint not null check (amount_minor >= 0),
  currency char(3) not null default 'INR',
  status public.invoice_status not null default 'pending',
  description text not null,
  due_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.payment_transactions (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices(id),
  provider text not null,
  provider_reference text,
  amount_minor bigint not null check (amount_minor >= 0),
  currency char(3) not null default 'INR',
  status text not null check (status in ('created', 'pending', 'succeeded', 'failed', 'refunded')),
  created_at timestamptz not null default now()
);

create table if not exists public.access_requests (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  requested_role public.app_role not null check (requested_role in ('patient', 'doctor')),
  specialty text,
  reason text,
  status public.access_request_status not null default 'pending',
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null,
  title text not null,
  body text,
  resource_table text,
  resource_id uuid,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_created_idx on public.notifications (user_id, created_at desc);

create table if not exists public.hospital_settings (
  key text primary key,
  value jsonb not null,
  updated_by uuid references public.profiles(id),
  updated_at timestamptz not null default now()
);

create table if not exists public.audit_events (
  id bigint generated always as identity primary key,
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null,
  table_name text not null,
  record_id uuid,
  patient_id uuid references public.patients(id) on delete set null,
  occurred_at timestamptz not null default now(),
  metadata jsonb not null default '{}'::jsonb
);
create index if not exists audit_events_patient_time_idx on public.audit_events (patient_id, occurred_at desc);

-- Private helpers are SECURITY DEFINER with a fixed search_path to avoid RLS recursion.
create or replace function private.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'admin' and p.is_active
  );
$$;

create or replace function private.is_patient(p_user_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p join public.patients pt on pt.id = p.id
    where p.id = p_user_id and p.role = 'patient' and p.is_active
  );
$$;

create or replace function private.is_clinician(p_user_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p join public.clinicians c on c.id = p.id
    where p.id = p_user_id and p.role = 'doctor' and p.is_active and c.is_active
  );
$$;

create or replace function private.is_assigned_clinician_for(p_patient_id uuid, p_clinician_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_clinician(p_clinician_id) and exists (
    select 1 from public.patient_care_team t
    where t.patient_id = p_patient_id and t.clinician_id = p_clinician_id and t.is_active
  );
$$;

create or replace function private.is_assigned_clinician(p_patient_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_assigned_clinician_for(p_patient_id, (select auth.uid()));
$$;

-- Admin intentionally is not included: administrators must not see clinical data.
create or replace function private.can_read_patient(p_patient_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_patient((select auth.uid())) and p_patient_id = (select auth.uid())
      or private.is_assigned_clinician(p_patient_id);
$$;

create or replace function private.is_conversation_member(p_conversation_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.conversation_members m
    where m.conversation_id = p_conversation_id and m.user_id = (select auth.uid())
  );
$$;

create or replace function private.can_access_storage_patient(p_folder text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
begin
  if p_folder is null or p_folder !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;
  return private.can_read_patient(p_folder::uuid);
end;
$$;

create or replace function private.slot_is_available(p_clinician_id uuid, p_start_at timestamptz, p_end_at timestamptz)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.clinician_availability a
    where a.clinician_id = p_clinician_id and a.is_active
      and extract(isodow from (p_start_at at time zone a.time_zone))::integer = a.day_of_week
      and (p_start_at at time zone a.time_zone)::date >= a.valid_from
      and (a.valid_to is null or (p_start_at at time zone a.time_zone)::date <= a.valid_to)
      and (p_start_at at time zone a.time_zone)::time >= a.starts_at
      and (p_end_at at time zone a.time_zone)::time <= a.ends_at
  );
$$;

create or replace function private.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create or replace function private.audit_row_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_row jsonb;
  v_record_id uuid;
  v_patient_id uuid;
begin
  if tg_op = 'DELETE' then
    v_row := to_jsonb(old);
  else
    v_row := to_jsonb(new);
  end if;
  v_record_id := coalesce(nullif(v_row ->> 'id', '')::uuid, nullif(v_row ->> 'profile_id', '')::uuid);
  v_patient_id := nullif(v_row ->> 'patient_id', '')::uuid;
  if tg_table_name = 'patients' then
    v_patient_id := v_record_id;
  end if;
  insert into public.audit_events (actor_id, action, table_name, record_id, patient_id)
  values ((select auth.uid()), lower(tg_op), tg_table_name, v_record_id, v_patient_id);
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

revoke all on all functions in schema private from public, anon, authenticated;

-- New Auth users get an app profile and a patient shell; role is never accepted from signup metadata.
create or replace function public.handle_new_auth_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''))
  on conflict (id) do nothing;
  insert into public.patients (id)
  select p.id from public.profiles p where p.id = new.id and p.role = 'patient'
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke all on function public.handle_new_auth_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_auth_user();

insert into public.patients (id)
select p.id from public.profiles p where p.role = 'patient'
on conflict (id) do nothing;
insert into public.clinicians (id)
select p.id from public.profiles p where p.role = 'doctor'
on conflict (id) do nothing;

insert into public.profiles (id, full_name)
select u.id, coalesce(u.raw_user_meta_data ->> 'full_name', '')
from auth.users u
on conflict (id) do nothing;
insert into public.patients (id)
select p.id from public.profiles p where p.role = 'patient'
on conflict (id) do nothing;

-- Refresh/update triggers.
do $$ declare t text; begin
  foreach t in array array['profiles','patients','clinicians','appointments','care_tasks','clinical_records','conversations','invoices'] loop
    execute format('drop trigger if exists touch_updated_at on public.%I', t);
    execute format('create trigger touch_updated_at before update on public.%I for each row execute function private.touch_updated_at()', t);
  end loop;
end $$;

-- Row Level Security.
alter table public.profiles enable row level security;
alter table public.patients enable row level security;
alter table public.clinicians enable row level security;
alter table public.patient_care_team enable row level security;
alter table public.clinician_availability enable row level security;
alter table public.appointments enable row level security;
alter table public.appointment_details enable row level security;
alter table public.care_tasks enable row level security;
alter table public.clinical_records enable row level security;
alter table public.prescriptions enable row level security;
alter table public.prescription_items enable row level security;
alter table public.vitals enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;
alter table public.earlier_slot_requests enable row level security;
alter table public.clinical_inbox_items enable row level security;
alter table public.documents enable row level security;
alter table public.invoices enable row level security;
alter table public.payment_transactions enable row level security;
alter table public.access_requests enable row level security;
alter table public.notifications enable row level security;
alter table public.hospital_settings enable row level security;
alter table public.audit_events enable row level security;

-- Supabase projects may grant broad default table privileges. Start closed,
-- then grant only the operations paired with policies below.
revoke all on all tables in schema public from anon, authenticated;

-- Remove the first-pass profile policies before installing the stricter ones.
drop policy if exists profiles_read_self on public.profiles;
drop policy if exists profiles_update_self on public.profiles;
drop policy if exists profiles_select_self_or_admin on public.profiles;
create policy profiles_select_self_or_admin on public.profiles for select to authenticated
using (id = (select auth.uid()) or private.is_admin());
create policy profiles_update_self on public.profiles for update to authenticated
using (id = (select auth.uid())) with check (id = (select auth.uid()));
grant select on public.profiles to authenticated;
grant update (full_name, phone) on public.profiles to authenticated;

create policy patients_select_authorized on public.patients for select to authenticated
using (private.can_read_patient(id));
grant select on public.patients to authenticated;

create policy clinicians_select_authenticated on public.clinicians for select to authenticated
using (is_active or id = (select auth.uid()) or private.is_admin());
create policy clinicians_update_self on public.clinicians for update to authenticated
using (id = (select auth.uid()) and private.is_clinician(id))
with check (id = (select auth.uid()) and private.is_clinician(id));
grant select on public.clinicians to authenticated;
grant update (specialty, department) on public.clinicians to authenticated;

create policy care_team_select_authorized on public.patient_care_team for select to authenticated
using (private.is_admin() or private.can_read_patient(patient_id));
create policy care_team_admin_manage on public.patient_care_team for all to authenticated
using (private.is_admin()) with check (private.is_admin());
grant select, insert, update, delete on public.patient_care_team to authenticated;

create policy availability_read on public.clinician_availability for select to authenticated
using (is_active or clinician_id = (select auth.uid()) or private.is_admin());
create policy availability_manage_self on public.clinician_availability for all to authenticated
using ((clinician_id = (select auth.uid()) and private.is_clinician(clinician_id)) or private.is_admin())
with check ((clinician_id = (select auth.uid()) and private.is_clinician(clinician_id)) or private.is_admin());
grant select, insert, update, delete on public.clinician_availability to authenticated;

create policy appointments_select_participants_or_admin on public.appointments for select to authenticated
using (private.is_admin() or private.is_patient(patient_id) and patient_id = (select auth.uid())
  or clinician_id = (select auth.uid()) and private.is_assigned_clinician(patient_id));
grant select on public.appointments to authenticated;
revoke insert, update, delete on public.appointments from anon, authenticated;

create policy appointment_details_select_patient_or_care_team on public.appointment_details for select to authenticated
using (private.can_read_patient(patient_id));
grant select on public.appointment_details to authenticated;

create policy care_tasks_select_patient_or_care_team on public.care_tasks for select to authenticated
using (private.can_read_patient(patient_id));
create policy care_tasks_update_patient_or_care_team on public.care_tasks for update to authenticated
using (private.can_read_patient(patient_id)) with check (private.can_read_patient(patient_id));
grant select, update (status, completed_at) on public.care_tasks to authenticated;

create policy clinical_records_select_patient_or_care_team on public.clinical_records for select to authenticated
using (private.can_read_patient(patient_id));
create policy clinical_records_insert_assigned_clinician on public.clinical_records for insert to authenticated
with check (clinician_id = (select auth.uid()) and private.is_assigned_clinician(patient_id));
grant select, insert on public.clinical_records to authenticated;

create policy prescriptions_select_patient_or_care_team on public.prescriptions for select to authenticated
using (private.can_read_patient(patient_id));
create policy prescriptions_insert_assigned_clinician on public.prescriptions for insert to authenticated
with check (clinician_id = (select auth.uid()) and private.is_assigned_clinician(patient_id));
grant select on public.prescriptions to authenticated;

create policy prescription_items_select_authorized on public.prescription_items for select to authenticated
using (exists (
  select 1 from public.prescriptions p
  where p.id = prescription_id and private.can_read_patient(p.patient_id)
));
create policy prescription_items_insert_assigned_clinician on public.prescription_items for insert to authenticated
with check (exists (
  select 1 from public.prescriptions p
  where p.id = prescription_id and p.clinician_id = (select auth.uid())
    and private.is_assigned_clinician(p.patient_id)
));
grant select on public.prescription_items to authenticated;

create policy vitals_select_patient_or_care_team on public.vitals for select to authenticated
using (private.can_read_patient(patient_id));
create policy vitals_insert_patient_or_care_team on public.vitals for insert to authenticated
with check (recorded_by = (select auth.uid()) and private.can_read_patient(patient_id));
grant select, insert on public.vitals to authenticated;

create policy conversations_select_members on public.conversations for select to authenticated
using (private.is_conversation_member(id));
grant select on public.conversations to authenticated;
create policy conversation_members_select_members on public.conversation_members for select to authenticated
using (private.is_conversation_member(conversation_id));
grant select on public.conversation_members to authenticated;
create policy messages_select_members on public.messages for select to authenticated
using (private.is_conversation_member(conversation_id));
create policy messages_insert_member on public.messages for insert to authenticated
with check (sender_id = (select auth.uid()) and private.is_conversation_member(conversation_id));
grant select, insert on public.messages to authenticated;

create policy earlier_slots_select_owner_or_clinician on public.earlier_slot_requests for select to authenticated
using (private.is_patient(patient_id) and patient_id = (select auth.uid()) or private.is_assigned_clinician(patient_id));
create policy earlier_slots_insert_owner on public.earlier_slot_requests for insert to authenticated
with check (private.is_patient(patient_id) and patient_id = (select auth.uid()));
create policy earlier_slots_update_owner on public.earlier_slot_requests for update to authenticated
using (private.is_patient(patient_id) and patient_id = (select auth.uid()))
with check (private.is_patient(patient_id) and patient_id = (select auth.uid()));
grant select, insert, update (is_active, earliest_at, latest_at) on public.earlier_slot_requests to authenticated;

create policy inbox_select_assigned_clinician on public.clinical_inbox_items for select to authenticated
using (clinician_id = (select auth.uid()) and private.is_assigned_clinician(patient_id));
create policy inbox_update_assigned_clinician on public.clinical_inbox_items for update to authenticated
using (clinician_id = (select auth.uid()) and private.is_assigned_clinician(patient_id))
with check (clinician_id = (select auth.uid()) and private.is_assigned_clinician(patient_id));
grant select, update (status, resolved_at) on public.clinical_inbox_items to authenticated;

create policy documents_select_patient_or_care_team on public.documents for select to authenticated
using (private.can_read_patient(patient_id));
create policy documents_insert_patient_or_care_team on public.documents for insert to authenticated
with check (uploaded_by = (select auth.uid()) and private.can_read_patient(patient_id));
grant select, insert on public.documents to authenticated;

create policy invoices_select_patient_or_admin on public.invoices for select to authenticated
using (private.is_admin() or private.is_patient(patient_id) and patient_id = (select auth.uid()));
create policy invoices_admin_manage on public.invoices for all to authenticated
using (private.is_admin()) with check (private.is_admin());
grant select, insert, update on public.invoices to authenticated;
create policy payments_select_patient_or_admin on public.payment_transactions for select to authenticated
using (private.is_admin() or exists (
  select 1 from public.invoices i
  where i.id = invoice_id and private.is_patient(i.patient_id) and i.patient_id = (select auth.uid())
));
grant select on public.payment_transactions to authenticated;

create policy access_requests_select_owner_or_admin on public.access_requests for select to authenticated
using (profile_id = (select auth.uid()) or private.is_admin());
create policy access_requests_insert_self on public.access_requests for insert to authenticated
with check (profile_id = (select auth.uid()) and status = 'pending' and requested_role in ('patient', 'doctor'));
create policy access_requests_admin_update on public.access_requests for update to authenticated
using (private.is_admin()) with check (private.is_admin());
grant select, insert on public.access_requests to authenticated;
grant update (status, reviewed_by, reviewed_at) on public.access_requests to authenticated;

create policy notifications_select_owner on public.notifications for select to authenticated
using (user_id = (select auth.uid()));
create policy notifications_update_read_at on public.notifications for update to authenticated
using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, update (read_at) on public.notifications to authenticated;

create policy settings_read_authenticated on public.hospital_settings for select to authenticated using (true);
create policy settings_admin_manage on public.hospital_settings for all to authenticated
using (private.is_admin()) with check (private.is_admin());
grant select, insert, update, delete on public.hospital_settings to authenticated;

create policy audit_read_admin_or_actor on public.audit_events for select to authenticated
using (private.is_admin() or actor_id = (select auth.uid()));
grant select on public.audit_events to authenticated;
revoke insert, update, delete on public.audit_events from anon, authenticated;

-- Private RPCs enforce ownership in the database; no table-level appointment writes are granted.
create or replace function public.book_appointment(
  p_clinician_id uuid,
  p_start_at timestamptz,
  p_end_at timestamptz,
  p_visit_mode public.visit_mode,
  p_reason text default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_appointment_id uuid;
begin
  if not private.is_patient((select auth.uid())) then raise exception 'Patient account required'; end if;
  if not private.is_clinician(p_clinician_id) then raise exception 'Clinician is unavailable'; end if;
  if p_start_at <= now() or p_end_at <= p_start_at then raise exception 'Appointment time is invalid'; end if;
  if not private.slot_is_available(p_clinician_id, p_start_at, p_end_at) then raise exception 'Clinician is not available at that time'; end if;
  insert into public.appointments (patient_id, clinician_id, start_at, end_at, visit_mode, status)
  values ((select auth.uid()), p_clinician_id, p_start_at, p_end_at, p_visit_mode, 'requested')
  returning id into v_appointment_id;
  if nullif(trim(p_reason), '') is not null then
    insert into public.appointment_details (appointment_id, patient_id, reason)
    values (v_appointment_id, (select auth.uid()), nullif(trim(p_reason), ''));
  end if;
  return v_appointment_id;
end;
$$;

create or replace function public.issue_prescription(
  p_patient_id uuid,
  p_items jsonb,
  p_clinical_record_id uuid default null,
  p_expires_at timestamptz default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_prescription_id uuid;
  v_item jsonb;
  v_clinician_id uuid := (select auth.uid());
begin
  if not private.is_assigned_clinician(p_patient_id) then raise exception 'Assigned clinician account required'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' then raise exception 'Prescription items must be a JSON array'; end if;
  if jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 50 then raise exception 'Prescription must contain between 1 and 50 items'; end if;
  if p_expires_at is not null and p_expires_at <= now() then raise exception 'Prescription expiry must be in the future'; end if;
  if p_clinical_record_id is not null and not exists (
    select 1 from public.clinical_records r
    where r.id = p_clinical_record_id and r.patient_id = p_patient_id and r.clinician_id = v_clinician_id
  ) then raise exception 'Clinical record does not belong to this patient and clinician'; end if;

  insert into public.prescriptions (patient_id, clinician_id, clinical_record_id, expires_at)
  values (p_patient_id, v_clinician_id, p_clinical_record_id, p_expires_at)
  returning id into v_prescription_id;

  for v_item in select value from jsonb_array_elements(p_items) loop
    if nullif(trim(v_item ->> 'medication_name'), '') is null
      or nullif(trim(v_item ->> 'frequency'), '') is null then
      raise exception 'Each prescription item requires medication_name and frequency';
    end if;
    insert into public.prescription_items
      (prescription_id, medication_name, strength, route, frequency, duration_days, quantity, instructions)
    values (
      v_prescription_id,
      trim(v_item ->> 'medication_name'),
      nullif(trim(v_item ->> 'strength'), ''),
      nullif(trim(v_item ->> 'route'), ''),
      trim(v_item ->> 'frequency'),
      nullif(v_item ->> 'duration_days', '')::integer,
      nullif(trim(v_item ->> 'quantity'), ''),
      nullif(trim(v_item ->> 'instructions'), '')
    );
  end loop;

  return v_prescription_id;
end;
$$;

create or replace function public.cancel_appointment(p_appointment_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_patient_id uuid; v_clinician_id uuid; v_status public.appointment_status;
begin
  select a.patient_id, a.clinician_id, a.status into v_patient_id, v_clinician_id, v_status
  from public.appointments a where a.id = p_appointment_id for update;
  if not found then raise exception 'Appointment not found'; end if;
  if not (v_patient_id = (select auth.uid()) or v_clinician_id = (select auth.uid()) and private.is_assigned_clinician(v_patient_id) or private.is_admin()) then
    raise exception 'Not authorized to cancel this appointment';
  end if;
  if v_status not in ('requested', 'confirmed') then raise exception 'Appointment cannot be cancelled'; end if;
  update public.appointments set status = 'cancelled', cancelled_by = (select auth.uid()) where id = p_appointment_id;
end;
$$;

create or replace function public.reschedule_appointment(p_appointment_id uuid, p_start_at timestamptz, p_end_at timestamptz)
returns void language plpgsql security definer set search_path = '' as $$
declare v_patient_id uuid; v_clinician_id uuid; v_status public.appointment_status;
begin
  select a.patient_id, a.clinician_id, a.status into v_patient_id, v_clinician_id, v_status
  from public.appointments a where a.id = p_appointment_id for update;
  if not found then raise exception 'Appointment not found'; end if;
  if not (v_patient_id = (select auth.uid()) or v_clinician_id = (select auth.uid()) and private.is_assigned_clinician(v_patient_id)) then
    raise exception 'Not authorized to reschedule this appointment';
  end if;
  if v_status not in ('requested', 'confirmed') then raise exception 'Appointment cannot be rescheduled'; end if;
  if p_start_at <= now() or p_end_at <= p_start_at or not private.slot_is_available(v_clinician_id, p_start_at, p_end_at) then
    raise exception 'Clinician is not available at that time';
  end if;
  update public.appointments set start_at = p_start_at, end_at = p_end_at, status = 'requested' where id = p_appointment_id;
end;
$$;

create or replace function public.check_in_appointment(p_appointment_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_patient_id uuid; v_clinician_id uuid;
begin
  select a.patient_id, a.clinician_id into v_patient_id, v_clinician_id
  from public.appointments a where a.id = p_appointment_id and a.status = 'confirmed' for update;
  if not found then raise exception 'Confirmed appointment not found'; end if;
  if not (v_patient_id = (select auth.uid()) or v_clinician_id = (select auth.uid()) and private.is_assigned_clinician(v_patient_id)) then
    raise exception 'Not authorized to check in';
  end if;
  update public.appointments set check_in_status = 'complete', checked_in_at = now() where id = p_appointment_id;
end;
$$;

create or replace function public.create_conversation(p_patient_id uuid, p_clinician_id uuid, p_subject text default 'Care team message')
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_conversation_id uuid; v_user_id uuid := (select auth.uid());
begin
  if not private.is_assigned_clinician_for(p_patient_id, p_clinician_id) then raise exception 'Patient and clinician are not assigned'; end if;
  if not (v_user_id = p_patient_id or v_user_id = p_clinician_id) then raise exception 'Not authorized to start this conversation'; end if;
  insert into public.conversations (patient_id, clinician_id, subject, created_by)
  values (p_patient_id, p_clinician_id, coalesce(nullif(trim(p_subject), ''), 'Care team message'), v_user_id)
  on conflict (patient_id, clinician_id) do update set subject = excluded.subject
  returning id into v_conversation_id;
  insert into public.conversation_members (conversation_id, user_id)
  values (v_conversation_id, p_patient_id), (v_conversation_id, p_clinician_id)
  on conflict do nothing;
  return v_conversation_id;
end;
$$;

create or replace function public.approve_access_request(p_request_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_profile_id uuid; v_role public.app_role; v_specialty text;
begin
  if not private.is_admin() then raise exception 'Administrator account required'; end if;
  select r.profile_id, r.requested_role, r.specialty into v_profile_id, v_role, v_specialty
  from public.access_requests r where r.id = p_request_id and r.status = 'pending' for update;
  if not found then raise exception 'Pending access request not found'; end if;
  update public.profiles set role = v_role where id = v_profile_id;
  if v_role = 'patient' then
    insert into public.patients (id) values (v_profile_id) on conflict (id) do nothing;
  elsif v_role = 'doctor' then
    insert into public.clinicians (id, specialty) values (v_profile_id, coalesce(v_specialty, 'General Medicine'))
    on conflict (id) do update set specialty = excluded.specialty;
  end if;
  update public.access_requests set status = 'approved', reviewed_by = (select auth.uid()), reviewed_at = now()
  where id = p_request_id;
end;
$$;

create or replace function public.admin_set_profile_role(p_profile_id uuid, p_role public.app_role)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Administrator account required'; end if;
  update public.profiles set role = p_role where id = p_profile_id;
  if not found then raise exception 'Profile not found'; end if;
  if p_role = 'patient' then
    insert into public.patients (id) values (p_profile_id) on conflict (id) do nothing;
  elsif p_role = 'doctor' then
    insert into public.clinicians (id) values (p_profile_id) on conflict (id) do nothing;
  end if;
end;
$$;

revoke all on function public.book_appointment(uuid, timestamptz, timestamptz, public.visit_mode, text) from public;
revoke all on function public.issue_prescription(uuid, jsonb, uuid, timestamptz) from public;
revoke all on function public.cancel_appointment(uuid) from public;
revoke all on function public.reschedule_appointment(uuid, timestamptz, timestamptz) from public;
revoke all on function public.check_in_appointment(uuid) from public;
revoke all on function public.create_conversation(uuid, uuid, text) from public;
revoke all on function public.approve_access_request(uuid) from public;
revoke all on function public.admin_set_profile_role(uuid, public.app_role) from public;
grant execute on function public.book_appointment(uuid, timestamptz, timestamptz, public.visit_mode, text) to authenticated;
grant execute on function public.issue_prescription(uuid, jsonb, uuid, timestamptz) to authenticated;
grant execute on function public.cancel_appointment(uuid) to authenticated;
grant execute on function public.reschedule_appointment(uuid, timestamptz, timestamptz) to authenticated;
grant execute on function public.check_in_appointment(uuid) to authenticated;
grant execute on function public.create_conversation(uuid, uuid, text) to authenticated;
grant execute on function public.approve_access_request(uuid) to authenticated;
grant execute on function public.admin_set_profile_role(uuid, public.app_role) to authenticated;

grant execute on function private.is_admin() to authenticated;
grant execute on function private.is_patient(uuid) to authenticated;
grant execute on function private.is_clinician(uuid) to authenticated;
grant execute on function private.is_assigned_clinician_for(uuid, uuid) to authenticated;
grant execute on function private.is_assigned_clinician(uuid) to authenticated;
grant execute on function private.can_read_patient(uuid) to authenticated;
grant execute on function private.is_conversation_member(uuid) to authenticated;
grant execute on function private.can_access_storage_patient(text) to authenticated;
grant execute on function private.slot_is_available(uuid, timestamptz, timestamptz) to authenticated;

do $$ declare t text; begin
  foreach t in array array['profiles','appointments','appointment_details','clinical_records','prescriptions','vitals','access_requests'] loop
    execute format('drop trigger if exists audit_row_change on public.%I', t);
    execute format('create trigger audit_row_change after insert or update or delete on public.%I for each row execute function private.audit_row_change()', t);
  end loop;
end $$;

-- Private Storage bucket. Object names must begin with the patient UUID, e.g. <patient-uuid>/<file-name>.
insert into storage.buckets (id, name, public)
values ('clinical-documents', 'clinical-documents', false)
on conflict (id) do update set public = false;

drop policy if exists clinical_documents_read on storage.objects;
create policy clinical_documents_read on storage.objects for select to authenticated
using (bucket_id = 'clinical-documents' and private.can_access_storage_patient((storage.foldername(name))[1]));
drop policy if exists clinical_documents_upload on storage.objects;
create policy clinical_documents_upload on storage.objects for insert to authenticated
with check (bucket_id = 'clinical-documents' and private.can_access_storage_patient((storage.foldername(name))[1]));
grant execute on function private.can_access_storage_patient(text) to authenticated;

-- Connection indicator used by the app.
create or replace function public.connection_check()
returns boolean language sql stable security invoker set search_path = '' as $$
  select true;
$$;
revoke all on function public.connection_check() from public;
grant execute on function public.connection_check() to anon, authenticated;
