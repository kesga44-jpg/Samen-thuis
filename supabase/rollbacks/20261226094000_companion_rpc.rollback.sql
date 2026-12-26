drop function if exists public.companion_renew(uuid);
drop function if exists public.companion_set_expiry(uuid,text);
drop function if exists public.companion_read(uuid,text,bigint);
drop function if exists public.companion_revoke(uuid);
drop function if exists public.companion_publish(uuid,bigint,jsonb);
drop function if exists public.companion_devices_list(uuid);
drop function if exists public.companion_register(uuid,text,jsonb,text,text[],text);
