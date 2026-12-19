-- Disable the Edge Function first. Existing household planning is unaffected.
drop function if exists public.pair_apple_agenda(uuid,uuid,text,jsonb);
drop function if exists public.revoke_apple_agenda(uuid);
drop table if exists public.apple_agenda_inbox;
