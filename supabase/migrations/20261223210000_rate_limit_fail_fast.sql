-- Explicit NOWAIT avoids relying on nested function timeout settings.
-- Preserve the existing token calculation, privileges and all other logic.
do $migration$
declare
  definition text;
  updated text;
begin
  select pg_get_functiondef('public.consume_household_rpc_rate_limit(text)'::regprocedure) into definition;
  updated := regexp_replace(definition, 'for update;', 'for update nowait;', 'i');
  if updated = definition then
    if definition ~* 'for update nowait;' then return; end if;
    raise exception 'Unexpected rate limiter definition';
  end if;
  execute updated;
end
$migration$;
