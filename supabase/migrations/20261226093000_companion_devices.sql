-- No direct device access to household_state or household membership.
create table public.companion_devices (
 id uuid primary key default gen_random_uuid(),
 household_id uuid not null references public.households(id) on delete cascade,
 label text not null check (char_length(label) between 1 and 80),
 public_key jsonb not null check (jsonb_typeof(public_key)='object' and octet_length(public_key::text)<4096),
 credential_hash text not null unique check (credential_hash ~ '^[0-9a-f]{64}$'),
 scopes text[] not null check (cardinality(scopes)>0 and scopes <@ array['planning','groceries','chores','meals','stock']::text[]),
 created_by uuid not null,
 created_at timestamptz not null default now(),
 expiry_mode text not null default 'manual' check (expiry_mode in ('manual', 'automatic', 'never')),
 expires_at timestamptz,
 revoked_at timestamptz,
 check ((expiry_mode = 'never' and expires_at is null) or
   (expiry_mode <> 'never' and expires_at is not null and expires_at > created_at))
);
create table public.companion_snapshots (
 device_id uuid primary key references public.companion_devices(id) on delete cascade,
 revision bigint not null check (revision>0),
 envelope jsonb not null check (jsonb_typeof(envelope)='object' and octet_length(envelope::text)<=524288),
 published_at timestamptz not null default now()
);
alter table public.companion_devices enable row level security;
alter table public.companion_snapshots enable row level security;
revoke all on public.companion_devices, public.companion_snapshots from public, anon, authenticated;
-- Access exclusively through narrowly scoped RPCs in subsequent migration.
