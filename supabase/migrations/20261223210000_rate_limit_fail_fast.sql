-- Bound contention in the shared rate-limit bucket without bypassing quotas.
-- PostgreSQL raises 55P03; clients retain pending changes and back off.
alter function public.consume_household_rpc_rate_limit(text) set lock_timeout to '250ms';
