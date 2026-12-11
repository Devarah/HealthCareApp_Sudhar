# Supabase setup for Lotus Hospital Portal

This setup targets the Vinext/React portal and its patient, doctor, and admin roles. Supabase Auth owns credentials; `profiles` stores app identity and role. Never place passwords, service-role keys, or patient secrets in SQL files or source control.

## Setup order

1. Apply `migrations/202612050001_connection_check.sql` once if the app does not show **Supabase database connected**.
2. In **Supabase Dashboard → SQL Editor**, run `migrations/202612050002_healthcare_portal.sql` once. It creates the healthcare tables, indexes, RLS policies, triggers, private document bucket, and guarded RPCs. Do not rerun this one-time migration after success.
3. Run `migrations/202612060001_clinician_directory.sql` once. It exposes active clinician names and specialties to authenticated booking forms.
4. Create test accounts under **Authentication → Users**. Set passwords there, not in this repo. New accounts default to the patient role.
5. Update the three email placeholders in `seed.sql` to match those Auth users, then run `seed.sql` in SQL Editor. It assigns sample roles and inserts synthetic demo data.
6. Sign in at `http://localhost:3000/` using the role assigned in `profiles`.

The seed script expects all three Auth accounts to exist first. If a user already exists, reset its password in Supabase Auth rather than creating a duplicate account.

## Reset synthetic demo users

Only use `reset_demo_app_data.sql` in a development project after confirming every linked row is disposable synthetic data. Replace its email placeholders with the exact demo Auth emails and run it once in SQL Editor. It deletes linked application rows in foreign-key order, stops if document metadata exists, and intentionally does not delete from `auth.users`. Then delete the Auth users in **Authentication → Users**, recreate them with new passwords, update the seed email placeholders, and run the seed again. Never remove foreign-key constraints to force a delete.

## Portal data map

| Portal | Main tables |
| --- | --- |
| Shared identity | Supabase Auth `auth.users`; app identity and role in `profiles` |
| Patient | `patients`, `appointments`, `appointment_details`, `care_tasks`, `earlier_slot_requests`, `clinical_records`, `prescriptions`, `prescription_items`, `vitals`, `documents`, `conversations`, `messages`, `invoices`, `payment_transactions`, `notifications` |
| Doctor | `clinicians`, `clinician_availability`, `patient_care_team`, `appointments`, `appointment_details`, `clinical_inbox_items`, `clinical_records`, `prescriptions`, `prescription_items`, `vitals`, `documents`, `conversations`, `messages` |
| Admin | `profiles`, `access_requests`, `clinicians`, `clinician_availability`, `patient_care_team`, operational appointment and billing tables, `hospital_settings`, metadata-only `audit_events` |
| Files | Private Storage bucket `clinical-documents`; `documents` stores metadata and object paths |

Patient and clinician IDs reuse `profiles.id` / `auth.users.id`. Appointment requests call `book_appointment`, which verifies patient role, clinician status, availability, and conflicts. The seeded clinician is available Monday 09:00–17:00 UTC. Appointment reasons are stored separately so admins can manage scheduling without reading clinical details. `issue_prescription` writes the prescription and its items atomically.

## Access controls

RLS is enabled on portal tables. Patients can access their own clinical rows; clinicians can access only patients assigned through `patient_care_team`. Admins manage operational data but are denied clinical records, prescriptions, vitals, documents, and conversations. Storage objects are private and use `<patient-uuid>/<filename>` paths.

Keep the `private` schema out of Supabase's exposed API schemas. The app uses the publishable key with user sessions; never expose a secret/service-role key in client code. SQL Editor runs with elevated privileges, so verify RLS using signed-in patient, doctor, and admin accounts through the app/client. Ordinary row triggers log data changes, not reads.

## Example client operations

Use authenticated Supabase requests so RLS applies:

```ts
const { data, error } = await supabase
  .from("appointments")
  .select("id, start_at, end_at, visit_mode, status")
  .order("start_at");

const { data: appointmentId, error: bookingError } = await supabase.rpc(
  "book_appointment",
  {
    p_clinician_id: clinicianId,
    p_start_at: startAt,
    p_end_at: endAt,
    p_visit_mode: "virtual",
    p_reason: "Routine visit",
  },
);
```

This schema and seed are for synthetic development only, not a production-certified medical-record system. Review applicable privacy requirements, contracts, retention, backups, audit/monitoring, MFA, and clinical access workflows before using real patient data.
