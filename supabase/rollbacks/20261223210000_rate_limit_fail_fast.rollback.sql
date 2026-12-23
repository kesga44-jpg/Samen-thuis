do $rollback$
declare definition text; updated text;
begin
  select pg_get_functiondef('public.consume_household_rpc_rate_limit(text)'::regprocedure) into definition;
  updated := replace(definition, 'loop
    if p_action = ''put_household_state'' then
      select * into bucket from public.household_rpc_rate_limits
        where user_id = caller and action = p_action for update nowait;
      exit when found;
    end if;
    insert into public.household_rpc_rate_limits', 'loop
    insert into public.household_rpc_rate_limits');
  updated := replace(updated, 'if p_action = ''put_household_state'' then select * into bucket', 'select * into bucket');
  updated := replace(updated, 'for update nowait; else select * into bucket from public.household_rpc_rate_limits where user_id = caller and action = p_action for update; end if;', 'for update;');
  if updated ~* 'for update nowait;' then raise exception 'Unexpected rate limiter definition'; end if;
  if updated <> definition then execute updated; end if;
end
$rollback$;
