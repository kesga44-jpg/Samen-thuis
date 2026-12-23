-- Bound contention in the household write RPC without changing grants or rate limits.
-- Already applied to production; safe to reapply.
alter function public.put_household_state(uuid,text,jsonb,bigint)
  set lock_timeout to '1500ms';
