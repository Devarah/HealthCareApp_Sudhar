# Supabase setup for Lotus Hospital Portal

This setup targets the current Vinext/React portal and its three roles: patient, doctor, and admin. It creates a PostgreSQL schema, role-based Row Level Security (RLS), database functions for guarded operations, and synthetic demo records.

The portal currently uses Supabase for the connection check and email/password authentication/profile lookup. The dashboard appointments, records, messages, vitals, billing, and admin figures are still hard-coded UI examples; the schema below prepares those features but they must be connected to queries/RPCs before the dashboard data becomes persistent.

## Files and run order

1. `migrations/202612050001_connection_check.sql` creates the small RPC used by the app's connection indicator. It has already been applied if the page shows **Supabase database connected**.
2. In Supabase Dashboard, open **SQL Editor → New query**, paste `migrations/202612050002_healthcare_portal.sql`, and run it once. It adds the tables, indexes, policies, triggers, private Storage bucket, and RPCs. Do not rerun this migration after success; it creates policies and triggers.
3. In **Authentication → Users**, create three test users with email addresses you can access: one patient, one doctor, and one admin. Set temporary development passwords in the dashboard. Never add passwords to SQL or source control. The Auth trigger creates profiles; the patient role is the safe default.
4. Open `seed.sql` and replace the three `example.com` addresses with the exact Auth user emails you created. Run that file once from **SQL Editor**. It sets the three profile roles and adds synthetic sample records. Re-running it updates or reuses its fixed demo IDs; avoid changing those IDs after it has run.
5. Sign in at `http://localhost:3000/`, selecting the role that matches the `profiles.role` assigned by the seed. The test login reads that role and name from `profiles`.

If users already existed before the migration, it backfills their missing profiles and patient rows. If the seed reports a missing Auth user, create that user first or correct the email in the seed file. If it reports an appointment overlap, select another future Monday time in both the sample availability and appointment inserts.

## Portal-to-table map

| Portal / feature | Tables and operations |
| --- | --- |
| Shared identity | Supabase Auth `auth.users`; app profile, role, activation state: `profiles` |
| Patient | `patients`, `appointments`, `appointment_details`, `care_tasks`, `earlier_slot_requests`, `clinical_records`, `prescriptions`, `prescription_items`, `vitals`, `documents`, `conversations`, `messages`, `invoices`, `payment_transactions`, `notifications` |
| Doctor | `clinicians`, `clinician_availability`, `patient_care_team`, `appointments`, `appointment_details`, `clinical_inbox_items`, `clinical_records`, `prescriptions`, `prescription_items`, `vitals`, `documents`, `conversations`, `messages` |
| Admin | `profiles`, `access_requests`, `clinicians`, `clinician_availability`, `patient_care_team`, operational `appointments`, `invoices`, `payment_transactions`, `hospital_settings`, metadata-only `audit_events` |
| Files | Private Supabase Storage bucket `clinical-documents`; `documents` stores metadata and the object path, not file contents |

A patient's and clinician's table ID is their `profiles.id`, which is the same UUID as `auth.users.id`. Appointment booking uses `book_appointment`; cancellation, rescheduling, check-in, prescription issuance, messaging setup, and access approval use the corresponding SQL RPCs. Prescription headers and all medication items are written atomically by `issue_prescription`. The exclusion constraint prevents overlapping requested/confirmed appointments for one clinician. Availability is stored in the clinician's time zone. Admins can view operational appointment times, but visit reasons are stored separately in `appointment_details` and are visible only to the patient and assigned care team.

## RLS rules

RLS is enabled on all portal tables. Patients can read their own clinical data. Clinicians can read clinical data only for patients assigned through `patient_care_team`. Admins can manage operational profiles, access requests, appointments, billing, and settings, but **cannot read patient demographics, records, prescriptions, vitals, documents, or messages**. Conversation access is limited to its patient and assigned clinician. Storage objects are private and must use `<patient-uuid>/<filename>` paths.

The `profiles.role` column is not client-writable. The sample seed sets demo roles from SQL Editor. In the app, an admin can approve a patient/doctor access request with `approve_access_request`; only an existing admin can grant roles through `admin_set_profile_role`. Do not allow signup metadata or a browser form to choose `admin`.

Keep the `private` schema out of Supabase's exposed API schemas. The app uses the publishable key; never put a `service_role` or secret key in browser code. SQL Editor runs with elevated permissions, so a successful SQL query there does **not** prove RLS works. Test RLS by signing in as each sample account and attempting both allowed and denied reads through the app/client.

## Example client operations

The existing client is `lib/superbase.ts`. Use user-authenticated Supabase requests so RLS applies:

```ts
const { data: appointments, error } = await supabase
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

const { data: prescriptionId, error: prescriptionError } = await supabase.rpc(
  "issue_prescription",
  {
    p_patient_id: patientId,
    p_items: [
      { medication_name: "Demo medication", frequency: "Once daily", duration_days: 7 },
    ],
  },
);
```

A patient query is restricted to that patient's own rows by RLS. A doctor sees only assigned patients. An admin query against a clinical table returns no rows / is denied, by design. Payment processing is only represented by invoice/transaction metadata; integrate a payment provider server-side and never store card, UPI PIN, or provider secrets in these tables.

## Scope and production note

The seed rows are fictional test content, not clinical advice. This schema is an MVP foundation, not a certified medical-record system. Before real patient data, review healthcare privacy obligations, provider contracts, data residency/retention, backups, audit/monitoring, encryption, consent, identity proofing, MFA, and clinical access workflows. Read auditing is not provided by ordinary row triggers; `audit_events` records data changes only.
