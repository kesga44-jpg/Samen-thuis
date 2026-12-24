create or replace function public.finance_confirm_distribution(
  p_household uuid, p_month text, p_expected_revision integer, p_share_bp integer,
  p_input_hash text, p_snapshot jsonb, p_reason text default '')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  latest public.finance_distributions;
  member_count integer; confirmed_count integer;
  expected_total bigint := 0; lines_total bigint := 0; remainder bigint;
  m record; line jsonb; incomes jsonb := '{}'::jsonb; next_revision integer;
begin
  if auth.uid() is null or not public.is_household_member(p_household) then
    raise exception 'Geen toegang tot dit huishouden' using errcode = '42501';
  end if;
  if p_month is null or p_month !~ '^\d{4}-(0[1-9]|1[0-2])$' or p_share_bp is null or p_share_bp < 0 or p_share_bp > 10000
     or p_input_hash is null or char_length(p_input_hash) not between 1 and 80 or p_expected_revision is null or p_expected_revision < 0
     or p_snapshot is null or jsonb_typeof(p_snapshot) <> 'object' or octet_length(p_snapshot::text) > 200000 then
    raise exception 'Ongeldige gegevens' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext(p_household::text));
  perform pg_advisory_xact_lock(hashtext(p_household::text || p_month));
  if not exists (select 1 from public.household_members where household_id = p_household and user_id = auth.uid() and finance_participant) then
    raise exception 'Alleen financiële deelnemers mogen de verdeling bevestigen' using errcode = '42501';
  end if;
  select * into latest from public.finance_distributions
    where household_id = p_household and month = p_month order by revision desc limit 1;
  if found and latest.input_hash = p_input_hash then
    return jsonb_build_object('revision', latest.revision, 'duplicate', true);
  end if;
  if coalesce(latest.revision, 0) <> p_expected_revision then raise exception 'Versieconflict' using errcode = '40001'; end if;
  if latest.revision is not null and char_length(btrim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Geef een reden voor de correctie' using errcode = '22023';
  end if;

  select count(*) into member_count from public.household_members where household_id = p_household and finance_participant;
  select count(*) into confirmed_count from public.household_members hm
    join public.finance_income_months f on f.household_id = hm.household_id and f.user_id = hm.user_id and f.month = p_month
    where hm.household_id = p_household and hm.finance_participant and f.confirmed_at is not null;
  if member_count not between 2 and 5 or confirmed_count <> member_count then
    raise exception 'Alle inkomens van financiële deelnemers moeten eerst zijn ingevoerd en bevestigd' using errcode = '22023';
  end if;

  for m in select f.user_id, f.net_cents from public.finance_income_months f
    join public.household_members hm on hm.household_id = f.household_id and hm.user_id = f.user_id
    where f.household_id = p_household and f.month = p_month and hm.finance_participant loop
    expected_total := expected_total + round(m.net_cents::numeric * p_share_bp / 10000)::bigint;
    if (p_snapshot -> 'contributions' ->> m.user_id::text) is distinct from round(m.net_cents::numeric * p_share_bp / 10000)::bigint::text then
      raise exception 'De bijdragen komen niet overeen met het gezamenlijke percentage' using errcode = '22023';
    end if;
    incomes := incomes || jsonb_build_object(m.user_id::text, m.net_cents);
  end loop;
  if (p_snapshot ->> 'totalContributionCents') is distinct from expected_total::text then
    raise exception 'Het totaal van de bijdragen klopt niet' using errcode = '22023';
  end if;

  if jsonb_typeof(p_snapshot -> 'lines') <> 'array' or jsonb_typeof(p_snapshot -> 'remainder') <> 'object' then
    raise exception 'Ongeldige verdeling' using errcode = '22023';
  end if;
  for line in select * from jsonb_array_elements(p_snapshot -> 'lines') loop
    if (line ->> 'cents') is null or (line ->> 'cents') !~ '^\d{1,12}$' then raise exception 'Ongeldige verdeling' using errcode = '22023'; end if;
    lines_total := lines_total + (line ->> 'cents')::bigint;
  end loop;
  if (p_snapshot -> 'remainder' ->> 'cents') is null then raise exception 'Ongeldige verdeling' using errcode = '22023'; end if;
  if (p_snapshot -> 'remainder' ->> 'cents') !~ '^\d{1,12}$' then
    raise exception 'Tekort: de definitieve verdeling is geblokkeerd' using errcode = '22023';
  end if;
  remainder := (p_snapshot -> 'remainder' ->> 'cents')::bigint;
  if lines_total + remainder <> expected_total then
    raise exception 'Tekort of afwijking: de vaste allocaties en het restbedrag sluiten niet op de bijdragen' using errcode = '22023';
  end if;

  next_revision := coalesce(latest.revision, 0) + 1;
  begin
    insert into public.finance_distributions (household_id, month, revision, kind, share_bp, input_hash, incomes, snapshot, reason, confirmed_by)
      values (p_household, p_month, next_revision, case when next_revision = 1 then 'original' else 'correction' end,
              p_share_bp, p_input_hash, incomes, p_snapshot, left(coalesce(p_reason, ''), 240), auth.uid());
  exception when unique_violation then
    raise exception 'Versieconflict' using errcode = '40001';
  end;
  return jsonb_build_object('revision', next_revision, 'duplicate', false);
end $$;

