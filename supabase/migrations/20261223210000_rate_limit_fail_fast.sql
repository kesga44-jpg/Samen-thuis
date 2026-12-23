-- Explicit NOWAIT avoids relying on nested function timeout settings.
-- Preserve the existing token calculation, privileges and all other logic.
do $migration$
declare
  definition text;
  updated text;
begin
  select pg_get_functiondef('public.consume_household_rpc_rate_limit(text)'::regprocedure) into definition;
  if definition ~* 'for update nowait;' then return; end if;
  updated := regexp_replace(definition, 'select \* into bucket', 'if p_action = ''put_household_state'' then select * into bucket', 'i');
  updated := regexp_replace(updated, 'for update;', 'for update nowait; else select * into bucket from public.household_rpc_rate_limits where user_id = caller and action = p_action for update; end if;', 'i');
  -- Lock an existing bucket before INSERT ON CONFLICT can wait on it.
  updated := regexp_replace(updated, 'loop[[:space:]]+insert into public.household_rpc_rate_limits', 'loop
    if p_action = ''put_household_state'' then
      select * into bucket from public.household_rpc_rate_limits
        where user_id = caller and action = p_action for update nowait;
      exit when found;
    end if;
    insert into public.household_rpc_rate_limits', 'i');
  if updated = definition then
    if definition ~* 'for update nowait;' then return; end if;
    raise exception 'Unexpected rate limiter definition';
  end if;
  execute updated;
end
$migration$;
