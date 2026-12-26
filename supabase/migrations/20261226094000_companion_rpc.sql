-- The owner is the only publisher and device administrator.
create function public.companion_register(
  p_household uuid, p_label text, p_public_key jsonb, p_credential_hash text, p_scopes text[],
  p_expiry_mode text default 'manual'
) returns uuid language plpgsql security definer set search_path to '' as $$
declare v_id uuid;
begin
  if not exists (select 1 from public.household_members
    where household_id = p_household and user_id = auth.uid() and role = 'owner') then
    raise exception 'Companion access denied' using errcode = '42501';
  end if;
  if p_public_key is null or jsonb_typeof(p_public_key) <> 'object'
    or (p_public_key - array['kty','n','e']) <> '{}'::jsonb
    or p_public_key->>'kty' is distinct from 'RSA'
    or p_public_key->>'e' is distinct from 'AQAB'
    or not coalesce(length(p_public_key->>'n') = 512 and p_public_key->>'n' ~ '^[A-Za-z0-9_-]+$', false) then
    raise exception 'Invalid Companion public key' using errcode = '22023';
  end if;
  insert into public.companion_devices
    (household_id, label, public_key, credential_hash, scopes, created_by, expiry_mode, expires_at)
  values (p_household, trim(p_label), p_public_key, p_credential_hash, p_scopes,
    auth.uid(), p_expiry_mode, case when p_expiry_mode <> 'never' then now() + interval '30 days' end)
  returning id into v_id;
  return v_id;
end $$;

create function public.companion_devices_list(p_household uuid)
returns table(id uuid, label text, public_key jsonb, scopes text[], expiry_mode text, expires_at timestamptz,
  revoked_at timestamptz, revision bigint, published_at timestamptz)
language sql stable security definer set search_path to '' as $$
  select d.id, d.label, d.public_key, d.scopes, d.expiry_mode, d.expires_at, d.revoked_at,
    coalesce(s.revision, 0), s.published_at
  from public.companion_devices d
  left join public.companion_snapshots s on s.device_id = d.id
  where d.household_id = p_household and exists (
    select 1 from public.household_members m
    where m.household_id = d.household_id and m.user_id = auth.uid() and m.role = 'owner'
  )
  order by d.created_at desc, d.id;
$$;

create function public.companion_publish(p_device uuid, p_expected_revision bigint, p_envelope jsonb)
returns bigint language plpgsql security definer set search_path to '' as $$
declare v_revision bigint;
begin
  perform 1 from public.companion_devices d
  where d.id = p_device and d.revoked_at is null and (d.expires_at is null or d.expires_at > clock_timestamp())
    and exists (select 1 from public.household_members m
      where m.household_id = d.household_id and m.user_id = auth.uid() and m.role = 'owner')
  for update of d;
  if not found then
    raise exception 'Companion access denied' using errcode = '42501';
  end if;
  if p_envelope is null or jsonb_typeof(p_envelope) <> 'object'
    or (p_envelope - array['v','iv','key','ciphertext']) <> '{}'::jsonb
    or p_envelope->'v' is distinct from '1'::jsonb
    or not coalesce(p_envelope->>'iv' ~ '^[A-Za-z0-9_-]{16}$', false)
    or not coalesce(length(p_envelope->>'key') = 512 and p_envelope->>'key' ~ '^[A-Za-z0-9_-]+$', false)
    or not coalesce(length(p_envelope->>'ciphertext') between 22 and 523500 and p_envelope->>'ciphertext' ~ '^[A-Za-z0-9_-]+$', false) then
    raise exception 'Invalid Companion envelope' using errcode = '22023';
  end if;
  select s.revision into v_revision from public.companion_snapshots s where s.device_id = p_device;
  v_revision := coalesce(v_revision, 0);
  if p_expected_revision is distinct from v_revision then
    raise exception 'Companion revision changed' using errcode = '40001';
  end if;
  insert into public.companion_snapshots(device_id, revision, envelope)
    values (p_device, v_revision + 1, p_envelope)
  on conflict (device_id) do update set
    revision = excluded.revision, envelope = excluded.envelope, published_at = clock_timestamp();
  update public.companion_devices set expires_at = clock_timestamp() + interval '30 days'
  where id = p_device and expiry_mode = 'automatic';
  return v_revision + 1;
end $$;

-- Renew or change the policy without rotating the device credential.
create function public.companion_set_expiry(p_device uuid, p_expiry_mode text)
returns boolean language plpgsql security definer set search_path to '' as $$
begin
  update public.companion_devices d
  set expiry_mode = p_expiry_mode,
      expires_at = case when p_expiry_mode <> 'never' then clock_timestamp() + interval '30 days' end
  where d.id = p_device and d.revoked_at is null and exists (
    select 1 from public.household_members m
    where m.household_id = d.household_id and m.user_id = auth.uid() and m.role = 'owner'
  );
  return found;
end $$;

create function public.companion_renew(p_device uuid)
returns boolean language plpgsql security definer set search_path to '' as $$
begin
  update public.companion_devices d set expires_at = clock_timestamp() + interval '30 days'
  where d.id = p_device and d.revoked_at is null and d.expiry_mode <> 'never' and exists (
    select 1 from public.household_members m
    where m.household_id = d.household_id and m.user_id = auth.uid() and m.role = 'owner'
  );
  return found;
end $$;

create function public.companion_revoke(p_device uuid)
returns boolean language plpgsql security definer set search_path to '' as $$
begin
  update public.companion_devices d set revoked_at = coalesce(d.revoked_at, clock_timestamp())
  where d.id = p_device and exists (select 1 from public.household_members m
    where m.household_id = d.household_id and m.user_id = auth.uid() and m.role = 'owner');
  if not found then return false; end if;
  delete from public.companion_snapshots where device_id = p_device;
  return true;
end $$;

create function public.companion_read(p_device uuid, p_credential text, p_after_revision bigint default 0)
returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('expiresAt', d.expires_at, 'revision', coalesce(s.revision, 0),
    'publishedAt', s.published_at,
    'envelope', case when s.revision > coalesce(p_after_revision, 0) then s.envelope end)
  from public.companion_devices d
  left join public.companion_snapshots s on s.device_id = d.id
  where d.id = p_device and d.revoked_at is null and (d.expires_at is null or d.expires_at > statement_timestamp())
    and p_credential ~ '^[A-Za-z0-9_-]{43}$'
    and d.credential_hash = encode(sha256(convert_to(p_credential, 'UTF8')), 'hex');
$$;

revoke all on function public.companion_register(uuid,text,jsonb,text,text[],text),
  public.companion_devices_list(uuid), public.companion_publish(uuid,bigint,jsonb),
  public.companion_set_expiry(uuid,text), public.companion_renew(uuid), public.companion_revoke(uuid), public.companion_read(uuid,text,bigint)
  from public, anon, authenticated;
grant execute on function public.companion_register(uuid,text,jsonb,text,text[],text),
  public.companion_devices_list(uuid), public.companion_publish(uuid,bigint,jsonb),
  public.companion_set_expiry(uuid,text), public.companion_renew(uuid), public.companion_revoke(uuid) to authenticated;
grant execute on function public.companion_read(uuid,text,bigint) to anon;
