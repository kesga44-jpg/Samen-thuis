// Temporary loopback-only P-4 fixtures. Never pass a hosted URL or existing user.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { randomBytes, randomUUID, createHmac, createPrivateKey, sign } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CLI = ['--yes', 'supabase@3.1.0'];
const root = mkdtempSync(join(tmpdir(), 'p4-local-'));
const stacks = [];
const exclude = 'realtime,imgproxy,postgres-meta,studio,edge-runtime,logflare,vector,supavisor,mailpit';
function checked(cmd, args, label, options = {}) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024, ...options });
  if (r.error || r.status !== 0) {
    // Only print an allowlisted diagnostic vocabulary, never raw CLI output.
    const all = (r.stderr ?? '') + '\n' + (r.stdout ?? '');
    const lines = all.split('\n').filter(l => /error|fail|invalid|unable|unknown|denied|timed out|not found|unhealthy|already in use/i.test(l));
    const safeWords = /\b(?:failed|error|invalid|unable|unknown|denied|timeout|timed out|not found|unhealthy|already in use|config|configuration|decode|parse|unmarshal|missing|file|signing_keys_path|signing|keys|key|key_ops|use|sig|sign|verify|active|required|private|public|unsupported|algorithm|auth|email|enabled|enable_signup|jwt|issuer|algorithm|storage|port|health|container|docker|image|pull|postgres|database|permission|schema|migration|network|connection|refused|address|unsupported|version|major_version|health_timeout|local_smtp|pooler|analytics|start|stop|no such|manifest|rate limit|restart|service|resource|memory|disk|space|flag|argument)\b/gi;
    for (const line of lines.slice(-8)) console.error(label + ' diagnostic: ' + (line.match(safeWords) ?? []).join(' '));
    throw new Error(label + ' failed; raw output suppressed');
  }
  return r.stdout;
}
function cli(args, label, cwd = root) { return checked('npx', [...CLI, ...args], label, { cwd }); }
function ensure(condition, label) { if (!condition) throw new Error(label); }
function parseJSON(value, label) { try { return JSON.parse(value); } catch { throw new Error(label + ' invalid JSON; content suppressed'); } }
function decodeJWT(token) {
  const parts = token.split('.');
  ensure(parts.length === 3, 'Malformed local JWT');
  return { header: parseJSON(Buffer.from(parts[0], 'base64url'), 'JWT header'), payload: parseJSON(Buffer.from(parts[1], 'base64url'), 'JWT payload') };
}
function sql(s, statement) {
  return checked('docker', ['exec', '-i', 'supabase_db_' + s.id, 'psql', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-Atq'], s.label + ' fixture SQL', { input: statement });
}
function config(s) {
  return 'project_id = "' + s.id + '"\n' +
    '[api]\nenabled = true\nport = ' + s.port + '\nschemas = ["public", "graphql_public"]\nextra_search_path = ["public", "extensions"]\n' +
    '[db]\nport = ' + (s.port+1) + '\nshadow_port = ' + (s.port-1) + '\nmajor_version = 15\nhealth_timeout = "3m"\n' +
    '[db.pooler]\nenabled = false\n[db.migrations]\nenabled = false\n[db.seed]\nenabled = false\n' +
    '[realtime]\nenabled = false\n[studio]\nenabled = false\n[local_smtp]\nenabled = false\n[storage]\nenabled = true\nfile_size_limit = "1MiB"\n' +
    '[auth]\nenabled = true\nsite_url = "http://127.0.0.1:4173"\njwt_expiry = 3600\nsigning_keys_path = "./signing_keys.json"\nenable_signup = true\nminimum_password_length = 12\n' +
    '[auth.email]\nenable_signup = true\nenable_confirmations = false\n[auth.mfa.totp]\nenroll_enabled = true\nverify_enabled = true\n' +
    '[edge_runtime]\nenabled = false\n[analytics]\nenabled = false\n';
}
async function request(s, path, auth, method = 'GET', body, type = 'application/json') {
  ensure(s.url === 'http://127.0.0.1:' + s.port, 'Non-loopback URL refused');
  const headers = { apikey: s.key };
  if (auth) headers.Authorization = 'Bearer ' + auth;
  if (body !== undefined) headers['Content-Type'] = type;
  const r = await fetch(s.url + path, { method, headers, body: body === undefined ? undefined : type === 'application/json' ? JSON.stringify(body) : body, redirect: 'error', signal: AbortSignal.timeout(20000) });
  return { status: r.status, text: await r.text() };
}
function jsonOK(r, label) { ensure(r.status >= 200 && r.status < 300, label + ' HTTP ' + r.status); return parseJSON(r.text,label); }
function totp(secret) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const c of secret.toUpperCase().replace(/=+$/, '')) { ensure(alphabet.includes(c), 'Invalid base32'); bits += alphabet.indexOf(c).toString(2).padStart(5, '0'); }
  const bytes = Buffer.from(bits.match(/.{8}/g).map(x => parseInt(x, 2)));
  const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));
  const h = createHmac('sha1', bytes).update(counter).digest();
  return String((h.readUInt32BE(h[h.length-1] & 15) & 0x7fffffff) % 1000000).padStart(6, '0');
}
async function start(label, port, pe) {
  const s = { label, port, pe, id: 'p4-' + label + '-' + randomBytes(6).toString('hex'), dir: join(root,label) };
  mkdirSync(join(s.dir,'supabase'), { recursive: true });
  const dir = join(s.dir,'supabase');
  // The CLI reads config even when generating a key. Do not reference a
  // signing-key file before it exists.
  writeFileSync(join(dir,'config.toml'), config(s).replace('signing_keys_path = "./signing_keys.json"\n',''));
  const raw = parseJSON(cli(['gen','signing-key','--algorithm','ES256'], label+' generate signing key', s.dir),label+' generated key');
  const keys = Array.isArray(raw) ? raw : raw.keys ?? [raw];
  ensure(keys.length===1 && keys[0].kty==='EC' && keys[0].d && keys[0].kid,'Expected one independent private signing key');
  writeFileSync(join(dir,'signing_keys.json'), JSON.stringify(keys), { mode: 0o600 });
  writeFileSync(join(dir,'config.toml'), config(s));
  const existing = checked('docker',['ps','-a','--filter','name='+s.id,'--format','{{.Names}}'], label+' container check');
  ensure(!existing.trim(), 'Unexpected existing fixture');
  stacks.push(s);
  cli(['start','--exclude',exclude], label+' start',s.dir);
  const status = parseJSON(cli(['status','--output','json'], label+' status',s.dir),label+' status');
  s.url = status.API_URL; s.key = status.PUBLISHABLE_KEY ?? status.ANON_KEY;
  ensure(s.url === 'http://127.0.0.1:'+port && typeof s.key === 'string', 'Fixture endpoint or key unavailable');
  const signup = jsonOK(await request(s,'/auth/v1/signup',null,'POST',{email: label+'-'+randomUUID()+'@example.invalid',password:randomBytes(24).toString('hex')}), label+' signup');
  s.owner = signup.user?.id; s.aal1 = signup.access_token; s.token = s.aal1;
  ensure(/^[0-9a-f-]{36}$/.test(s.owner) && typeof s.token === 'string', 'Synthetic session unavailable');
  if (pe) {
    const factor = jsonOK(await request(s,'/auth/v1/factors',s.token,'POST',{factor_type:'totp',friendly_name:'P4 local'}),label+' enroll');
    const challenge = jsonOK(await request(s,'/auth/v1/factors/'+factor.id+'/challenge',s.token,'POST',{}),label+' challenge');
    const verified = jsonOK(await request(s,'/auth/v1/factors/'+factor.id+'/verify',s.token,'POST',{challenge_id:challenge.id,code:totp(factor.totp.secret)}),label+' verify');
    s.token = verified.access_token;
  }
  const jwt = decodeJWT(s.token);
  ensure(jwt.header.alg === 'ES256' && typeof jwt.header.kid === 'string' && jwt.payload.aal === (pe?'aal2':'aal1') && jwt.payload.exp > Date.now()/1000, 'Unexpected local token claims');
  s.kid = jwt.header.kid;
  const key = keys.find(k => k.kid===s.kid && k.d);
  ensure(key, 'Token not signed by its fixture-specific key');
  const claims = {...jwt.payload, exp: Math.floor(Date.now()/1000)-3600};
  const expiredPrefix = Buffer.from(JSON.stringify(jwt.header)).toString('base64url')+'.'+Buffer.from(JSON.stringify(claims)).toString('base64url');
  s.expired = expiredPrefix+'.'+sign('sha256',Buffer.from(expiredPrefix),{key:createPrivateKey({key,format:'jwk'}),dsaEncoding:'ieee-p1363'}).toString('base64url');
  s.marker = randomBytes(16).toString('hex'); s.storage = randomBytes(16).toString('hex'); s.object = s.owner+'/canary.txt';
  const mfa = pe ? " and (select auth.jwt()->>'aal') = 'aal2'" : '';
  sql(s,"create table public.isolation_probe(owner_id uuid primary key, marker text not null); alter table public.isolation_probe enable row level security; revoke all on public.isolation_probe from public, anon, authenticated; grant select on public.isolation_probe to authenticated; create policy own_probe on public.isolation_probe for select to authenticated using (owner_id=(select auth.uid())"+mfa+"); insert into public.isolation_probe values ('"+s.owner+"','"+s.marker+"'); create function public.read_isolation_probe() returns table(marker text) language sql stable security invoker set search_path='' as $$select p.marker from public.isolation_probe p$$; revoke all on function public.read_isolation_probe() from public,anon,authenticated; grant execute on function public.read_isolation_probe() to authenticated; insert into storage.buckets(id,name,public) values ('isolation-probe','isolation-probe',false); create policy probe_read on storage.objects for select to authenticated using (bucket_id='isolation-probe' and split_part(name,'/',1)=(select auth.uid())::text"+mfa+"); create policy probe_fixture_upload on storage.objects for insert to authenticated with check (bucket_id='isolation-probe' and split_part(name,'/',1)=(select auth.uid())::text"+mfa+");");
  const upload = await request(s,'/storage/v1/object/isolation-probe/'+s.object,s.token,'POST',s.storage,'text/plain');
  ensure(upload.status >= 200 && upload.status < 300, label+' fixture upload HTTP '+upload.status);
  sql(s,'drop policy probe_fixture_upload on storage.objects;');
  return s;
}
async function positive(s, surface) {
  const r = await request(s,surface.path,s.token,surface.method,surface.method==='POST'?{}:undefined);
  ensure(r.status===200,s.label+' own '+surface.name+' HTTP '+r.status);
  if(surface.name==='Auth') ensure(parseJSON(r.text,'API response').id===s.owner,'Wrong own Auth user');
  else if(surface.name==='Storage') ensure(r.text===s.storage,'Wrong own Storage canary');
  else ensure(JSON.stringify(parseJSON(r.text,'API response'))===JSON.stringify([{marker:s.marker}]),'Wrong own '+surface.name+' canary');
}
async function negative(s,surface,token,scenario,allowRLS=false) {
  const r = await request(s,surface.path,token,surface.method,surface.method==='POST'?{}:undefined);
  if(r.status===401 || r.status===403) { console.log(s.label+' '+surface.name+' '+scenario+': denied '+r.status); return; }
  if(allowRLS && r.status===200 && (surface.name==='REST'||surface.name==='RPC') && JSON.stringify(parseJSON(r.text,'API response'))==='[]') {console.log(s.label+' '+surface.name+' '+scenario+': RLS filtered'); return;}
  if(surface.name==='Storage' && (r.status===400||r.status===404)) {
    const j=parseJSON(r.text,'Storage error');
    const code=String(j.code??j.error??'').replace(/[ _-]/g,'').toLowerCase();
    const status=String(j.statusCode??'');
    const message=String(j.message??'').toLowerCase();
    // Legacy Storage may wrap a recognized auth error in HTTP 400.
    if(r.status===400 && (['invalidjwt','invalidsignature','signaturedoesnotmatch','accessdenied','unauthorized','forbidden'].includes(code) || ['401','403'].includes(status) ||
      /^(?:invalid jwt|jwt expired|jwt verification failed|invalid signature|jwt signature verification failed|jwt malformed|jwterror\b)/i.test(message))) {
      console.log(s.label+' Storage '+scenario+': explicit auth denial (legacy HTTP 400)'); return;
    }
    if(allowRLS && (['nosuchkey','nosuchbucket','notfound','notfounderror'].includes(code) || /not found/.test(message))) {
      console.log(s.label+' Storage '+scenario+': not found under policy');return;
    }
    // Never treat arbitrary 400/404, missing surface or network failure as denial.
    const known=['invalidrequest','badrequest','nosuchkey','nosuchbucket','notfound','notfounderror'].includes(code)?code:'unrecognized';
    throw new Error(s.label+' Storage '+scenario+' inconclusive HTTP '+r.status+' category '+known+' wrapped status '+(['400','401','403','404'].includes(status)?status:'unknown'));
  }
  throw new Error(s.label+' '+surface.name+' '+scenario+' inconclusive/unexpected HTTP '+r.status);
}
function surfaces(s) {return [{name:'Auth',path:'/auth/v1/user'},{name:'REST',path:'/rest/v1/isolation_probe?select=marker'},{name:'RPC',path:'/rest/v1/rpc/read_isolation_probe',method:'POST'},{name:'Storage',path:'/storage/v1/object/authenticated/isolation-probe/'+s.object}];}
try {
  const st=await start('st',55321,false); const pe=await start('pe',56321,true);
  ensure(st.kid!==pe.kid,'Fixtures are not independently signed');
  for(const [target,foreign] of [[st,pe],[pe,st]]) for(const surface of surfaces(target)) {
    await positive(target,surface);
    // Strict foreign-token rejection: an empty result alone does not pass.
    await negative(target,surface,foreign.token,'foreign');
    await negative(target,surface,'invalid-token','invalid');
    await negative(target,surface,target.expired,'expired');
    await negative(target,surface,null,'anonymous',true);
    if(target.pe && surface.name!=='Auth') { const ownAal1=jsonOK(await request(target,'/auth/v1/user',target.aal1), 'PE aal1 positive Auth'); ensure(ownAal1.id===target.owner,'PE aal1 session invalid'); await negative(target,surface,target.aal1,'aal1',true); }
    await positive(target,surface);
  }
  console.log('Both local fixture directions completed with positive controls.');
} catch(e) { console.error(e.message); process.exitCode=1; }
finally {
  for(const s of stacks.reverse()) try { cli(['stop','--no-backup'],s.label+' cleanup',s.dir); } catch { console.error(s.label+' local cleanup failed');process.exitCode=1; }
  rmSync(root,{recursive:true,force:true});
}
