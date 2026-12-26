// Draait de echte SQL-bestanden op een LOKALE tijdelijke PostgreSQL met nagebootste Supabase-rollen/auth.
// Bewijst SQL-logica (RLS, RPC's, limiet, versies) lokaal; bewijst NIET dat live Supabase hetzelfde doet.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), cp = require('node:child_process');
const candidates = ['/usr/lib/postgresql/16/bin', '/usr/lib/postgresql/15/bin', '/usr/lib/postgresql/14/bin'];
const BIN = process.env.PG_BIN ? path.resolve(process.env.PG_BIN) : candidates.find(d => fs.existsSync(d + '/initdb'));
const skip = !process.env.PG_BIN && !BIN ? 'PostgreSQL niet beschikbaar: SQL-semantiektests overgeslagen' : false;
const root = __dirname + '/supabase/';
const A = '00000000-0000-4000-8000-00000000000a', B = '00000000-0000-4000-8000-00000000000b', C = '00000000-0000-4000-8000-00000000000c', D = '00000000-0000-4000-8000-00000000000d';
const E = '00000000-0000-4000-8000-00000000000e', F = '00000000-0000-4000-8000-00000000000f', G = '00000000-0000-4000-8000-000000000010', H = '00000000-0000-4000-8000-000000000011';
let dir, port = 54000 + Math.floor(Math.random() * 900);
const run = (args, o = {}) => cp.spawnSync(BIN + '/' + args[0], args.slice(1), { encoding: 'utf8', ...o });
function psql(sql, user) {
  const pre = user !== undefined ? `set role authenticated; set request.jwt.claim.sub = '${user}';\n` : '';
  const r = run(['psql', '-h', dir, '-p', String(port), '-U', 'postgres', '-d', 'app', '-v', 'ON_ERROR_STOP=1', '-qAt', '-c', pre + sql]);
  return { ok: r.status === 0, out: (r.stdout || '').trim(), err: (r.stderr || '').trim() };
}
function psqlOwner(sql, user) {
  const pre = `set role migration_owner; set request.jwt.claim.sub = '${user}';\n`;
  const r = run(['psql', '-h', dir, '-p', String(port), '-U', 'postgres', '-d', 'app', '-v', 'ON_ERROR_STOP=1', '-qAt', '-c', pre + sql]);
  return { ok: r.status === 0, out: (r.stdout || '').trim(), err: (r.stderr || '').trim() };
}
function psqlAsync(sql, user) {
  const pre = user !== undefined ? `set role authenticated; set request.jwt.claim.sub = '${user}';\n` : '';
  return new Promise(resolve => {
    const child = cp.spawn(BIN + '/psql', [
      '-h', dir, '-p', String(port), '-U', 'postgres', '-d', 'app',
      '-v', 'ON_ERROR_STOP=1', '-qAt', '-c', pre + sql
    ]);
    let out = '', err = '';
    child.stdout.on('data', chunk => { out += chunk; });
    child.stderr.on('data', chunk => { err += chunk; });
    child.on('close', status => resolve({ ok: status === 0, out: out.trim(), err: err.trim() }));
  });
}
const file = f => {
  const asOwner = f.endsWith('/test-support/stub_supabase.sql') ? '' : 'set role migration_owner;\n';
  const sql = asOwner + fs.readFileSync(f, 'utf8');
  const r = run(['psql', '-h', dir, '-p', String(port), '-U', 'postgres', '-d', 'app', '-v', 'ON_ERROR_STOP=1', '-q', '-c', sql]);
  return { ok: r.status === 0, err: r.stderr };
};
const ok = (r, m) => assert.ok(r.ok, (m || '') + ' ' + r.err);
const bad = (r, re) => { assert.ok(!r.ok, 'had moeten falen'); if (re) assert.match(r.err, re); };

test.before(() => {
  if (process.env.PG_BIN) assert.ok(fs.existsSync(path.join(BIN, 'initdb')), `PG_BIN bevat geen initdb: ${BIN}`);
  if (skip) return;
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stpg-'));
  let r = run(['initdb', '-D', dir + '/d', '-U', 'postgres', '--auth=trust']); assert.equal(r.status, 0, r.stderr);
  r = run(['pg_ctl', '-D', dir + '/d', '-o', `-p ${port} -k ${dir} -c listen_addresses=''`, '-l', dir + '/log', '-w', 'start']); assert.equal(r.status, 0, r.stderr);
  r = run(['createdb', '-h', dir, '-p', String(port), '-U', 'postgres', 'app']); assert.equal(r.status, 0, r.stderr);
  ok(file(root + 'test-support/stub_supabase.sql'));
  ok(file(__dirname + '/supabase/schema.sql'), 'household_data');
  ok(psql(`grant select, insert, update on public.household_data to anon`), 'legacy R1-rechten zijn expliciet');
  for (const f of fs.readdirSync(root + 'migrations').filter(n => n.endsWith('.sql') && !n.includes('rollback')).sort()) ok(file(root + 'migrations/' + f), f);
  ok(psql(`insert into auth.users values ('${A}'),('${B}'),('${C}'),('${D}'),('${E}'),('${F}'),('${G}'),('${H}');`));
});
test.after(() => { if (!skip && dir) run(['pg_ctl', '-D', dir + '/d', '-m', 'immediate', 'stop']); });

let hhAB, hhC, hhDamaged, code;
test('twee accounts in één huishouden; vreemd huishouden is onzichtbaar en onbeschrijfbaar', { skip }, () => {
  let r = psql(`select id||'|'||join_code from create_household('AB')`, A); ok(r); [hhAB, code] = r.out.split('|');
  assert.equal(psql(`select public.join_household('${code}') is not null`, B).out, 't');
  ok(psql(`select set_finance_participation('${hhAB}','${A}',true)`, A));
  ok(psql(`select set_finance_participation('${hhAB}','${B}',true)`, A));
  bad(psql(`select set_finance_participation('${hhAB}','${A}',false)`, B), /Geen toegang/);
  r = psql(`select id from create_household('C')`, C); ok(r); hhC = r.out.split('\n')[0];
  r = psql(`select id from create_household('Damaged')`, A); ok(r); hhDamaged = r.out.split('\n')[0];
  assert.equal(psql(`select count(*) from household_members where household_id='${hhAB}'`, A).out, '2');
  assert.equal(psql(`select count(*) from household_members where household_id='${hhAB}'`, C).out, '0');
  ok(psql(`select put_household_state('${hhAB}','tasks','{"x":1}'::jsonb,0)`, A));
  assert.equal(psql(`select count(*) from household_state where household_id='${hhAB}'`, B).out, '1');
  assert.equal(psql(`select count(*) from household_state`, C).out, '0');
  bad(psql(`select put_household_state('${hhAB}','tasks','{}'::jsonb,1)`, C), /Geen toegang/);
  bad(psql(`select import_legacy_household_data('${hhAB}','${'a'.repeat(64)}')`, C), /permission denied/);
  assert.equal(psql(`select has_function_privilege('authenticated','public.import_legacy_household_data(uuid,text)','EXECUTE')`).out, 'f');
  bad(psql(`insert into household_state(household_id,section,payload) values ('${hhC}','x','{}')`, C), /permission denied/);
  bad(psql(`update household_state set payload='{}'`, A), /permission denied/);
  bad(psql(`delete from household_state`, A), /permission denied/);
});
test('migratiestub laat alleen expliciete privileges toe en gebruikt een niet-superuser-eigenaar', { skip }, () => {
  assert.equal(psql(`select rolsuper from pg_roles where rolname='migration_owner'`).out, 'f');
  assert.equal(psql(`select rolbypassrls from pg_roles where rolname='migration_owner'`).out, 't');
  assert.equal(psql(`select rolbypassrls from pg_roles where rolname='service_role'`).out, 't');
  for (const privilege of ['DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) {
    assert.equal(psql(`select has_table_privilege('authenticated','public.personal_preferences','${privilege}')`).out, 'f', privilege);
  }
  for (const privilege of ['SELECT', 'INSERT', 'UPDATE']) {
    assert.equal(psql(`select has_table_privilege('authenticated','public.personal_preferences','${privilege}')`).out, 't', privilege);
  }
  assert.equal(psql(`select has_table_privilege('anon','public.household_data','SELECT')`).out, 't');
  assert.equal(psql(`select has_table_privilege('anon','public.household_data','TRUNCATE')`).out, 'f');
  assert.equal(psql(`select count(*) from pg_default_acl d cross join lateral aclexplode(d.defaclacl) a where d.defaclrole='migration_owner'::regrole and d.defaclnamespace='public'::regnamespace and a.grantee in ('anon'::regrole,'authenticated'::regrole,0)`).out, '0');
  assert.equal(psql(`select relrowsecurity and not relforcerowsecurity from pg_class where oid='public.personal_preferences'::regclass`).out, 't');
  for (const table of ['households', 'household_members', 'chalkboard_messages', 'household_state', 'household_legacy_imports', 'personal_preferences', 'finance_income_months', 'finance_income_history', 'finance_distributions', 'household_rpc_rate_limit_config', 'household_rpc_rate_limits']) {
    for (const role of ['anon', 'authenticated']) {
      for (const privilege of ['TRUNCATE', 'REFERENCES', 'TRIGGER']) {
        assert.equal(psql(`select has_table_privilege('${role}','public.${table}','${privilege}')`).out, 'f', `${role} ${privilege} ${table}`);
      }
    }
  }
  assert.equal(psql(`select has_table_privilege('anon','public.household_data','DELETE')`).out, 'f');
  assert.equal(psql(`select has_table_privilege('authenticated','public.personal_preferences','DELETE')`).out, 'f');
  assert.equal(psql(`select has_column_privilege('authenticated','public.household_state','payload','UPDATE')`).out, 'f');
  assert.equal(psql(`select has_column_privilege('anon','public.household_data','payload','SELECT')`).out, 't');
  assert.equal(psql(`select has_sequence_privilege('anon', c.oid, 'USAGE') from pg_class c where c.relkind='S' and c.relnamespace='public'::regnamespace limit 1`).out, 'f');
  assert.equal(psql(`select has_function_privilege('authenticated','public.consume_household_rpc_rate_limit(text)','EXECUTE')`).out, 'f');
  assert.equal(psql(`select has_function_privilege('authenticated','public.cleanup_household_rpc_rate_limits(integer)','EXECUTE')`).out, 'f');
  assert.equal(psql(`select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.prosecdef and not coalesce(p.proconfig, '{}') @> array['search_path=""']`).out, '0');
  assert.equal(psql(`select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where n.nspname='public' and a.grantee=0 and a.privilege_type='EXECUTE'`).out, '0');
  assert.equal(psql(`select pg_has_role('authenticated','service_role','USAGE')`).out, 'f');
});
test('default privileges gelden ook voor nieuwe tabellen en functies', { skip }, () => {
  ok(psql(`
    set role migration_owner;
    create table public._migration_default_table_probe (id integer);
    create function public._migration_default_function_probe() returns integer language sql as $$ select 1 $$;
    reset role;
  `));
  assert.equal(psql(`select has_table_privilege('anon','public._migration_default_table_probe','SELECT')`).out, 'f');
  assert.equal(psql(`select has_table_privilege('authenticated','public._migration_default_table_probe','TRUNCATE')`).out, 'f');
  assert.equal(psql(`select has_function_privilege('anon','public._migration_default_function_probe()','EXECUTE')`).out, 'f');
  assert.equal(psql(`select has_function_privilege('authenticated','public._migration_default_function_probe()','EXECUTE')`).out, 'f');
  assert.equal(psql(`select count(*) from pg_proc p cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where p.oid='public._migration_default_function_probe()'::regprocedure and a.grantee=0 and a.privilege_type='EXECUTE'`).out, '0');
  ok(psql(`drop function public._migration_default_function_probe(); drop table public._migration_default_table_probe;`));
});
test('niet-aangemeld (zonder uid) krijgt geen toegang', { skip }, () => {
  bad(psql(`select put_household_state('${hhAB}','tasks','{}'::jsonb,1)`, ''), /Geen toegang/);
  const r = run(['psql', '-h', dir, '-p', String(port), '-U', 'postgres', '-d', 'app', '-At', '-c', `set role anon; select * from household_state`]);
  assert.notEqual(r.status, 0); assert.match(r.stderr, /permission denied/);
});
test('versiecontrole: verouderde versie wordt geweigerd, ander onderdeel blijft ongemoeid', { skip }, () => {
  ok(psql(`select put_household_state('${hhAB}','notes','{"n":1}'::jsonb,0)`, A));
  assert.equal(psql(`select put_household_state('${hhAB}','tasks','{"x":2}'::jsonb,1)`, A).out, '2');
  bad(psql(`select put_household_state('${hhAB}','tasks','{"x":3}'::jsonb,1)`, B), /Versieconflict/);
  bad(psql(`select put_household_state('${hhAB}','newsec','{}'::jsonb,5)`, B), /Versieconflict/);
  assert.equal(psql(`select payload->>'x' from household_state where section='tasks' and household_id='${hhAB}'`, B).out, '2');
  assert.equal(psql(`select version from household_state where section='notes' and household_id='${hhAB}'`, B).out, '1');
});
test('gereserveerde/ongeldige onderdeelnamen en te grote payloads worden geweigerd', { skip }, () => {
  for (const s of ['settings', 'meta', 'legacy_full', '__proto__', 'a b', '']) bad(psql(`select put_household_state('${hhAB}','${s}','{}'::jsonb,0)`, A), /Ongeldig onderdeel/);
  bad(psql(`select put_household_state('${hhAB}','big',jsonb_build_object('a',repeat('x',8100000)),0)`, A), /Ongeldige gegevens/);
});
test('PR E weigert nieuwe SportCoach-writes en laat bestaande rows ongemoeid', { skip }, () => {
  const legacySport = `insert into household_state(household_id,section,payload) values ('${hhAB}','sportCoach','{"old":true}')`;
  ok(psql(`set session_replication_role = replica; ${legacySport}; set session_replication_role = origin;`));
  assert.equal(psql(`select payload->>'old' from household_state where household_id='${hhAB}' and section='sportCoach'`, B).out, 'true');
  bad(psql(`select put_household_state('${hhAB}','sportCoach','{"new":true}'::jsonb,1)`, A), /SportCoach is local-only/);
  bad(psqlOwner(`update public.household_state set payload='{"changed":true}' where household_id='${hhAB}' and section='sportCoach'`, A), /SportCoach is local-only/);
  assert.equal(psql(`select payload->>'old' from household_state where household_id='${hhAB}' and section='sportCoach'`, B).out, 'true');
  assert.equal(psql(`select count(*) from household_state where household_id='${hhAB}' and section='sportCoach'`, A).out, '1');
});
test('five members, sixth rejected, concurrent joins and household isolation', { skip }, async () => {
  const users = Array.from({length: 7}, (_, i) => '99999999-0000-4000-8000-' + String(i+1).padStart(12,'0'));
  ok(psql('insert into auth.users values ' + users.map(u => "('" + u + "')").join(',')));
  const owner = psql(`select id||'|'||join_code from create_household('Five-member test')`, users[0]); ok(owner);
  const [hid, invite] = owner.out.split('|');
  const results = await Promise.all(users.slice(1,6).map(u => psqlAsync(`select public.join_household('${invite}') is not null`, u)));
  assert.equal(results.filter(r => r.ok && r.out === 't').length, 4, JSON.stringify(results));
  assert.equal(psql(`select count(*) from household_members where household_id='${hid}'`, users[0]).out, '5');
  const member = users.slice(1,6).find((u,i) => results[i].out === 't');
  assert.equal(psql(`select count(*) from household_members where household_id='${hid}' and finance_participant`, users[0]).out, '0');
  ok(psql(`select set_finance_participation('${hid}','${users[0]}',true)`, users[0]));
  ok(psql(`select set_finance_participation('${hid}','${member}',true)`, users[0]));
  assert.equal(psql(`select count(*) from household_members where household_id='${hid}' and finance_participant`, users[0]).out, '2');
  bad(psql(`select set_finance_participation('${hid}','${users[0]}',false)`, member), /Geen toegang/);
  assert.equal(psql(`select public.join_household('${invite}') is not null`, member).out, 't');
  assert.equal(psql(`select public.join_household('${invite}') is not null`, users[6]).out, 'f');
  ok(psql(`select put_household_state('${hid}','tasks','{"test":true}'::jsonb,0)`, member));
  assert.equal(psql(`select count(*) from household_state where household_id='${hid}'`, users[0]).out, '1');
  assert.equal(psql(`select count(*) from household_state where household_id='${hid}'`, users[6]).out, '0');
});
test('create- en join-limieten zijn per gebruiker; ongeldige join-pogingen delen dezelfde bucket', { skip }, () => {
  const created = [];
  for (let i = 1; i <= 3; i++) {
    const r = psql(`select id||'|'||join_code from create_household('Limit-E-${i}')`, E);
    ok(r);
    created.push(r.out.split('|'));
  }
  bad(psql(`select create_household('Limit-E-blocked')`, E), /Te veel aanvragen/);
  const other = psql(`select id||'|'||join_code from create_household('Limit-F')`, F);
  ok(other, 'een andere gebruiker wordt niet beperkt');

  for (let i = 0; i < 5; i++) {
    assert.equal(psql(`select public.join_household('NOT-A-CODE') is not null`, E).out, 'f');
  }
  assert.equal(psql(`select public.join_household('${other.out.split('|')[1]}') is not null`, E).out, 'f');
  assert.equal(psql(`select count(*) from household_members where household_id='${other.out.split('|')[0]}'`).out, '1');
  assert.equal(psql(`select public.join_household('${other.out.split('|')[1]}') is not null`, G).out, 't');
  assert.equal(psql(`select count(*) from household_members where household_id='${other.out.split('|')[0]}'`).out, '2');

  assert.equal(psql(`select count(*) from household_rpc_rate_limits where user_id='${E}' and action='join_household'`).out, '1');
  assert.equal(psql(`select count(*) from household_rpc_rate_limits where user_id='${E}' and action='create_household'`).out, '1');
});
test('gelijktijdige join-RPC-aanroepen uit meerdere sessies delen atomair dezelfde user-bucket', { skip }, async () => {
  const owner = psql(`select id||'|'||join_code from create_household('Concurrent-join')`, F);
  ok(owner);
  const joinCode = owner.out.split('|')[1];
  const attempts = await Promise.all(Array.from({ length: 10 }, () =>
    psqlAsync(`select public.join_household('${joinCode}') is not null`, H)));
  assert.equal(attempts.filter(r => r.ok && r.out === 't').length, 5, JSON.stringify(attempts));
  assert.equal(attempts.filter(r => r.ok && r.out === 'f').length, 5, JSON.stringify(attempts));
  assert.equal(attempts.filter(r => !r.ok).length, 0, JSON.stringify(attempts));
  assert.equal(psql(`select count(*) from household_members where household_id='${owner.out.split('|')[0]}'`).out, '2');
  assert.equal(psql(`select count(*) from household_rpc_rate_limits where user_id='${H}' and action='join_household'`).out, '1');
});
test('legacy-import telt onbekende ids, blokkeert claims na de limiet en houdt registratie compact', { skip }, () => {
  const legacyId = '7'.repeat(64);
  const hid = createdForUser(E, 'Limit-E-1');
  for (let i = 0; i < 5; i++) {
    assert.equal(psqlOwner(`select import_legacy_household_data('${hid}','${'8'.repeat(64)}')`, E).out, 'f');
  }
  ok(psql(`insert into household_data(id,payload) values ('${legacyId}','{"synthetic":true}')`));
  bad(psqlOwner(`select import_legacy_household_data('${hid}','${legacyId}')`, E), /Te veel aanvragen/);
  assert.equal(psql(`select count(*) from household_legacy_imports where legacy_id='${legacyId}'`).out, '0');
  assert.equal(psql(`select count(*) from household_rpc_rate_limits where user_id='${E}' and action='import_legacy_household_data'`).out, '1');
});
test('rate-limitregistraties verlopen veilig en worden in begrensde batches opgeschoond', { skip }, () => {
  ok(psql(`update household_rpc_rate_limits set expires_at=now()-interval '1 second' where user_id='${H}' and action='join_household'`));
  assert.equal(psql(`select cleanup_household_rpc_rate_limits(1)`).out, '1');
  assert.equal(psql(`select count(*) from household_rpc_rate_limits where user_id='${H}' and action='join_household'`).out, '0');
  assert.equal(psql(`select count(*) from household_rpc_rate_limits where user_id='${G}' and action='join_household'`).out, '1');
});
test('put_household_state laat normale sync en herstel toe maar begrenst excessieve succesvolle writes', { skip }, () => {
  const hid = createdForUser(F, 'Limit-F');
  ok(psql(`update household_rpc_rate_limit_config set refill_seconds=1000000 where action='put_household_state'`));
  ok(psql(`select put_household_state('${hid}','sync-baseline','{"v":1}'::jsonb,0)`, F));
  bad(psql(`select put_household_state('${hid}','sync-baseline','{"v":2}'::jsonb,0)`, F), /Versieconflict/);
  for (let i = 0; i < 59; i++) {
    ok(psql(`select put_household_state('${hid}','sync-${i}','{"v":1}'::jsonb,0)`, F));
  }
  bad(psql(`select put_household_state('${hid}','sync-blocked','{"v":1}'::jsonb,0)`, F), /Te veel aanvragen/);
  assert.equal(psql(`select count(*) from household_state where household_id='${hid}' and section like 'sync-%'`, F).out, '60');
  assert.equal(psql(`select version from household_state where household_id='${hid}' and section='sync-baseline'`, F).out, '1');
  ok(psql(`update household_rpc_rate_limit_config set refill_seconds=1 where action='put_household_state'`));
});
function createdForUser(user, name) {
  const result = psql(`select id from households where name='${name}' order by created_at limit 1`, user);
  ok(result, 'verwacht huishouden ontbreekt');
  return result.out;
}
test('gelijktijdige state-writes met dezelfde versie accepteren precies één schrijver', { skip }, async () => {
  ok(psql(`select put_household_state('${hhAB}','race','{"writer":"initial"}'::jsonb,0)`, A));
  const writes = await Promise.all([
    psqlAsync(`select put_household_state('${hhAB}','race','{"writer":"A"}'::jsonb,1)`, A),
    psqlAsync(`select put_household_state('${hhAB}','race','{"writer":"B"}'::jsonb,1)`, B)
  ]);
  assert.equal(writes.filter(r => r.ok).length, 1, JSON.stringify(writes));
  assert.equal(writes.filter(r => !r.ok && /Versieconflict/.test(r.err)).length, 1, JSON.stringify(writes));
  assert.equal(psql(`select version from household_state where household_id='${hhAB}' and section='race'`, A).out, '2');
});
test('legacy-import: kopieert, nooit dubbel, nooit overschrijven, één huishouden per oude rij', { skip }, () => {
  const lid = 'b'.repeat(64);
  const foreign = 'd'.repeat(64), damaged = 'e'.repeat(64);
  ok(psql(`insert into household_data(id,payload) values
    ('${lid}','{"v":1}'),
    ('${'c'.repeat(64)}','{"excluded":true}'),
    ('${foreign}','{"v":"foreign"}'),
    ('${damaged}','{"ciphertext":"%%%broken","iv":"not-base64"}')`));
  // Orphaned and explicitly excluded rows stay untouched and unclaimed.
  const orphan = 'f'.repeat(64);
  ok(psql(`insert into household_data(id,payload) values ('${orphan}','{"orphan":true}')`));
  assert.equal(psqlOwner(`select import_legacy_household_data('${hhAB}','kort')`, A).out, 'f');
  assert.equal(psqlOwner(`select import_legacy_household_data('${hhAB}','${'0'.repeat(64)}')`, A).out, 'f'); // onbekend
  assert.equal(psqlOwner(`select import_legacy_household_data('${hhAB}','${lid}')`, A).out, 't');
  ok(psql(`update household_data set payload='{"v":2}' where id='${lid}'`));
  assert.equal(psqlOwner(`select import_legacy_household_data('${hhAB}','${lid}')`, B).out, 'f'); // dubbel
  assert.equal(psql(`select payload->>'v' from household_state where section='legacy_full' and household_id='${hhAB}'`, A).out, '1');
  assert.equal(psqlOwner(`select import_legacy_household_data('${hhC}','${foreign}')`, C).out, 't');
  assert.equal(psqlOwner(`select import_legacy_household_data('${hhAB}','${foreign}')`, A).out, 'f');
  assert.equal(psql(`select payload->>'v' from household_data where id='${lid}'`).out, '2', 'oude rij onaangetast');
  bad(psql(`select count(*) from household_data`, A), /permission denied/);
  assert.equal(psqlOwner(`select import_legacy_household_data('${hhDamaged}','${damaged}')`, A).out, 't');
  assert.equal(psql(`select payload->>'ciphertext' from household_state where section='legacy_full' and household_id='${hhDamaged}'`, A).out, '%%%broken');
  assert.equal(psql(`select count(*) from household_legacy_imports where legacy_id in ('${orphan}','${'c'.repeat(64)}')`).out, '0');
});
test('import faalt expliciet wanneer de seed-table ontbreekt', { skip }, () => {
  const missing = psql(`select id from create_household('MissingSeed')`, D);
  ok(missing);
  const sql = `
    begin;
    alter table public.household_data rename to household_data_temporarily_unavailable;
    do $$
    begin
      begin
        perform public.import_legacy_household_data('${missing.out}', '${'0'.repeat(64)}');
        raise exception 'import had moeten falen';
      exception when undefined_table then null;
      end;
    end $$;
    rollback;
  `;
  ok(psqlOwner(sql, D), 'import zonder seeded legacy table hoort 42P01 te geven');
});
test('rate-limit contention fails fast without losing writes or bypassing membership', { skip }, async () => {
  ok(psql(`select put_household_state('${hhAB}','lock-baseline','{}'::jsonb,0)`, A));
  assert.equal(psql(`select count(*) from public.household_rpc_rate_limits where user_id='${A}' and action='put_household_state'`).out,'1','bucket exists');
  assert.match(psql("select pg_get_functiondef('public.consume_household_rpc_rate_limit(text)'::regprocedure)").out,/for update nowait/i);
  const holder = psqlAsync(`begin; select user_id from public.household_rpc_rate_limits where user_id='${A}' and action='put_household_state' for update; select pg_sleep(2); commit;`);
  try {
    let locked = false;
    for (let i=0;i<30;i++) {
      if (psql("select exists(select 1 from pg_stat_activity where wait_event='PgSleep' and query like '%household_rpc_rate_limits%for update%' )").out === 't') { locked=true; break; }
      await new Promise(r=>setTimeout(r,40));
    }
    assert.ok(locked,'holder acquired bucket lock');
    bad(psql(`select user_id from public.household_rpc_rate_limits where user_id='${A}' and action='put_household_state' for update nowait`),/could not obtain lock on row/);
    bad(psql(`set request.jwt.claim.sub='${A}'; select public.consume_household_rpc_rate_limit('put_household_state')`),/could not obtain lock on row/);
    assert.match(psql("select pg_get_functiondef('public.put_household_state(uuid,text,jsonb,bigint)'::regprocedure)").out,/consume_household_rpc_rate_limit/,'write RPC actually uses limiter');
    const blocked = await psqlAsync(`select put_household_state('${hhAB}','lock-retry','{}'::jsonb,0)`, A);
    assert.ok(!blocked.ok, 'unexpected success: '+JSON.stringify(blocked));
    bad(blocked,/could not obtain lock on row|lock timeout/);
    ok(psql(`select put_household_state('${hhAB}','lock-other','{}'::jsonb,0)`, B));
    bad(psql(`select put_household_state('${hhAB}','lock-retry','{}'::jsonb,0)`, C),/Geen toegang/);
  } finally { ok(await holder); }
  assert.equal(psql(`select count(*) from household_state where household_id='${hhAB}' and section='lock-retry'`, A).out,'0');
  assert.equal(psql(`select put_household_state('${hhAB}','lock-retry','{}'::jsonb,0)`, A).out,'1');
});

test('rate limiter migration rollback and reapply preserve original definition', { skip }, () => {
  const definition = "select pg_get_functiondef('public.consume_household_rpc_rate_limit(text)'::regprocedure)";
  const hardened = psql(definition).out;
  ok(file(root + 'rollbacks/20261223210000_rate_limit_fail_fast.rollback.sql'));
  assert.doesNotMatch(psql(definition).out,/for update nowait/i);
  ok(file(root + 'migrations/20261223210000_rate_limit_fail_fast.sql'));
  assert.equal(psql(definition).out,hardened);
  ok(file(root + 'migrations/20261223210000_rate_limit_fail_fast.sql'));
  assert.equal(psql(definition).out,hardened);
});

test('rollback-bestand verwijdert alleen de nieuwe objecten en laat household_data intact', { skip }, () => {
  const legacyRows = psql(`select count(*) from household_data`).out;
  ok(file(root + 'rollbacks/20261014000000_household_state_sync.rollback.sql'));
  assert.equal(psql(`select to_regclass('public.household_state') is null`).out, 't');
  assert.equal(psql(`select count(*) from household_data`).out, legacyRows);
  assert.equal(psql(`select to_regclass('public.household_members') is not null`).out, 't');
  ok(file(root + 'migrations/20261014000000_household_state_sync.sql'), 'opnieuw toepassen na rollback');
});

// ---- Financieel systeem (20261104) ----
const snap = (contribs, lines, remainder) => JSON.stringify({
  contributions: contribs, totalContributionCents: Object.values(contribs).reduce((a, b) => a + b, 0),
  lines, remainder: { id: 'leuke-dingen', cents: remainder }
}).replace(/'/g, "''");
test('financiën: inkomen alleen eigen rij; wijziging laat bevestiging vervallen; ander kan niet bevestigen', { skip }, () => {
  ok(file(root + 'migrations/20261104000000_finance_confirmations.sql'), 'migratie');
  ok(file(root + 'migrations/20261104000000_finance_confirmations.sql'), 'herhaalbaar');
  ok(file(root + 'migrations/20261224063000_finance_participant_access.sql'), 'restore current financial access');
  ok(file(root + 'migrations/20261224062000_finance_distribution_participants.sql'), 'restore current distribution after legacy migration test');
  assert.equal(psql(`select count(*) from household_members where household_id='${hhAB}'`, A).out, '2');
  ok(psql(`select finance_set_income('${hhAB}','2026-11',300000)`, A));
  ok(psql(`select finance_set_income('${hhAB}','2026-11',200000)`, B));
  // B ziet het inkomen van A (transparante verdeling), C (ander huishouden) niet
  assert.equal(psql(`select count(*) from finance_income_months where household_id='${hhAB}'`, B).out, '2');
  assert.equal(psql(`select count(*) from finance_income_months`, C).out, '0');
  bad(psql(`select finance_set_income('${hhAB}','2026-11',5)`, C), /Geen toegang/);
  bad(psql(`insert into finance_income_months(household_id,month,user_id,net_cents,entered_by) values ('${hhAB}','2026-12','${A}',1,'${B}')`, B), /permission denied/);
  bad(psql(`update finance_income_months set net_cents=1`, B), /permission denied/);
  // bevestigen gebeurt altijd voor de eigen rij: B kan het bedrag van A niet bevestigen
  bad(psql(`select finance_confirm_income('${hhAB}','2026-11',300000)`, B), /Versieconflict/);
  assert.equal(psql(`select count(*) from finance_income_months where confirmed_at is not null`, A).out, '0');
  ok(psql(`select finance_confirm_income('${hhAB}','2026-11',300000)`, A));
  assert.equal(psql(`select confirmed_by='${A}' from finance_income_months where user_id='${A}'`, A).out, 't');
  ok(psql(`select finance_set_income('${hhAB}','2026-11',310000)`, A));
  assert.equal(psql(`select confirmed_at is null from finance_income_months where user_id='${A}'`, A).out, 't');
  bad(psql(`select finance_confirm_income('${hhAB}','2026-11',300000)`, A), /Versieconflict/);
  ok(psql(`select finance_confirm_income('${hhAB}','2026-11',310000)`, A));
  assert.equal(psql(`select count(*) from finance_income_history where user_id='${A}'`, A).out, '4');
  bad(psql(`update finance_income_history set net_cents=1`, A), /permission denied/);
});
test('financiën: verdeling pas na beide bevestigingen, exact één keer, tekort geblokkeerd, correcties als nieuwe revisie', { skip }, () => {
  const confirm = (user, expected, hash, s, reason = '') =>
    psql(`select finance_confirm_distribution('${hhAB}','2026-11',${expected},7500,'${hash}','${s}'::jsonb,'${reason}')`, user);
  // totaal = 75% van 310000 + 75% van 200000 = 232500 + 150000 = 382500
  const good = snap({ [A]: 232500, [B]: 150000 }, [{ id: 'pot:a', cents: 100000 }], 282500);
  bad(confirm(A, 0, 'h1', good), /Alle inkomens/);
  ok(psql(`select finance_confirm_income('${hhAB}','2026-11',200000)`, B));
  bad(confirm(C, 0, 'h1', good), /Geen toegang/);
  bad(confirm(A, 0, 'h1', snap({ [A]: 300000, [B]: 150000 }, [], 450000)), /percentage/);
  const short = snap({ [A]: 232500, [B]: 150000 }, [{ id: 'x', cents: 400000 }], 0);
  bad(confirm(A, 0, 'h1', short), /sluiten niet/);
  bad(confirm(A, 0, 'h1', snap({ [A]: 232500, [B]: 150000 }, [{ id: 'x', cents: -5 }], 0)), /Ongeldige verdeling/);
  assert.equal(psql(`select count(*) from finance_distributions`, A).out, '0');
  assert.deepEqual(JSON.parse(confirm(A, 0, 'h1', good).out), { revision: 1, duplicate: false });
  // dubbelklik / tweede apparaat / opnieuw laden: zelfde invoer, geen tweede verwerking
  assert.deepEqual(JSON.parse(confirm(A, 0, 'h1', good).out), { revision: 1, duplicate: true });
  assert.deepEqual(JSON.parse(confirm(B, 0, 'h1', good).out), { revision: 1, duplicate: true });
  assert.equal(psql(`select count(*) from finance_distributions`, B).out, '1');
  assert.equal(psql(`select confirmed_by='${A}' and kind='original' from finance_distributions`, B).out, 't');
  // wijziging achteraf = nieuwe revisie met reden, verwachte revisie moet kloppen
  const fix = snap({ [A]: 232500, [B]: 150000 }, [{ id: 'pot:a', cents: 150000 }], 232500);
  bad(confirm(B, 1, 'h2', fix), /reden/);
  bad(confirm(B, 0, 'h2', fix, 'x'), /Versieconflict/);
  assert.deepEqual(JSON.parse(confirm(B, 1, 'h2', fix, 'Potje verhoogd').out), { revision: 2, duplicate: false });
  assert.equal(psql(`select count(*) from finance_distributions`, A).out, '2');
  assert.equal(psql(`select snapshot->'lines'->0->>'cents' from finance_distributions where revision=1`, A).out, '100000');
  bad(psql(`update finance_distributions set share_bp=1`, A), /permission denied/);
  bad(psql(`delete from finance_distributions`, A), /permission denied/);
  bad(psql(`update finance_distributions set share_bp=1`), /onveranderlijk/);
  assert.equal(psql(`select count(*) from finance_distributions`, C).out, '0');
  ok(psql(`select set_finance_participation('${hhAB}','${B}',false)`, A));
  assert.equal(psql(`select count(*) from finance_income_months where household_id='${hhAB}'`, B).out, '0');
  assert.equal(psql(`select count(*) from finance_income_history where household_id='${hhAB}'`, B).out, '0');
  assert.equal(psql(`select count(*) from finance_distributions where household_id='${hhAB}'`, B).out, '0');
  bad(psql(`select finance_set_income('${hhAB}','2026-11',200000)`, B), /Geen toegang/);
  bad(confirm(B, 2, 'h2', fix), /Alleen financiële deelnemers/);
  ok(psql(`select set_finance_participation('${hhAB}','${B}',true)`, A));
  assert.equal(psql(`select count(*) from finance_distributions where household_id='${hhAB}'`, B).out, '2');
});
test('financiën: privé-gegevens in personal_preferences blijven eigen rij; rollback laat gebruikersgegevens staan', { skip }, () => {
  ok(psql(`insert into personal_preferences(user_id, finance_config) values ('${A}', '{"pots":[{"name":"privé"}]}')`, A));
  assert.equal(psql(`select count(*) from personal_preferences where finance_config <> '{}'`, B).out, '0');
  assert.equal(psql(`select finance_config->'pots'->0->>'name' from personal_preferences`, A).out, 'privé');
  ok(file(root + 'rollbacks/20261104000000_finance_confirmations.rollback.sql'), 'rollback');
  assert.equal(psql(`select to_regclass('public.finance_distributions') is null`).out, 't');
  assert.equal(psql(`select count(*) from personal_preferences where finance_config <> '{}'`).out, '1');
  ok(file(root + 'migrations/20261104000000_finance_confirmations.sql'), 'opnieuw toepassen');
  ok(file(root + 'migrations/20261224063000_finance_participant_access.sql'), 'restore current financial access');
  ok(file(root + 'migrations/20261224062000_finance_distribution_participants.sql'), 'restore current distribution after rollback test');
});

// Opdracht 7, punt 1: finance-ui.js slaat finance_config op met PATCH ?user_id=eq.<uid>&updated_at=eq.<gelezen>. PostgREST
// voert dat uit als één UPDATE … WHERE user_id = … AND updated_at = …; hier dezelfde UPDATE onder de echte RLS, met twee
// echte gelijktijdige sessies (de eerste houdt de rij vast). Bewijst de SQL-semantiek lokaal, niet het gedrag van live
// PostgREST/Supabase.
test('finance_config: voorwaardelijke update op updated_at is atomair bij gelijktijdige apparaten; ander account kan niets', { skip }, async () => {
  ok(psql(`insert into personal_preferences(user_id, finance_config) values ('${E}', '{"pots":[]}')`, E));
  const t0 = psql(`select to_json(updated_at)#>>'{}' from personal_preferences where user_id='${E}'`, E).out;
  const update = (label, ts) => `with u as (update personal_preferences set finance_config='{"pots":["${label}"]}', updated_at='${ts}' where user_id='${E}' and updated_at='${t0}' returning 1) select count(*) from u`;
  const first = psqlAsync(`begin; ${update('apparaat-1', '2030-01-01T00:00:00.001Z')}; select pg_sleep(1.2); commit;`, E);
  await new Promise(r => setTimeout(r, 400));
  const second = await psqlAsync(`${update('apparaat-2', '2030-01-01T00:00:00.002Z')};`, E);
  const one = await first;
  ok(one, 'sessie 1'); ok(second, 'sessie 2');
  assert.equal(one.out.split('\n')[0], '1', 'eerste schrijver wint');
  assert.equal(second.out, '0', 'tweede schrijver met dezelfde oorspronkelijke updated_at krijgt 0 rijen (conflict, niets overschreven)');
  assert.equal(psql(`select finance_config->'pots'->>0 from personal_preferences where user_id='${E}'`, E).out, 'apparaat-1');
  // Ander account (F) met het juiste versiekenmerk: RLS laat de rij niet zien en niet bijwerken.
  const t1 = psql(`select to_json(updated_at)#>>'{}' from personal_preferences where user_id='${E}'`, E).out;
  assert.equal(psql(`with u as (update personal_preferences set finance_config='{"pots":["F"]}' where user_id='${E}' and updated_at='${t1}' returning 1) select count(*) from u`, F).out, '0');
  assert.equal(psql(`select count(*) from personal_preferences where user_id='${E}'`, F).out, '0');
  assert.equal(psql(`select finance_config->'pots'->>0 from personal_preferences where user_id='${E}'`, E).out, 'apparaat-1');
});

// Restrisico van de OUDE route (voorwaardelijke PATCH op updated_at, terugval zolang 20261124 niet is toegepast): een
// gelijk teruggeschreven updated_at (ABA) laat een verouderde update slagen. De nieuwe route (save_finance_config met
// finance_revision, tests hieronder) heeft dit probleem niet.
test('restrisico: gelijk teruggeschreven updated_at (ABA) laat een verouderde voorwaardelijke update slagen', { skip }, () => {
  const t = psql(`select to_json(updated_at)#>>'{}' from personal_preferences where user_id='${E}'`, E).out;
  ok(psql(`update personal_preferences set finance_config='{"pots":["nieuw"]}', updated_at='${t}' where user_id='${E}' and updated_at='${t}'`, E));
  assert.equal(psql(`with u as (update personal_preferences set finance_config='{"pots":["verouderd"]}', updated_at=now() where user_id='${E}' and updated_at='${t}' returning 1) select count(*) from u`, E).out, '1');
});

// ---- 20261124000000_finance_config_revision: serverrevisie voor finance_config (echte PostgreSQL, echte RLS) ----
const K = '0000000k-0000-4000-8000-00000000000k'.replace(/k/g, 'a'), L = '0000000b-0000-4000-8000-0000000000bb';
const save = (rev, label) => `select coalesce((select out_revision::text from public.save_finance_config(${rev}, '{"pots":["${label}"]}'::jsonb)), 'conflict')`;
test('save_finance_config: aanmaken, gelijktijdige apparaten met dezelfde revisie → precies één schrijver', { skip }, async () => {
  ok(psql(`insert into auth.users values ('${K}'),('${L}') on conflict do nothing`));
  assert.equal(psql(save(0, 'eerste'), K).out, '1', 'nog geen rij: aangemaakt met revisie 1');
  assert.equal(psql(save(0, 'nogmaals-nul'), K).out, 'conflict', 'rij bestaat al: revisie 0 is verouderd');
  const first = psqlAsync(`begin; ${save(1, 'apparaat-1')}; select pg_sleep(1.2); commit;`, K);
  await new Promise(r => setTimeout(r, 400));
  const second = await psqlAsync(`${save(1, 'apparaat-2')};`, K);
  const one = await first;
  ok(one); ok(second);
  assert.equal(one.out.split('\n')[0], '2', 'eerste apparaat wint');
  assert.equal(second.out, 'conflict', 'tweede apparaat met dezelfde revisie: conflict, niets overschreven');
  assert.equal(psql(`select finance_config->'pots'->>0 || '|' || finance_revision from personal_preferences where user_id='${K}'`, K).out, 'apparaat-1|2');
});
test('save_finance_config: geen ABA meer, ook niet via de oude PATCH-route of een gelijk teruggeschreven updated_at', { skip }, () => {
  const t = psql(`select to_json(updated_at)#>>'{}' from personal_preferences where user_id='${K}'`, K).out;
  // Oudere client werkt finance_config bij via de oude route en schrijft daarbij dezelfde updated_at terug.
  ok(psql(`update personal_preferences set finance_config='{"pots":["oude-client"]}', updated_at='${t}' where user_id='${K}' and updated_at='${t}'`, K));
  assert.equal(psql(`select finance_revision from personal_preferences where user_id='${K}'`, K).out, '3', 'trigger verhoogt de revisie bij elke wijziging');
  assert.equal(psql(save(2, 'verouderd'), K).out, 'conflict', 'verouderde revisie: geweigerd ondanks gelijke updated_at');
  // De revisie is niet vrij te zetten (ook niet terug naar een oude waarde).
  ok(psql(`update personal_preferences set finance_revision = 1 where user_id='${K}'`, K));
  assert.equal(psql(`select finance_revision from personal_preferences where user_id='${K}'`, K).out, '3');
  ok(psql(`update personal_preferences set ui_config='{"x":1}' where user_id='${K}'`, K));
  assert.equal(psql(`select finance_revision from personal_preferences where user_id='${K}'`, K).out, '3', 'andere voorkeuren: geen revisiewijziging, dus geen onnodig conflict');
  assert.equal(psql(save(3, 'actueel'), K).out, '4');
});
test('save_finance_config: alleen de eigen rij, niet voor anon, alleen een geldig object', { skip }, () => {
  assert.equal(psql(save(0, 'L-eigen'), L).out, '1', 'L maakt de eigen rij');
  assert.equal(psql(`select finance_config->'pots'->>0 from personal_preferences where user_id='${K}'`, K).out, 'actueel', 'L raakt de rij van K niet');
  assert.equal(psql(`select count(*) from personal_preferences where user_id='${K}'`, L).out, '0');
  assert.equal(psql(`select has_function_privilege('anon','public.save_finance_config(bigint,jsonb)','EXECUTE')`).out, 'f');
  assert.equal(psql(`select has_function_privilege('authenticated','public.save_finance_config(bigint,jsonb)','EXECUTE')`).out, 't');
  assert.equal(psql(`select has_function_privilege('authenticated','public.personal_preferences_bump_finance_revision()','EXECUTE')`).out, 'f');
  bad(psql(`select * from public.save_finance_config(1, '[1,2]'::jsonb)`, L), /Ongeldige configuratie/);
  bad(psql(`select * from public.save_finance_config(-1, '{}'::jsonb)`, L), /Ongeldige revisie/);
  bad(psql(`select * from public.save_finance_config(0, '{}'::jsonb)`), /Niet aangemeld/);
});


test('Apple Agenda inbox: only owner can pair/read/revoke, no direct writes or anon access', { skip }, () => {
  const pair='00000000-0000-4000-8000-000000000091', hash='a'.repeat(64), pub='{"kty":"RSA","n":"test","e":"AQAB"}';
  const sql=`select public.pair_apple_agenda('${hhAB}','${pair}','${hash}','${pub}'::jsonb)`;
  bad(psql(sql,C),/Geen toegang/);
  ok(psql(sql,A));
  assert.equal(psql(`select pairing_id from public.apple_agenda_inbox where household_id='${hhAB}'`,A).out,pair);
  assert.equal(psql(`select count(pairing_id) from public.apple_agenda_inbox where household_id='${hhAB}'`,B).out,'0');
  bad(psql('select token_hash from public.apple_agenda_inbox',A),/permission denied/);
  bad(psql('update public.apple_agenda_inbox set envelope=null',A),/permission denied/);
  assert.equal(psql("select has_function_privilege('anon','public.pair_apple_agenda(uuid,uuid,text,jsonb)','EXECUTE')").out,'f');
  assert.equal(psql("select has_column_privilege('anon','public.apple_agenda_inbox','envelope','SELECT')").out,'f');
  const signature='public.store_apple_agenda_snapshot(text,uuid,timestamptz,timestamptz,jsonb)';
  assert.equal(psql(`select has_function_privilege('anon','${signature}','EXECUTE')`).out,'f');
  assert.equal(psql(`select has_function_privilege('authenticated','${signature}','EXECUTE')`).out,'f');
  assert.equal(psql(`select has_function_privilege('service_role','${signature}','EXECUTE')`).out,'t');
  assert.equal(psql(`select prosecdef from pg_proc where oid='${signature}'::regprocedure`).out,'f');
  assert.equal(psql("select has_column_privilege('service_role','public.apple_agenda_inbox','envelope','SELECT')").out,'f');
  const save=`select public.store_apple_agenda_snapshot('${hash}','${pair}',null,clock_timestamp(),'{"iv":"test","key":"test","data":"test"}'::jsonb)`;
  bad(psql(save,A),/permission denied/);
  const successful=psql('set role service_role; '+save);ok(successful);
  assert.equal(successful.out,'t');
  const again=psql('set role service_role; '+save);ok(again);
  assert.equal(again.out,'f');
  ok(psql(`select public.revoke_apple_agenda('${hhAB}')`,B));
  assert.equal(psql('select count(pairing_id) from public.apple_agenda_inbox',A).out,'1');
  ok(psql(`select public.revoke_apple_agenda('${hhAB}')`,A));
  assert.equal(psql('select count(pairing_id) from public.apple_agenda_inbox',A).out,'0');
});


test('Companion snapshots isolate device credentials and household owners, expire and can be revoked', { skip }, () => {
  const token = 'A'.repeat(43);
  const hash = require('node:crypto').createHash('sha256').update(token).digest('hex');
  const key = JSON.stringify({ kty: 'RSA', n: 'B'.repeat(512), e: 'AQAB' });
  const register = `select companion_register('${hhAB}','iPad','${key}','${hash}',array['groceries'])`;
  bad(psql(register, B), /access denied/);
  const result = psql(register, A);
  ok(result);
  const device = result.out;
  const envelope = JSON.stringify({ v: 1, iv: 'A'.repeat(16), key: 'B'.repeat(512), ciphertext: 'C'.repeat(32) });
  const publish = `select companion_publish('${device}',0,'${envelope}')`;
  const read = (secret = token, revision = 0) =>
    psql(`set role anon; select companion_read('${device}','${secret}',${revision})`);
  bad(psql(publish, C), /access denied/);
  bad(psql(publish, B), /access denied/);
  bad(psql(`set role anon; ${publish}`), /permission denied/);
  bad(psql('set role anon; select * from companion_devices'), /permission denied/);
  bad(psql('select * from companion_snapshots', A), /permission denied/);
  assert.equal(psql(`select count(*) from companion_devices_list('${hhAB}')`, C).out, '0');
  assert.equal(JSON.parse(read().out).revision, 0);
  const manualExpiry = JSON.parse(read().out).expiresAt;
  assert.equal(psql(publish, A).out, '1');
  assert.equal(JSON.parse(read().out).expiresAt, manualExpiry);
  bad(psql(publish, A), /revision changed/);
  assert.deepEqual(JSON.parse(read().out).envelope, JSON.parse(envelope));
  assert.equal(JSON.parse(read(token, 1).out).envelope, null);
  assert.equal(read('Z'.repeat(43)).out, '');
  ok(psql(`update companion_devices set created_at=now()-interval '31 days',
    expires_at=now()-interval '1 day' where id='${device}'`));
  assert.equal(read().out, '');
  const renew = `select companion_renew('${device}')`;
  assert.equal(psql(renew, C).out, 'f');
  assert.equal(psql(renew, A).out, 't');
  assert.ok(JSON.parse(read().out).expiresAt);
  const automatic = `select companion_set_expiry('${device}','automatic')`;
  assert.equal(psql(automatic, B).out, 'f');
  bad(psql(`set role anon; ${automatic}`), /permission denied/);
  assert.equal(psql(automatic, A).out, 't');
  ok(psql(`update companion_devices set expires_at=now()+interval '1 day' where id='${device}'`));
  bad(psql(publish, A), /revision changed/);
  assert.equal(psql(`select expires_at < now()+interval '2 days' from companion_devices where id='${device}'`).out, 't');
  assert.equal(psql(publish.replace(',0,', ',1,'), A).out, '2');
  assert.equal(psql(`select expires_at > now()+interval '29 days' from companion_devices where id='${device}'`).out, 't');
  const never = `select companion_set_expiry('${device}','never')`;
  assert.equal(psql(never, A).out, 't');
  assert.equal(JSON.parse(read().out).expiresAt, null);
  assert.equal(psql(publish.replace(',0,', ',2,'), A).out, '3');
  assert.equal(JSON.parse(read().out).expiresAt, null);
  assert.equal(psql(renew, A).out, 'f');
  const secondHash = 'f'.repeat(64);
  const second = psql(register.replace(hash, secondHash).replace("'iPad'", "'Tweede scherm'"), A);
  ok(second);
  assert.equal(psql(`select expiry_mode from companion_devices where id='${second.out}'`).out, 'manual');
  assert.equal(psql(`select companion_revoke('${device}')`, C).out, 'f');
  assert.equal(psql(`select companion_revoke('${device}')`, A).out, 't');
  assert.equal(read().out, '');
  assert.equal(psql(automatic, A).out, 'f');
  assert.equal(psql(renew, A).out, 'f');
  assert.equal(psql(`select count(*) from companion_snapshots where device_id='${device}'`).out, '0');
});
