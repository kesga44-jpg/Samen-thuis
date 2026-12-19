-- Additive transport only. No plaintext appointments or household encryption keys.
create table if not exists public.apple_agenda_inbox (
  household_id uuid not null,
  user_id uuid not null,
  pairing_id uuid not null unique,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  public_key jsonb not null check (octet_length(public_key::text) < 4096),
  envelope jsonb check (envelope is null or octet_length(envelope::text) <= 400000),
  captured_at timestamptz,
  received_at timestamptz,
  primary key (household_id,user_id),
  foreign key (household_id,user_id) references public.household_members(household_id,user_id) on delete cascade
);
alter table public.apple_agenda_inbox enable row level security;
revoke all on public.apple_agenda_inbox from public, anon, authenticated, service_role;
grant select (household_id,user_id,pairing_id,envelope,captured_at,received_at) on public.apple_agenda_inbox to authenticated;
grant select (pairing_id,token_hash,public_key,captured_at,received_at), update (envelope,captured_at,received_at) on public.apple_agenda_inbox to service_role;
drop policy if exists apple_agenda_owner_read on public.apple_agenda_inbox;
create policy apple_agenda_owner_read on public.apple_agenda_inbox for select to authenticated
using (user_id=(select auth.uid()) and public.is_household_member(household_id));

create or replace function public.pair_apple_agenda(p_household uuid,p_pairing uuid,p_hash text,p_public_key jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.is_household_member(p_household) then
    raise exception 'Geen toegang' using errcode='42501';
  end if;
  if p_pairing is null or p_hash is null or p_hash !~ '^[0-9a-f]{64}$' or p_public_key is null
    or p_public_key->>'kty' is distinct from 'RSA' or p_public_key ? 'd'
    or octet_length(p_public_key::text)>4096 then
    raise exception 'Ongeldige koppeling' using errcode='22023';
  end if;
  insert into public.apple_agenda_inbox(household_id,user_id,pairing_id,token_hash,public_key)
  values(p_household,auth.uid(),p_pairing,p_hash,p_public_key)
  on conflict(household_id,user_id) do update set pairing_id=excluded.pairing_id, token_hash=excluded.token_hash,
    public_key=excluded.public_key,envelope=null,captured_at=null,received_at=null;
end $$;

create or replace function public.revoke_apple_agenda(p_household uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.is_household_member(p_household) then
    raise exception 'Geen toegang' using errcode='42501';
  end if;
  delete from public.apple_agenda_inbox where household_id=p_household and user_id=auth.uid();
end $$;
revoke all on function public.pair_apple_agenda(uuid,uuid,text,jsonb), public.revoke_apple_agenda(uuid) from public,anon,authenticated,service_role;
grant execute on function public.pair_apple_agenda(uuid,uuid,text,jsonb), public.revoke_apple_agenda(uuid) to authenticated;

-- Scope PostgREST writes without broadening the existing column grants.
-- SECURITY INVOKER: the server role retains only its already granted columns.
create or replace function public.store_apple_agenda_snapshot(
  p_token_hash text, p_pairing uuid, p_previous_stamp timestamptz,
  p_stamp timestamptz, p_envelope jsonb
) returns boolean language plpgsql security invoker set search_path = '' as $$
declare affected integer;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$'
     or p_pairing is null or p_stamp is null or p_envelope is null
     or jsonb_typeof(p_envelope) <> 'object'
     or octet_length(p_envelope::text) > 400000
     or (p_previous_stamp is not null and p_stamp <= p_previous_stamp)
     or abs(extract(epoch from (clock_timestamp() - p_stamp))) > 900 then
    return false;
  end if;
  update public.apple_agenda_inbox
  set envelope=p_envelope,captured_at=p_stamp,received_at=clock_timestamp()
  where token_hash=p_token_hash and pairing_id=p_pairing
    and captured_at is not distinct from p_previous_stamp
    and (received_at is null or received_at <= clock_timestamp()-interval '60 seconds');
  get diagnostics affected = row_count;
  return affected = 1;
end $$;
revoke all on function public.store_apple_agenda_snapshot(text,uuid,timestamptz,timestamptz,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.store_apple_agenda_snapshot(text,uuid,timestamptz,timestamptz,jsonb) to service_role;
