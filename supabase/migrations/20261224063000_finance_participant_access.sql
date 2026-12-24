-- Restrict dedicated income records to financial participants.
create or replace function public.is_finance_participant(p_household uuid)
returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.household_members where household_id=p_household and user_id=auth.uid() and finance_participant);
$$;
revoke all on function public.is_finance_participant(uuid) from public, anon;
grant execute on function public.is_finance_participant(uuid) to authenticated;

drop policy if exists "members read finance incomes" on public.finance_income_months;
create policy "members read finance incomes" on public.finance_income_months for select to authenticated using (public.is_finance_participant(household_id));
drop policy if exists "members read finance income history" on public.finance_income_history;
create policy "members read finance income history" on public.finance_income_history for select to authenticated using (public.is_finance_participant(household_id));
drop policy if exists "members read finance distributions" on public.finance_distributions;
create policy "members read finance distributions" on public.finance_distributions for select to authenticated using (public.is_finance_participant(household_id));

-- Preserve current function definitions and grants while narrowing income mutation authorization.
do $migration$
declare signature text; definition text; updated text;
begin
  foreach signature in array array['public.finance_set_income(uuid,text,bigint)','public.finance_confirm_income(uuid,text,bigint)'] loop
    select pg_get_functiondef(signature::regprocedure) into definition;
    updated := replace(definition, 'public.is_household_member(p_household)', 'public.is_finance_participant(p_household)');
    if updated = definition and position('public.is_finance_participant(p_household)' in definition)=0 then
      raise exception 'Unexpected income function definition: %', signature;
    end if;
    execute updated;
  end loop;
end
$migration$;
