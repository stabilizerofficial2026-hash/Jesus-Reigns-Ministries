-- Tighten the public donation-submission path and consolidate read access.
-- Anonymous donors may submit unlinked references. Signed-in members may only
-- attach a reference to their own account. Members can read only their own
-- confirmed records; administrators retain review access.

drop policy if exists "admins can review donation submissions" on public.donation_submissions;
drop policy if exists "members can view their own confirmed giving statements" on public.donation_submissions;

create policy "admins and members read donation submissions"
on public.donation_submissions
for select
to authenticated
using (
  (select public.is_admin())
  or (
    (select auth.uid()) = user_id
    and status = 'confirmed'
  )
);

drop policy if exists "public can submit donation references" on public.donation_submissions;

create policy "public can submit donation references"
on public.donation_submissions
for insert
to anon, authenticated
with check (
  amount > 0
  and status = 'submitted'
  and (user_id is null or user_id = (select auth.uid()))
);
