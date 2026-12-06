-- Demo data only. Create the three Supabase Auth users first, then replace the
-- example emails below with their exact email addresses and run this in SQL Editor.
-- No passwords or real patient information belong in this file.

set time zone 'UTC';

do $$
declare
  v_patient uuid;
  v_doctor uuid;
  v_admin uuid;
  v_appointment uuid := '10000000-0000-4000-8000-000000000001';
  v_record uuid := '20000000-0000-4000-8000-000000000001';
  v_prescription uuid := '30000000-0000-4000-8000-000000000001';
  v_conversation uuid;
begin
  select id into v_patient from auth.users where lower(email) = lower('patient@example.com');
  select id into v_doctor from auth.users where lower(email) = lower('doctor@example.com');
  select id into v_admin from auth.users where lower(email) = lower('admin@example.com');

  if v_patient is null or v_doctor is null or v_admin is null then
    raise exception 'Create Auth users for patient@example.com, doctor@example.com, and admin@example.com (or replace these addresses in seed.sql) before seeding.';
  end if;

  update public.profiles set full_name = 'Ananya Iyer', role = 'patient', is_active = true where id = v_patient;
  update public.profiles set full_name = 'Dr. Nisha Rao', role = 'doctor', is_active = true where id = v_doctor;
  update public.profiles set full_name = 'Ritika Shah', role = 'admin', is_active = true where id = v_admin;
  delete from public.patients where id in (v_doctor, v_admin);

  insert into public.patients (id, date_of_birth, blood_type)
  values (v_patient, date '1992-04-15', 'O+')
  on conflict (id) do update set date_of_birth = excluded.date_of_birth, blood_type = excluded.blood_type;

  insert into public.clinicians (id, specialty, department, license_number, is_active)
  values (v_doctor, 'Internal Medicine', 'Medicine', 'DEMO-LICENSE-001', true)
  on conflict (id) do update set specialty = excluded.specialty, department = excluded.department, is_active = true;

  insert into public.patient_care_team (patient_id, clinician_id, assigned_by, is_active)
  values (v_patient, v_doctor, v_admin, true)
  on conflict (patient_id, clinician_id) do update set assigned_by = excluded.assigned_by, is_active = true;

  insert into public.clinician_availability
    (clinician_id, day_of_week, starts_at, ends_at, time_zone, valid_from, is_active)
  values (v_doctor, 1, time '09:00', time '17:00', 'UTC', current_date, true)
  on conflict (clinician_id, day_of_week, starts_at, ends_at, valid_from)
  do update set is_active = true, valid_to = null;

  insert into public.appointments
    (id, patient_id, clinician_id, start_at, end_at, visit_mode, status)
  values (
    v_appointment, v_patient, v_doctor,
    date_trunc('week', now()) + interval '1 week' + interval '10 hours',
    date_trunc('week', now()) + interval '1 week' + interval '10 hours 30 minutes',
    'virtual', 'confirmed'
  )
  on conflict (id) do update set
    patient_id = excluded.patient_id,
    clinician_id = excluded.clinician_id,
    start_at = excluded.start_at,
    end_at = excluded.end_at,
    visit_mode = excluded.visit_mode,
    status = excluded.status;

  insert into public.appointment_details (appointment_id, patient_id, reason)
  values (v_appointment, v_patient, 'Routine follow-up (synthetic demo data)')
  on conflict (appointment_id) do update set reason = excluded.reason;

  insert into public.clinical_records
    (id, patient_id, clinician_id, appointment_id, kind, title, body)
  values (
    v_record, v_patient, v_doctor, v_appointment, 'summary',
    'Demo consultation summary',
    'Synthetic demonstration record. Do not use for clinical decisions.'
  )
  on conflict (id) do update set
    patient_id = excluded.patient_id,
    clinician_id = excluded.clinician_id,
    appointment_id = excluded.appointment_id,
    kind = excluded.kind,
    title = excluded.title,
    body = excluded.body;

  insert into public.prescriptions (id, patient_id, clinician_id, clinical_record_id, status, expires_at)
  values (v_prescription, v_patient, v_doctor, v_record, 'active', now() + interval '30 days')
  on conflict (id) do update set status = excluded.status, expires_at = excluded.expires_at;

  insert into public.prescription_items
    (id, prescription_id, medication_name, strength, route, frequency, duration_days, quantity, instructions)
  values (
    '40000000-0000-4000-8000-000000000001', v_prescription,
    'Demo medication', '500 mg', 'oral', 'Once daily', 7, '7 tablets',
    'Synthetic demo item; not a real prescription.'
  )
  on conflict (id) do update set
    prescription_id = excluded.prescription_id,
    medication_name = excluded.medication_name,
    strength = excluded.strength,
    route = excluded.route,
    frequency = excluded.frequency,
    duration_days = excluded.duration_days,
    quantity = excluded.quantity,
    instructions = excluded.instructions;

  insert into public.vitals (id, patient_id, recorded_by, metric, value, unit, measured_at, notes)
  values
    ('50000000-0000-4000-8000-000000000001', v_patient, v_doctor, 'heart_rate', 72, 'bpm', now() - interval '2 days', 'Synthetic demo value'),
    ('50000000-0000-4000-8000-000000000002', v_patient, v_doctor, 'systolic_bp', 118, 'mmHg', now() - interval '2 days', 'Synthetic demo value'),
    ('50000000-0000-4000-8000-000000000003', v_patient, v_doctor, 'diastolic_bp', 76, 'mmHg', now() - interval '2 days', 'Synthetic demo value')
  on conflict (id) do nothing;

  insert into public.care_tasks (id, patient_id, appointment_id, title, details, status, due_at, created_by)
  values (
    '60000000-0000-4000-8000-000000000001', v_patient, v_appointment,
    'Complete pre-visit check-in', 'Synthetic demo task', 'pending',
    date_trunc('week', now()) + interval '1 week' + interval '9 hours', v_doctor
  )
  on conflict (id) do update set appointment_id = excluded.appointment_id, status = excluded.status;

  insert into public.clinical_inbox_items
    (id, patient_id, clinician_id, source_kind, source_id, title, status)
  values (
    '70000000-0000-4000-8000-000000000001', v_patient, v_doctor,
    'record', v_record, 'Review demo consultation summary', 'pending'
  )
  on conflict (id) do nothing;

  insert into public.conversations (patient_id, clinician_id, subject, created_by)
  values (v_patient, v_doctor, 'Demo care-team conversation', v_patient)
  on conflict (patient_id, clinician_id) do update set subject = excluded.subject
  returning id into v_conversation;

  insert into public.conversation_members (conversation_id, user_id)
  values (v_conversation, v_patient), (v_conversation, v_doctor)
  on conflict do nothing;

  insert into public.messages (id, conversation_id, sender_id, body)
  values (
    '80000000-0000-4000-8000-000000000001', v_conversation, v_doctor,
    'This is synthetic sample content for testing the messaging interface.'
  )
  on conflict (id) do nothing;

  insert into public.earlier_slot_requests (id, patient_id, clinician_id, visit_mode, earliest_at, latest_at, is_active)
  values (
    '90000000-0000-4000-8000-000000000001', v_patient, v_doctor, 'virtual',
    now() + interval '2 days', now() + interval '14 days', true
  )
  on conflict (id) do nothing;

  insert into public.invoices (id, patient_id, appointment_id, amount_minor, currency, status, description, due_at)
  values (
    'a0000000-0000-4000-8000-000000000001', v_patient, v_appointment,
    80000, 'INR', 'pending', 'Demo consultation invoice', now() + interval '14 days'
  )
  on conflict (id) do update set appointment_id = excluded.appointment_id, amount_minor = excluded.amount_minor,
    currency = excluded.currency, status = excluded.status, description = excluded.description;

  insert into public.payment_transactions (id, invoice_id, provider, provider_reference, amount_minor, currency, status)
  values (
    'b0000000-0000-4000-8000-000000000001',
    'a0000000-0000-4000-8000-000000000001',
    'demo', 'DEMO-PAYMENT-001', 80000, 'INR', 'pending'
  )
  on conflict (id) do nothing;

  insert into public.hospital_settings (key, value, updated_by)
  values ('branding', jsonb_build_object('hospital_name', 'Lotus Hospital', 'logo_path', null), v_admin)
  on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by;
end $$;

-- Verify roles and linked patient/clinician rows. Never select password data; it lives in Auth.
select p.full_name, p.role, u.email,
       exists (select 1 from public.patients pt where pt.id = p.id) as has_patient_record,
       exists (select 1 from public.clinicians c where c.id = p.id) as has_clinician_record
from public.profiles p
join auth.users u on u.id = p.id
where lower(u.email) in (
  lower('patient@example.com'), lower('doctor@example.com'), lower('admin@example.com')
)
order by p.role, p.full_name;
