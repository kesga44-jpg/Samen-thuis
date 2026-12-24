-- Preserve the existing serialized membership check and raise capacity to five.
create or replace function public.limit_household_members()
returns trigger language plpgsql set search_path to '' as $$
begin
  perform pg_advisory_xact_lock(hashtext(new.household_id::text));
  if exists (select 1 from public.household_members where household_id = new.household_id and user_id = new.user_id) then
    return new;
  end if;
  if (select count(*) from public.household_members where household_id = new.household_id) >= 5 then
    raise exception 'Een huishouden ondersteunt maximaal vijf accounts';
  end if;
  return new;
end $$;
