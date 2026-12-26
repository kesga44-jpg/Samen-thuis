-- Run after the RPC rollback. This removes Companion registrations and snapshots.
drop table if exists public.companion_snapshots;
drop table if exists public.companion_devices;
