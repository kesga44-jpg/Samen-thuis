-- Existing members retain participation; subsequent members opt in explicitly.
alter table public.household_members add column if not exists finance_participant boolean;
update public.household_members set finance_participant = true where finance_participant is null;
alter table public.household_members alter column finance_participant set default false;
alter table public.household_members alter column finance_participant set not null;

-- Only the household owner may change participation, without altering membership.
create or replace function public.set_finance_participation(p_household uuid, p_user uuid, p_enabled boolean)
returns void language plpgsql security definer set search_path to '' as $$
begin
  if auth.uid() is null or not exists (select 1 from public.household_members where household_id=p_household and user_id=auth.uid() and role='owner') then
    raise exception 'Geen toegang' using errcode='42501';
  end if;
  if p_enabled is null then raise exception 'Ongeldige deelname' using errcode='22023'; end if;
  perform pg_advisory_xact_lock(hashtext(p_household::text));
  update public.household_members set finance_participant=p_enabled where household_id=p_household and user_id=p_user;
  if not found then raise exception 'Onbekend huishoudlid' using errcode='22023'; end if;
end $$;
revoke all on function public.set_finance_participation(uuid,uuid,boolean) from public, anon;
grant execute on function public.set_finance_participation(uuid,uuid,boolean) to authenticated;
