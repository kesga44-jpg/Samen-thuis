do $rollback$
declare definition text; updated text;
begin
  select pg_get_functiondef('public.consume_household_rpc_rate_limit(text)'::regprocedure) into definition;
  updated := regexp_replace(definition, 'for update nowait;', 'for update;', 'i');
  if updated <> definition then execute updated; end if;
end
$rollback$;
