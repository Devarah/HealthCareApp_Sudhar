-- Limited clinician directory for authenticated booking forms.
-- The view intentionally exposes only a clinician's name and specialty.
create or replace view public.clinician_directory
with (security_invoker = false)
as
select c.id, p.full_name, c.specialty
from public.clinicians c
join public.profiles p on p.id = c.id
where c.is_active and p.is_active;

revoke all on public.clinician_directory from public, anon;
grant select on public.clinician_directory to authenticated;
