-- DESTRUCTIVE: removes all application rows linked to these three demo Auth users.
-- Run only against the development Supabase project after confirming every linked
-- appointment, message, record, prescription, and invoice is disposable demo data.
-- This does NOT delete Auth users. Delete/recreate them in Supabase Auth afterward.
-- Replace the example emails with the exact three Auth user emails before running.

begin;

do $$
declare
  v_patient uuid;
  v_doctor uuid;
  v_admin uuid;
  v_users uuid[];
begin
  select id into v_patient from auth.users where lower(email) = lower('patient@example.com');
  select id into v_doctor from auth.users where lower(email) = lower('doctor@example.com');
  select id into v_admin from auth.users where lower(email) = lower('admin@example.com');

  if v_patient is null or v_doctor is null or v_admin is null then
    raise exception 'All three Auth users must exist. Check the email addresses in reset_demo_app_data.sql.';
  end if;
  v_users := array[v_patient, v_doctor, v_admin];

  if exists (
    select 1 from public.documents
    where patient_id = any(v_users) or uploaded_by = any(v_users)
  ) then
    raise exception 'Document metadata exists for these users. Remove or transfer files from the private Storage bucket first, then review and rerun.';
  end if;

  -- Remove rows that restrict deleting the corresponding app profiles.
  delete from public.payment_transactions pt
  using public.invoices i
  where pt.invoice_id = i.id
    and (i.patient_id = any(v_users) or i.appointment_id in (
      select a.id from public.appointments a
      where a.patient_id = any(v_users) or a.clinician_id = any(v_users)
    ));

  delete from public.messages m
  where m.sender_id = any(v_users)
     or m.conversation_id in (
       select c.id from public.conversations c
       where c.patient_id = any(v_users)
          or c.clinician_id = any(v_users)
          or c.created_by = any(v_users)
     );

  delete from public.conversation_members cm
  where cm.user_id = any(v_users)
     or cm.conversation_id in (
       select c.id from public.conversations c
       where c.patient_id = any(v_users)
          or c.clinician_id = any(v_users)
          or c.created_by = any(v_users)
     );

  delete from public.conversations
  where patient_id = any(v_users)
     or clinician_id = any(v_users)
     or created_by = any(v_users);

  delete from public.prescription_items pi
  using public.prescriptions p
  where pi.prescription_id = p.id
    and (p.patient_id = any(v_users) or p.clinician_id = any(v_users));
  delete from public.prescriptions
  where patient_id = any(v_users) or clinician_id = any(v_users);

  delete from public.clinical_inbox_items
  where patient_id = any(v_users) or clinician_id = any(v_users);

  delete from public.care_tasks
  where patient_id = any(v_users) or created_by = any(v_users);

  delete from public.vitals
  where patient_id = any(v_users) or recorded_by = any(v_users);

  delete from public.clinical_records
  where patient_id = any(v_users) or clinician_id = any(v_users);

  delete from public.appointment_details
  where patient_id = any(v_users)
     or appointment_id in (
       select a.id from public.appointments a
       where a.patient_id = any(v_users)
          or a.clinician_id = any(v_users)
          or a.cancelled_by = any(v_users)
     );

  delete from public.invoices
  where patient_id = any(v_users)
     or appointment_id in (
       select a.id from public.appointments a
       where a.patient_id = any(v_users)
          or a.clinician_id = any(v_users)
          or a.cancelled_by = any(v_users)
     );

  delete from public.appointments
  where patient_id = any(v_users)
     or clinician_id = any(v_users)
     or cancelled_by = any(v_users);

  delete from public.earlier_slot_requests
  where patient_id = any(v_users) or clinician_id = any(v_users);

  delete from public.patient_care_team
  where patient_id = any(v_users)
     or clinician_id = any(v_users)
     or assigned_by = any(v_users);

  delete from public.clinician_availability
  where clinician_id = any(v_users);

  delete from public.access_requests
  where profile_id = any(v_users) or reviewed_by = any(v_users);

  delete from public.notifications
  where user_id = any(v_users);

  update public.hospital_settings
  set updated_by = null
  where updated_by = any(v_users);

  -- Keep audit_events; its Auth/profile references use ON DELETE SET NULL.
end $$;

commit;
