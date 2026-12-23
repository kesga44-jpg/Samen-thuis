(function (root, factory) {
  const core = factory();
  if (typeof module === 'object' && module.exports) module.exports = core;
  root.SamenThuisHouseholdSync = core;
})(globalThis, function () {
  // Lokale-only sleutels: apparaatinstellingen en meta worden nooit per onderdeel gesynchroniseerd.
  const SKIP_KEYS = ['settings', 'meta', 'sportCoach'];
  const LEGACY_SECTION = 'legacy_full';

  function stable(v) {
    if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
    if (v && typeof v === 'object') return '{' + Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}';
    return JSON.stringify(v === undefined ? null : v);
  }
  function hashValue(v) {
    const s = stable(v); let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0') + ':' + s.length;
  }
  function isEmptyValue(v) {
    if (v == null || v === '' || v === false) return true;
    if (Array.isArray(v)) return v.length === 0;
    if (typeof v === 'object') return Object.keys(v).length === 0;
    return false;
  }
  const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o || {}, k);
  const RESERVED = [...SKIP_KEYS, LEGACY_SECTION, '__proto__', 'constructor', 'prototype'];
  const validSection = n => typeof n === 'string' && /^[\w.-]{1,60}$/.test(n) && !RESERVED.includes(n);
  function sectionsOf(data) {
    const out = {};
    Object.keys(data || {}).forEach(k => { if (validSection(k)) out[k] = data[k]; });
    return out;
  }


  // ---------- Automatisch samenvoegen (3-wegs) ----------
  // Doel: wijzigingen van beide huisgenoten in hetzelfde onderdeel (bijv. allebei een boodschap toevoegen)
  // samenvoegen in plaats van een conflict te tonen. Werkt met de laatst gesynchroniseerde versie als basis.
  // - Lijsten met objecten met `id`: per id samenvoegen (toegevoegd, gewijzigd, verwijderd per kant).
  // - Objecten: per sleutel. Lijsten met tekst/getallen: als verzameling (toevoegen/verwijderen per kant).
  // - Hetzelfde veld aan beide kanten verschillend gewijzigd = echt conflict. Standaard wordt dat gemeld
  //   (nooit stil overschrijven); alleen met onConflict 'remote' of 'local' (expliciete keuze van de gebruiker) wint één kant.
  const MISSING = undefined;
  const same = (a, b) => stable(a) === stable(b);
  const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
  const hasId = v => isObj(v) && (typeof v.id === 'string' || typeof v.id === 'number') && v.id !== '';
  const idList = a => Array.isArray(a) && a.length > 0 && a.every(hasId) && new Set(a.map(x => String(x.id))).size === a.length;
  const primList = a => Array.isArray(a) && a.every(x => x === null || ['string', 'number', 'boolean'].includes(typeof x));

  function merge3(base, local, remote, opts = {}, path = '') {
    const conflicts = opts.conflicts || (opts.conflicts = []);
    if (same(local, remote)) return local;
    if (base !== MISSING && same(base, local)) return remote;
    if (base !== MISSING && same(base, remote)) return local;
    if (local === MISSING) return remote;          // toegevoegd aan de andere kant (zonder basis)
    if (remote === MISSING) return local;
    const listsOk = Array.isArray(local) && Array.isArray(remote) && (base === MISSING || Array.isArray(base));
    if (listsOk && (local.length === 0 || idList(local)) && (remote.length === 0 || idList(remote)) && (base === MISSING || base.length === 0 || idList(base)) && (local.length || remote.length)) {
      const key = x => String(x.id);
      const B = new Map((base || []).map(x => [key(x), x])), L = new Map(local.map(x => [key(x), x])), R = new Map(remote.map(x => [key(x), x]));
      const order = [...remote.map(key), ...local.map(key).filter(k => !R.has(k))];
      const out = [];
      for (const k of order) {
        const b = B.get(k), l = L.get(k), r = R.get(k), p = `${path}[${k}]`;
        if (l && r) { out.push(merge3(b, l, r, opts, p)); continue; }
        const only = l || r;
        if (!b) { out.push(only); continue; }                       // nieuw aan één kant
        if (same(b, only)) continue;                                // ongewijzigd aan de ene kant, verwijderd aan de andere
        // Gewijzigd aan de ene kant, verwijderd aan de andere: het gewijzigde item blijft bestaan (niets gaat verloren).
        out.push(only);
      }
      return out;
    }
    if (listsOk && primList(local) && primList(remote) && (base === MISSING || primList(base))) {
      const bs = new Set((base || []).map(x => stable(x)));
      const ls = new Set(local.map(x => stable(x))), rs = new Set(remote.map(x => stable(x)));
      const out = [];
      const seen = new Set();
      for (const v of [...remote, ...local]) {
        const k = stable(v); if (seen.has(k)) continue; seen.add(k);
        const inL = ls.has(k), inR = rs.has(k), inB = bs.has(k);
        if (inL && inR) out.push(v);
        else if (!inB) out.push(v);                                 // toegevoegd aan één kant
        // in basis en aan één kant verwijderd → weg
      }
      return out;
    }
    if (isObj(local) && isObj(remote) && (base === MISSING || isObj(base))) {
      const out = {};
      const keys = [...new Set([...Object.keys(remote), ...Object.keys(local)])];
      for (const k of keys) {
        const b = base === MISSING ? MISSING : base[k];
        const v = merge3(b === undefined && base !== MISSING && !(k in base) ? MISSING : b, k in local ? local[k] : MISSING, k in remote ? remote[k] : MISSING, opts, path ? `${path}.${k}` : k);
        if (v !== MISSING) out[k] = v;
      }
      // Verwijderd aan de ene kant en ongewijzigd aan de andere: niet meenemen.
      if (base !== MISSING) for (const k of Object.keys(base)) {
        if (!(k in local) && k in remote && same(base[k], remote[k])) delete out[k];
        if (!(k in remote) && k in local && same(base[k], local[k])) delete out[k];
      }
      return out;
    }
    // Scalars of onvergelijkbare structuren die aan beide kanten anders zijn gewijzigd.
    // Functie: de aanroeper beslist per pad (gebruikt voor expliciete keuzes bij financiële conflicten).
    if (typeof opts.onConflict === 'function') return opts.onConflict(path || '(onderdeel)', local, remote);
    if (opts.onConflict === 'remote') return remote;
    if (opts.onConflict === 'local') return local;
    conflicts.push(path || '(onderdeel)');
    return local;
  }

  // Only combine deltas whose origin and common starting quantity can be proven.
  // Never infer independent consumption from two matching snapshots.
  function reconcileStock(base, local, remote) {
    if (![base, local, remote].every(rows => Array.isArray(rows) && (!rows.length || idList(rows)))) return null;
    const index = rows => new Map(rows.map(row => [String(row.id), row]));
    const L = index(local), R = index(remote);
    const events = row => row.stockEvents ?? [];
    const valid = rows => rows.every(row => {
      const list = events(row);
      return Array.isArray(list) && (!list.length || idList(list)) &&
        list.every(e => typeof e.id === 'string' && Number.isFinite(e.delta));
    });
    if (![base, local, remote].every(valid)) return null;
    // A meal spread over several rows must have the same complete payload on replay.
    function sources(rows) {
      const map = new Map();
      for (const row of rows) for (const event of events(row)) {
        if (!map.has(event.id)) map.set(event.id, []);
        map.get(event.id).push(stable([row.id, event.delta]));
      }
      return map;
    }
    const other = sources(remote);
    for (const [id, payload] of sources(local)) {
      if (other.has(id) && !same(payload.sort(), other.get(id).sort())) return null;
    }
    const close = (x,y) => Math.abs(x-y) <= Number.EPSILON * 16 * Math.max(1,Math.abs(x),Math.abs(y));
    for (const b of base) {
      const k = String(b.id), l = L.get(k), r = R.get(k);
      if (!l || !r) {
        if ((l || r) && !same(b,l || r)) return null;
        continue;
      }
      const changed = row => !same(row.amount,b.amount) || !same(events(row),events(b));
      if (!changed(l) && !changed(r)) continue;
      if (l.unit !== b.unit || r.unit !== b.unit) return null;
      if (!changed(l) || !changed(r)) continue;
      const start = Number(b.amount), prior = index(events(b));
      if (!Number.isFinite(start) || start < 0) return null;
      const combined = new Map(prior);
      for (const row of [l,r]) {
        const ledger = index(events(row));
        for (const [id,e] of prior) if (!same(e,ledger.get(id))) return null;
        let expected = start, added = false;
        for (const [id,e] of ledger) if (!prior.has(id)) {
          added = true;
          expected += e.delta;
          combined.set(id,e);
        }
        if (!added || !Number.isFinite(expected) || !Number.isFinite(row.amount) || !close(expected,row.amount)) return null;
      }
      const stockEvents = [...combined.values()].sort((a,b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
      let amount = start;
      for (const e of stockEvents) if (!prior.has(e.id)) amount += e.delta;
      if (!Number.isFinite(amount) || (amount < 0 && !close(amount,0))) return null;
      const result = {amount: Math.max(0,amount), stockEvents};
      L.set(k,{...l,...result});
      R.set(k,{...r,...result});
    }
    return [[...L.values()],[...R.values()]];
  }

  // Voegt één onderdeel samen. Geeft { ok, value, conflicts } terug; ok=false betekent: gebruiker moet kiezen.
  function mergeSection(base, local, remote, { onConflict = 'report', section } = {}) {
    if (section === 'stock' && local !== undefined && remote !== undefined && !(base === undefined && same(local,remote))) {
      const rows = reconcileStock(base, local, remote);
      if (!rows) return {ok:false, value:local, conflicts:['amount']};
      [local,remote] = rows;
    }
    const opts = { onConflict, conflicts: [] };
    const value = merge3(base, local, remote, opts);
    return { ok: opts.conflicts.length === 0, value, conflicts: opts.conflicts };
  }

  // remote: {section:{version, value}} ; base: {section:{version, hash}} ; resolutions: {section:'local'|'remote'}
  function planSections({ local, remote, base = {}, hold = false, resolutions = {} }) {
    const L = sectionsOf(local), actions = [];
    const allLocalEmpty = Object.values(L).every(isEmptyValue);
    const names = [...new Set([...Object.keys(L), ...Object.keys(remote)])].sort();
    for (const s of names) {
      const hasL = s in L, r = remote[s], b = base[s];
      const lh = hasL ? hashValue(L[s]) : null, rh = r ? hashValue(r.value) : null;
      const res = resolutions[s];
      let act;
      if (r && !hasL) act = 'pull';
      else if (hasL && !r) act = isEmptyValue(L[s]) ? 'none' : 'push';
      else if (s === 'stock' && b && lh === rh && lh !== b.hash && r.version !== b.version && !res) act = 'conflict';
      else if (lh === rh) act = 'adopt';
      else if (res === 'remote') act = 'pull';
      else if (res === 'local') act = 'push';
      else if (allLocalEmpty && !isEmptyValue(r.value)) act = 'pull';
      else if (b) {
        const lc = lh !== b.hash, rc = r.version !== b.version;
        act = !lc && !rc ? 'none' : lc && !rc ? (hold ? 'conflict' : 'push') : !lc && rc ? 'pull' : 'conflict';
      } else if (isEmptyValue(L[s])) act = 'pull';
      else if (isEmptyValue(r.value)) act = hold ? 'conflict' : 'push';
      else act = 'conflict';
      actions.push({ section: s, action: act, expectedVersion: r ? r.version : 0, localHash: lh, remoteHash: rh });
    }
    return actions;
  }

  function classifyError(err) {
    const status = err?.status || 0, code = String(err?.code || ''), msg = String(err?.message || '');
    if (code === '40001' || /Versieconflict/i.test(msg)) return { kind: 'conflict', message: 'De andere versie is ondertussen bijgewerkt. Je lokale gegevens zijn niet overschreven: tik op Nu synchroniseren en kies per onderdeel welke versie je bewaart.' };
    if (status === 401 || status === 403 || code === '42501' || code === 'PGRST301') return { kind: 'auth', message: 'Geen toegang. Meld je opnieuw aan via Instellingen en controleer of je lid bent van dit huishouden. Je lokale gegevens zijn veilig.' };
    if (code === 'PGRST202' || code === '42P01' || code === 'PGRST205' || status === 404) return { kind: 'migration', message: 'Accountsynchronisatie is nog niet beschikbaar: de Supabase-migraties moeten eerst handmatig zijn toegepast. Je gebruikt voorlopig de oude code-sync of werkt lokaal; er gaat niets verloren.' };
    if ([502, 503, 504].includes(status) || code === 'PGRST003' || code === '55P03' || /connection pool|acquiring connection/i.test(msg)) return { kind: 'server', message: 'De synchronisatieserver is tijdelijk overbelast of reageert niet op tijd. Je wijzigingen blijven lokaal bewaard. Probeer het later opnieuw.' };
    if (err instanceof TypeError || err?.name === 'AbortError' || err?.name === 'TimeoutError' || /failed to fetch|network|time-?out/i.test(msg)) return { kind: 'network', message: 'Geen verbinding. Je wijzigingen blijven lokaal bewaard en worden automatisch gesynchroniseerd zodra je weer online bent.' };
    if (err?.name === 'OperationError' || /huishoudcode/i.test(msg)) return { kind: 'key', message: 'De huishoudcode past niet bij de versleutelde cloudgegevens. Controleer de code bij Instellingen; er is niets geschreven of overschreven.' };
    return { kind: 'other', message: msg || 'Synchronisatie mislukt' };
  }

  // Eenmaal ingeschakeld blijft de accountroute leidend, ook zonder sessie: nooit stilzwijgend terugvallen op anon-sync.
  function syncRoute(cfg, hasSession) {
    if (cfg && cfg.enabled) return hasSession ? 'account' : 'account-signed-out';
    return 'legacy';
  }
  // Schakelt pas in na een geslaagde (of conflict-)ronde; bij fouten/offline blijft de oude route actief.
  const shouldEnable = status => status === 'ok' || status === 'conflict';

  class CloudError extends Error { constructor(status, body) { super((body && (body.message || body.msg)) || ('Supabase ' + status)); this.status = status; this.code = body && body.code; } }

  // Dunne REST-client; token wordt per aanroep opgehaald (gebruikers-JWT, nooit een service-role key).
  // timeoutMs: elk verzoek wordt na deze tijd afgebroken (AbortController), zodat een hangende verbinding een
  // synchronisatieronde (en de lock daarvan) niet onbeperkt vasthoudt. Een afgebroken upload geldt als onzeker
  // (netwerkfout); de server-versiecontrole bepaalt in de volgende ronde of hij al was verwerkt.
  function createCloud({ url, anonKey, getToken, getUserId, fetchImpl, timeoutMs = 45000, timers = globalThis }) {
    const f = fetchImpl || ((...a) => globalThis.fetch(...a)), base = String(url).replace(/\/+$/, '');
    async function call(path, opts = {}) {
      const token = await getToken();
      if (!token) throw new CloudError(401, { message: 'Niet aangemeld' });
      const controller = typeof AbortController === 'function' && timeoutMs > 0 ? new AbortController() : null;
      let timedOut = false;
      const timer = controller ? timers.setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs) : null;
      try {
        const res = await f(base + path, { ...opts, ...(controller ? { signal: controller.signal } : {}), headers: { 'Content-Type': 'application/json', apikey: anonKey, Authorization: 'Bearer ' + token, ...(opts.headers || {}) } });
        const body = res.status === 204 ? null : await res.json().catch(() => null);
        if (!res.ok) throw new CloudError(res.status, body);
        return body;
      } catch (error) {
        if (timedOut) { const e = new Error('Time-out: de server antwoordde niet op tijd'); e.name = 'TimeoutError'; throw e; }
        throw error;
      } finally { if (timer != null) timers.clearTimeout(timer); }
    }
    // Only retry idempotent reads; writes retain version/conflict handling.
    async function read(path) {
      for (let attempt = 0; ; attempt++) {
        try { return await call(path); }
        catch (error) {
          const transient = [502, 503, 504].includes(error.status) || error.name === 'TimeoutError';
          if (!transient || attempt >= 2 || error.code === 'PGRST003' || /connection pool|acquiring connection/i.test(error.message || '')) throw error;
          await new Promise(resolve => timers.setTimeout(resolve, 750 * (attempt + 1)));
        }
      }
    }
    const rpc = (name, args) => call('/rest/v1/rpc/' + name, { method: 'POST', body: JSON.stringify(args) });
    return {
      async membership() {
        const uid = typeof getUserId === 'function' ? await getUserId() : '';
        if (typeof getUserId === 'function' && !uid) throw new Error('Aanmeldaccount niet beschikbaar.');
        const filter = uid ? '&user_id=eq.' + encodeURIComponent(uid) : '';
        const rows = await read('/rest/v1/household_members?select=role,households(id,name,join_code)' + filter + '&order=joined_at.asc&limit=1');
        return rows && rows[0] && rows[0].households ? { role: rows[0].role, ...rows[0].households } : null;
      },
      createHousehold: name => rpc('create_household', { p_name: name }),
      joinHousehold: code => rpc('join_household', { p_code: code }),
      // updated_by (bestaande kolom) voor de audit van financiële conflicten; valt terug als de kolom niet leesbaar is.
      async readState(hid) {
        const q = '&household_id=eq.' + encodeURIComponent(hid);
        if (!this._noUpdatedBy) {
          try { return await read('/rest/v1/household_state?select=section,payload,version,updated_at,updated_by' + q); }
          catch (error) { if (!(error instanceof CloudError) || !(error.status === 400 && /42703|PGRST/.test(String(error.code)))) throw error; this._noUpdatedBy = true; }
        }
        return read('/rest/v1/household_state?select=section,payload,version,updated_at' + q);
      },
      putState: (hid, section, payload, expected) => rpc('put_household_state', { p_household: hid, p_section: section, p_payload: payload, p_expected_version: expected })
    };
  }

  // Volledige synchronisatieronde. Schrijft nooit lokaal; geeft pulls/base terug zodat de app veilig kan opslaan.
  // baseValues: {section: waarde bij de laatste geslaagde synchronisatie} (lokaal bewaard). Daarmee worden gelijktijdige
  // wijzigingen automatisch samengevoegd. Ontbreekt de basis, dan blijft het oude gedrag (conflict → gebruiker kiest).
  // resolutions[s] === 'merge': door de gebruiker gekozen samenvoegen; bij echte veldconflicten wint de cloudversie.
  // frozen: onderdelen die deze ronde niet worden verstuurd, opgehaald of samengevoegd (bijv. een openstaand financieel
  //   conflict). Hun cloudstand komt wel terug in remoteState.
  // protectedSections: onderdelen waarvoor "samenvoegen" nooit stil de cloudwaarde laat winnen bij een veldconflict.
  async function runAccountSync({ cloud, householdId, local, base = {}, baseValues = {}, hold = false, resolutions = {}, encrypt, decrypt, frozen = [], protectedSections = [] }) {
    const rows = await cloud.readState(householdId);
    const remote = {}, remoteState = {}; let legacy = null;
    const isFrozen = s => frozen.includes(s), isProtected = s => protectedSections.includes(s);
    for (const row of rows || []) {
      if (row.section === 'sportCoach') continue;
      const value = await decrypt(row.payload); // sleutelfout stopt vóór enig schrijven
      if (row.section === LEGACY_SECTION) legacy = value;
      else if (validSection(row.section)) {
        remote[row.section] = { version: Number(row.version), value };
        remoteState[row.section] = { version: Number(row.version), value, updatedBy: row.updated_by || null, updatedAt: row.updated_at || null };
      }
      // Onbekende/gereserveerde namen (bijv. settings) uit de cloud worden genegeerd: nooit apparaatinstellingen overschrijven.
    }
    if (legacy && typeof legacy === 'object') {
      for (const [k, v] of Object.entries(sectionsOf(legacy))) if (!(k in remote)) remote[k] = { version: 0, value: v };
    }
    const actions = planSections({ local, remote, base, hold, resolutions });
    const L = sectionsOf(local), newBase = { ...base }, pulls = {}, conflicts = [], pushed = [], failed = [], merged = [];
    const newBaseValues = {};
    let writeBlocked = null;
    for (const a of actions) {
      const s = a.section;
      if (isFrozen(s)) continue; // geblokkeerd: geen upload, geen pull, basis blijft ongewijzigd
      // Conflict of gekozen samenvoegen: probeer 3-wegs samenvoegen; lukt dat zonder veldconflict, dan versturen we het resultaat.
      if ((a.action === 'conflict' && !hold) || resolutions[s] === 'merge') {
        const forced = resolutions[s] === 'merge';
        const hasBase = Object.prototype.hasOwnProperty.call(baseValues, s) && base[s] && hashValue(baseValues[s]) === base[s].hash;
        if (remote[s] && (hasBase || forced)) {
          const m = mergeSection(hasBase ? baseValues[s] : undefined, L[s], remote[s].value, { section:s, onConflict: forced && !isProtected(s) ? 'remote' : 'report' });
          if (m.ok) {
            if (writeBlocked) { failed.push({ section: s, error: writeBlocked }); if (hasOwn(baseValues,s)) newBaseValues[s] = baseValues[s]; continue; }
            try {
              const version = await cloud.putState(householdId, s, await encrypt(m.value), remote[s].version);
              const h = hashValue(m.value);
              newBase[s] = { version: Number(version), hash: h }; newBaseValues[s] = m.value;
              pulls[s] = m.value; pushed.push(s); merged.push(s);
            } catch (e) {
              const c = classifyError(e);
              if (c.kind === 'conflict') conflicts.push({ section: s, local: L[s], remote: remote[s].value, remoteVersion: remote[s].version, raced: true });
              else { failed.push({ section: s, error: c }); if (c.kind === 'server') writeBlocked = c; if (hasOwn(baseValues,s)) newBaseValues[s] = baseValues[s]; }
            }
            continue;
          }
          conflicts.push({ section: s, local: L[s], remote: remote[s].value, remoteVersion: remote[s].version, fields: m.conflicts.slice(0, 20) });
          continue;
        }
      }
      if (a.action === 'adopt') { newBase[s] = { version: a.expectedVersion, hash: a.localHash }; newBaseValues[s] = L[s]; }
      else if (a.action === 'none' && hasOwn(L, s) && base[s] && base[s].hash === a.localHash) newBaseValues[s] = L[s];
      else if (a.action === 'pull') { pulls[s] = remote[s].value; newBase[s] = { version: remote[s].version, hash: a.remoteHash }; newBaseValues[s] = remote[s].value; }
      else if (a.action === 'conflict') conflicts.push({ section: s, local: L[s], remote: remote[s].value, remoteVersion: remote[s].version });
      else if (a.action === 'push') {
        if (writeBlocked) { failed.push({ section: s, error: writeBlocked }); if (hasOwn(baseValues,s)) newBaseValues[s] = baseValues[s]; continue; }
        try {
          const version = await cloud.putState(householdId, s, await encrypt(L[s]), a.expectedVersion);
          newBase[s] = { version: Number(version), hash: a.localHash }; newBaseValues[s] = L[s]; pushed.push(s);
        } catch (e) {
          const c = classifyError(e);
          if (c.kind === 'conflict') conflicts.push({ section: s, local: L[s], remote: remote[s] ? remote[s].value : undefined, remoteVersion: a.expectedVersion, raced: true });
          else { failed.push({ section: s, error: c }); if (c.kind === 'server') writeBlocked = c; if (hasOwn(baseValues,s)) newBaseValues[s] = baseValues[s]; }
        }
      }
    }
    return { status: failed.length ? 'partial' : conflicts.length ? 'conflict' : 'ok', pulls, base: newBase, baseValues: newBaseValues, pushed, merged, conflicts, failed, hadLegacy: !!legacy, remoteState };
  }

  // Na een ronde: cloudwaarden alleen toepassen op onderdelen die lokaal niet zijn gewijzigd sinds de momentopname waarmee
  // de ronde begon. Is een onderdeel intussen lokaal gewijzigd, dan wordt de (oudere) cloudrespons niet toegepast en
  // blijven basisversie en basiswaarde van vóór de ronde staan. De volgende ronde voegt dan lokaal en cloud samen met de
  // gewone 3-wegs logica (zonder iets blind te overschrijven).
  // snapshot/current: volledige data-objecten; result: uitkomst van runAccountSync; prevBase/prevBaseValues: vóór de ronde.
  function deferChangedPulls({ snapshot, current, result, prevBase = {}, prevBaseValues = {} }) {
    const S = sectionsOf(snapshot), C = sectionsOf(current);
    const pulls = {}, base = { ...result.base }, baseValues = { ...result.baseValues }, deferred = [];
    for (const s of Object.keys(result.pulls || {})) {
      const changed = hasOwn(C, s) !== hasOwn(S, s) || hashValue(C[s]) !== hashValue(S[s]);
      if (!changed) { pulls[s] = result.pulls[s]; continue; }
      deferred.push(s);
      if (prevBase[s]) base[s] = prevBase[s]; else delete base[s];
      if (hasOwn(prevBaseValues, s)) baseValues[s] = prevBaseValues[s]; else delete baseValues[s];
    }
    return { ...result, pulls, base, baseValues, deferred };
  }

  // Legacy-route (één payload): alle onderdelen samenvoegen; meta/settings blijven lokaal.
  function mergeData(base, local, remote, { onConflict = 'report' } = {}) {
    const L = sectionsOf(local), R = sectionsOf(remote), B = base ? sectionsOf(base) : null;
    const out = { ...local }; const conflicts = [];
    for (const s of [...new Set([...Object.keys(L), ...Object.keys(R)])]) {
      const m = mergeSection(B ? (hasOwn(B, s) ? B[s] : undefined) : undefined, hasOwn(L, s) ? L[s] : undefined, hasOwn(R, s) ? R[s] : undefined, { section:s, onConflict });
      if (m.value === undefined) delete out[s]; else out[s] = m.value;
      m.conflicts.forEach(c => conflicts.push(`${s}${c && c !== '(onderdeel)' ? (c.startsWith('[') ? '' : '.') + c : ''}`));
    }
    return { ok: conflicts.length === 0, value: out, conflicts };
  }

  return { syncRoute, shouldEnable, validSection, SKIP_KEYS, LEGACY_SECTION, hashValue, isEmptyValue, sectionsOf, planSections, classifyError, createCloud, runAccountSync, CloudError, merge3, mergeSection, mergeData, deferChangedPulls };
});
