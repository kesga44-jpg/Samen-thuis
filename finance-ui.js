(function () {
  // Interface van het financiële systeem: tabbladen, inkomensbevestiging, maandverdeling, potjes, reserveringen.
  // Alle berekeningen komen uit finance-plan-core.js; deze module bevat alleen weergave en aanroepen naar Supabase.
  const F = globalThis.SamenThuisFinance;
  const L = globalThis.SamenThuisBudgetLedger;
  const R = globalThis.SamenThuisRabobankPots;
  if (!F || !L || !R) return;

  const state = {
    month: new Date().toISOString().slice(0, 7), ctx: null, busy: false, notice: '',
    remote: { status: 'idle', householdId: '', allMembers: [], members: [], incomes: [], distributions: [], loadedAt: 0, error: '' },
    personal: { loaded: false, pots: [], expenses: [] }
  };
  const esc = value => String(value ?? '').replace(/[&<>'"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[c]));
  const eur = cents => new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR' }).format((Number(cents) || 0) / 100);
  const stamp = value => value ? new Intl.DateTimeFormat('nl-NL', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '';
  const toCents = value => { try { return L.cents(String(value).trim() || '0'); } catch (_) { return NaN; } };
  const uid = () => state.ctx?.auth.session()?.user?.id || '';

  // ---- Identiteitsvergrendeling (opdracht 7) --------------------------------------------------------
  // Een handeling (laden, opslaan, bevestigen) legt bij de start vast voor welk account en welke dataset hij geldt.
  // Vóór elk verzoek: het token moet van precies dat account zijn; na elk antwoord: is de identiteit intussen
  // gewijzigd (wissel, afmelden, ander huishouden), dan wordt het antwoord weggegooid en verder niets geschreven.
  // Een herlaadbeurt is geen bewijs dat een al verzonden verzoek is geannuleerd; de server verwerkt het dan onder het
  // token waarmee het is verzonden (het oude account), nooit onder het nieuwe.
  const staleIdentity = () => Object.assign(new Error('Account of huishouden is intussen gewijzigd; er is niets opgeslagen of toegepast.'), { name: 'StaleIdentity', stale: true });
  function identityLock() {
    const id = globalThis.SamenThuisIdentity?.current?.() || null;
    return { uid: uid(), identityKey: id ? id.key : null, householdId: id && id.mode === 'account' ? id.householdId : null };
  }
  function assertLock(lock) {
    const I = globalThis.SamenThuisIdentity;
    if (!lock || !lock.uid || I?.switching?.() || uid() !== lock.uid) throw staleIdentity();
    if (I?.current && (I.current()?.key ?? null) !== lock.identityKey) throw staleIdentity();
  }

  // ---- Netwerk -----------------------------------------------------------------------------------
  async function api(path, options = {}, lock = identityLock()) {
    const auth = state.ctx.auth;
    assertLock(lock);
    const session = await auth.ready();
    if (!session?.access_token) throw Object.assign(new Error('Niet aangemeld'), { status: 401 });
    if (session.user?.id !== lock.uid) throw staleIdentity(); // nooit met het token van een ander account verzenden
    assertLock(lock);
    const response = await fetch(`${auth.base()}${path}`, { ...options, headers: { ...auth.headers(session.access_token), ...(options.headers || {}) } });
    const body = response.status === 204 ? null : await response.json().catch(() => null);
    assertLock(lock); // laat antwoord van een vorige identiteit: niet gebruiken
    if (!response.ok) throw Object.assign(new Error(body?.message || `Fout (${response.status})`), { status: response.status, code: body?.code });
    return body;
  }
  // RPC's met een huishouden: alleen het huishouden van de actieve identiteit (accountsync), nooit een ander.
  function rpc(name, args, lock = identityLock()) {
    if (lock.householdId && args && args.p_household && args.p_household !== lock.householdId) return Promise.reject(staleIdentity());
    return api(`/rest/v1/rpc/${name}`, { method: 'POST', body: JSON.stringify(args) }, lock);
  }
  const friendly = error => error.stale ? error.message : error.code === '40001' || /Versieconflict/.test(error.message)
    ? 'Er is ondertussen iets gewijzigd op een ander apparaat. De gegevens zijn ververst; controleer en probeer opnieuw.'
    : error.code === 'PGRST202' || error.code === 'PGRST205' || error.status === 404
      ? 'De financiële databasemigratie is nog niet toegepast. Er is niets opgeslagen.'
      : error.message;

  async function loadRemote(force = false) {
    const remote = state.remote, session = state.ctx.auth.session();
    if (!session?.user?.id) { remote.status = 'signedout'; return false; }
    if (remote.busy || (!force && remote.status === 'ready' && Date.now() - remote.loadedAt < 20000)) return false;
    const lock = identityLock();
    // Gegevens van een vorig account nooit laten staan.
    if (remote.uid && remote.uid !== lock.uid) Object.assign(remote, { householdId: '', allMembers: [], members: [], incomes: [], distributions: [], status: 'idle', loadedAt: 0 });
    remote.busy = true;
    const before = JSON.stringify([remote.allMembers, remote.members, remote.incomes, remote.distributions]);
    try {
      const own = await api(`/rest/v1/household_members?select=household_id&user_id=eq.${encodeURIComponent(lock.uid)}${lock.householdId ? '&household_id=eq.' + encodeURIComponent(lock.householdId) : ''}&order=joined_at.asc&limit=1`, {}, lock);
      const householdId = own?.[0]?.household_id;
      if (!householdId) { remote.status = 'nohousehold'; return false; }
      // Accountsync actief: alleen het huishouden van deze identiteit; is het lidmaatschap anders, dan niets tonen.
      if (lock.householdId && householdId !== lock.householdId) throw staleIdentity();
      const hid = encodeURIComponent(householdId);
      const [members, incomes, distributions] = await Promise.all([
        api(`/rest/v1/household_members?select=user_id,role,finance_participant&household_id=eq.${hid}`, {}, lock),
        api(`/rest/v1/finance_income_months?select=*&household_id=eq.${hid}`, {}, lock),
        api(`/rest/v1/finance_distributions?select=*&household_id=eq.${hid}&order=month.asc,revision.asc`, {}, lock)
      ]);
      assertLock(lock);
      Object.assign(remote, { uid: lock.uid, householdId, allMembers: members || [], members: (members || []).filter(item => item.finance_participant).map(item => item.user_id).sort(), incomes: incomes || [], distributions: distributions || [], status: 'ready', error: '', loadedAt: Date.now() });
      await loadPersonal(lock);
      return JSON.stringify([remote.members, remote.incomes, remote.distributions]) !== before;
    } catch (error) {
      remote.status = error.stale ? 'error' : error.code === 'PGRST205' || error.status === 404 ? 'migration' : 'error';
      remote.error = friendly(error);
      return false;
    } finally { remote.busy = false; }
  }

  // Privé-potjes en -uitgaven (personal_preferences.finance_config). base = laatst geladen/bevestigde versie: basis voor
  // samenvoegen en voorwaardelijk opslaan (finance-conflict-core.js savePersonalConfig). Nooit stil overschrijven.
  const FC = globalThis.SamenThuisFinanceConflicts, HSC = globalThis.SamenThuisHouseholdSync;
  const personalValue = () => ({ pots: state.personal.pots, expenses: state.personal.expenses });
  function applyPersonal(config) {
    state.personal.pots = (config.pots || []).map(F.normalizePot);
    state.personal.expenses = Array.isArray(config.expenses) ? config.expenses : [];
  }
  // Versiekenmerk van de privé-instellingen. Met migratie 20261124 (finance_revision): 'rev:<n>', door de server
  // opgehoogd, opgeslagen via save_finance_config (geen ABA). Zonder die migratie: terugval op updated_at met een
  // voorwaardelijke PATCH (oude route). De keuze wordt per paginalading onthouden.
  let personalRoute = null; // 'rev' | 'ts'
  const revToken = n => 'rev:' + String(n);
  const missingColumn = error => error && (error.code === '42703' || error.code === 'PGRST204' || /finance_revision/.test(String(error.message || '')));
  async function fetchPersonalRow(lock = identityLock()) {
    const where = `user_id=eq.${encodeURIComponent(lock.uid)}&limit=1`;
    if (personalRoute !== 'ts') {
      try {
        const rows = await api(`/rest/v1/personal_preferences?select=finance_config,finance_revision,updated_at&${where}`, {}, lock);
        personalRoute = 'rev';
        const row = rows?.[0];
        return row ? { finance_config: row.finance_config, updated_at: revToken(row.finance_revision ?? 0) } : null;
      } catch (error) {
        if (!missingColumn(error)) throw error;
        personalRoute = 'ts';
      }
    }
    const rows = await api(`/rest/v1/personal_preferences?select=finance_config,updated_at&${where}`, {}, lock);
    return rows?.[0] || null;
  }
  async function saveRevision(value, expected, lock) {
    const rows = await rpc('save_finance_config', { p_expected_revision: expected, p_config: value }, lock);
    const row = Array.isArray(rows) ? rows[0] : null;
    return row && row.out_revision != null ? { finance_config: row.out_config, updated_at: revToken(row.out_revision) } : null;
  }
  async function loadPersonal(lock = identityLock()) {
    // Privé-potjes horen bij één account: na een (nog niet herladen) wissel nooit de vorige set tonen of gebruiken.
    if (state.personal.uid && state.personal.uid !== lock.uid) state.personal = { loaded: false, pots: [], expenses: [] };
    if (state.personal.loaded) return;
    try {
      const row = await fetchPersonalRow(lock);
      assertLock(lock);
      const config = row?.finance_config || {};
      applyPersonal(config);
      state.personal.base = JSON.parse(JSON.stringify(config));
      state.personal.uid = lock.uid;
      state.personal.loaded = true;
    } catch (_) { /* kolom ontbreekt zolang de migratie niet is toegepast, of de identiteit is gewijzigd */ }
  }
  async function savePersonal(override) {
    // Eén vergrendeling voor de hele ronde lezen → vergelijken → voorwaardelijk schrijven (alle verzoeken, ook herhalingen).
    const lock = identityLock();
    assertLock(lock);
    if (state.personal.uid && state.personal.uid !== lock.uid) throw staleIdentity();
    const local = override || personalValue();
    const result = await FC.savePersonalConfig({
      merge3: HSC.merge3, hashValue: HSC.hashValue, base: state.personal.base, local,
      fetchRow: () => fetchPersonalRow(lock),
      patchIf: async (value, updatedAt) => {
        if (String(updatedAt).startsWith('rev:')) return saveRevision(value, Number(String(updatedAt).slice(4)), lock);
        const rows = await api(`/rest/v1/personal_preferences?user_id=eq.${encodeURIComponent(lock.uid)}&updated_at=eq.${encodeURIComponent(updatedAt)}`, {
          method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ finance_config: value, updated_at: new Date().toISOString() })
        }, lock);
        return Array.isArray(rows) && rows.length === 1 ? rows[0] : null;
      },
      insertIfAbsent: async value => {
        if (personalRoute === 'rev') return saveRevision(value, 0, lock);
        const rows = await api('/rest/v1/personal_preferences?on_conflict=user_id', {
          method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=representation' }, body: JSON.stringify({ user_id: lock.uid, finance_config: value })
        }, lock);
        return Array.isArray(rows) && rows.length ? rows[0] : null;
      }
    });
    assertLock(lock); // uitkomst van een vorige identiteit: lokale staat niet aanpassen
    if (result.ok) {
      state.personal.base = JSON.parse(JSON.stringify(result.value));
      applyPersonal(result.value);
      state.personal.conflict = null;
      if (result.merged) state.notice = 'Je privé-potjes zijn samengevoegd met wijzigingen van een ander apparaat.';
      return result;
    }
    if (result.conflict) {
      state.personal.conflict = result.conflict;
      state.notice = 'Je privé-potjes of -uitgaven zijn intussen op een ander apparaat anders gewijzigd. Er is niets overschreven; kies hieronder welke versie geldt.';
      return result;
    }
    throw new Error('Opslaan van je privé-potjes lukte niet door gelijktijdige wijzigingen. Probeer het opnieuw.');
  }
  // Expliciete keuze bij een conflict: per conflicterend veld deze of de andere waarde; overige verschillen samengevoegd.
  async function resolvePersonalConflict(side) {
    const c = state.personal.conflict;
    if (!c) return;
    assertLock(identityLock());
    if (state.personal.uid && state.personal.uid !== uid()) throw staleIdentity();
    const choices = Object.fromEntries(c.paths.map(p => [p, side]));
    const r = FC.resolveValue({ merge3: HSC.merge3, hashValue: HSC.hashValue, base: c.base, local: c.local, remote: c.remote, choices });
    state.personal.base = JSON.parse(JSON.stringify(c.remote));   // de andere versie is nu bekend en gezien
    state.personal.conflict = null;
    applyPersonal(r.value);
    await savePersonal(r.value);
  }

  // ---- Afgeleide gegevens ---------------------------------------------------------------------------
  function peopleList() {
    const ctx = state.ctx, remote = state.remote, me = uid();
    const names = ctx.names();
    if (remote.status !== 'ready') {
      const planned = ctx.budget().incomes || {};
      return ['Kees', 'Daphne'].map(key => ({ key, label: key, netCents: Math.round((Number(planned[key]) || 0) * 100), entered: false, confirmed: false }));
    }
    const others = remote.members.filter(id => id !== me);
    const profiles = globalThis.SamenThuisProfile25?.getHousehold?.() || [];
    const memberName = id => { const profile = profiles.find(p => p.userId === id); return profile ? globalThis.SamenThuisProfile25.displayName(profile) : ''; };
    return remote.members.map(userId => {
      const row = remote.incomes.find(item => item.user_id === userId && item.month === state.month);
      return {
        key: userId, label: userId === me ? names.self : (memberName(userId) || `Huishoudlid ${others.indexOf(userId) + 1}`), netCents: row ? Number(row.net_cents) : 0,
        entered: Boolean(row), confirmed: Boolean(row?.confirmed_at), row, own: userId === me
      };
    });
  }

  function evaluation() {
    const ctx = state.ctx, budget = ctx.budget(), ledger = ctx.ledger();
    const latest = state.remote.distributions.filter(row => row.month === state.month).sort((a, b) => b.revision - a.revision)[0];
    const bp = F.shareBp(Number.isFinite(Number(budget.contributionPct)) ? budget.contributionPct : 0);
    const people = peopleList();
    return {
      people, latest, evaluation: F.evaluateMonth({
        month: state.month, shareBp: bp, people, lines: F.allocationLines(budget, state.month, ledger),
        distribution: latest ? { revision: latest.revision, inputHash: latest.input_hash } : null,
        processed: Boolean(latest && ledger.incomes?.some(item => item.id === `dist:${state.month}:r${latest.revision}`))
      }), reservations: F.reservationOverview(ledger, ledger.recurringBills, state.month, ctx.today())
    };
  }

  // ---- Weergave --------------------------------------------------------------------------------------
  const statusBox = e => `<div class="fin-status fin-status-${e.status}" role="status"><span class="fin-icon" aria-hidden="true">${F.STATUS_ICON[e.status]}</span>
    <div><strong>${F.STATUS_TEXT[e.status]}</strong>${e.reasons.length ? `<ul>${e.reasons.map(r => `<li>${esc(r)}</li>`).join('')}</ul>` : '<p>De berekening is sluitend.</p>'}</div></div>
    <div class="fin-status fin-status-${e.processing === 'processed' || e.processing === 'confirmed' ? 'green' : 'orange'}" role="status"><div><strong>Verwerking: ${F.PROCESSING_TEXT[e.processing]}</strong></div></div>`;

  function incomeCard(person) {
    const row = person.row;
    const state_ = !person.entered ? 'Nog niet ingevoerd' : person.confirmed ? `Bevestigd door ${esc(person.label)} op ${stamp(row.confirmed_at)}` : 'Ingevoerd, nog niet bevestigd';
    const entered = row ? `<small>Ingevoerd ${stamp(row.entered_at)}</small>` : '';
    const form = person.own ? `<form class="fin-income-form" data-fin-income-form>
        <label>Mijn netto-inkomen deze maand (€)<input name="net" inputmode="decimal" autocomplete="off" value="${person.entered ? (person.netCents / 100).toFixed(2) : ''}" required></label>
        <div class="fin-actions"><button type="submit" class="secondary">Bedrag opslaan</button>
        <button type="button" class="primary" data-fin-confirm-income ${person.entered && !person.confirmed ? '' : 'disabled'}>Ik bevestig mijn inkomen</button></div></form>`
      : `<p class="muted">Alleen ${esc(person.label)} kan dit inkomen invoeren en bevestigen.</p>`;
    return `<article class="fin-card fin-income ${person.confirmed ? 'is-confirmed' : ''}"><h3>${esc(person.label)}</h3><b>${person.entered ? eur(person.netCents) : '—'}</b>
      <p class="fin-pill ${person.confirmed ? 'ok' : 'wait'}">${person.confirmed ? '✔ ' : '○ '}${state_}</p>${entered}${form}</article>`;
  }

  function calcTable(e) {
    const rows = e.persons.map(p => `<tr><th scope="row">${esc(p.label)}</th><td>${eur(p.netCents)}</td><td>${eur(p.contributionCents)}</td><td>${eur(p.personalCents)}</td></tr>`).join('');
    return `<div class="fin-table-wrap"><table class="fin-table"><caption class="sr-only">Bijdrage per persoon</caption>
      <thead><tr><th>Persoon</th><th>Netto-inkomen</th><th>Gezamenlijke bijdrage (${(e.shareBp / 100).toLocaleString('nl-NL')}%)</th><th>Persoonlijk resterend</th></tr></thead>
      <tbody>${rows}</tbody><tfoot><tr><th scope="row">Totaal gezamenlijk budget</th><td></td><td><b>${eur(e.totalContributionCents)}</b></td><td></td></tr></tfoot></table></div>`;
  }

  function allocationChart(e) {
    const groups = [['fixed','Vaste lasten'],['saving','Sparen'],['investment','Beleggen'],['reservation','Reserveringen']].map(([kind,label])=>({label,cents:e.lines.filter(line=>line.kind===kind).reduce((sum,line)=>sum+Math.max(0,Number(line.cents)||0),0)}));
    const total=groups.reduce((sum,g)=>sum+g.cents,0);
    if (!total) return '';
    return `<section class="fin-card st-allocation-chart"><h3>Verdeling geplande allocaties</h3><p class="muted">Totaal ${eur(total)} · geen werkelijke uitgaven</p>${groups.filter(g=>g.cents>0).map(g=>`<div class="st-allocation-row"><div><span>${esc(g.label)}</span><strong>${eur(g.cents)}</strong></div><progress aria-label="${esc(g.label)}" max="${total}" value="${g.cents}"></progress></div>`).join('')}</section>`;
  }

  function allocationTable(e, reservations) {
    const rows = e.lines.map(line => `<tr><th scope="row">${esc(line.name)}<small> ${{ fixed: 'vast', saving: 'sparen', investment: 'beleggen', reservation: 'reservering' }[line.kind] || ''}</small></th><td>${eur(line.cents)}</td></tr>`).join('');
    return `<div class="fin-table-wrap"><table class="fin-table"><caption>Vaste gezamenlijke allocaties</caption><tbody>${rows || '<tr><td colspan="2">Nog geen vaste allocaties.</td></tr>'}</tbody>
      <tfoot><tr><th scope="row">Totaal vaste allocaties</th><td>${eur(e.fixedTotalCents)}</td></tr>
      <tr><th scope="row">Waarvan reserveringen</th><td>${eur(reservations.reservedCents)}</td></tr>
      <tr class="fin-remainder"><th scope="row">${esc(e.remainderName)} (restbedrag)</th><td><b>${eur(e.remainderCents)}</b></td></tr></tfoot></table></div>`;
  }

  function shortfallBox(e) {
    if (!e.shortfallCents) return '';
    return `<div class="fin-shortfall" role="alert"><strong>Tekort: ${eur(e.shortfallCents)}</strong>
      <p>De gezamenlijke bijdrage (${eur(e.totalContributionCents)}) dekt de vaste allocaties (${eur(e.fixedTotalCents)}) niet. Er wordt niets automatisch verlaagd of uit een buffer gehaald. Pas zelf bedragen of het percentage aan, of stel de verdeling uit.</p>
      <ul>${e.shortfallItems.map(item => `<li>${esc(item.name)}: ${eur(item.cents)}, daarvan niet gedekt ${eur(item.uncoveredCents)}</li>`).join('')}</ul></div>`;
  }

  function distributionPanel(data) {
    const e = data.evaluation, latest = data.latest;
    const history = state.remote.distributions.filter(row => row.month === state.month).map(row =>
      `<li>Revisie ${row.revision} (${row.kind === 'original' ? 'oorspronkelijk' : 'correctie'}) bevestigd door ${esc(row.confirmed_by === uid() ? state.ctx.names().self : state.ctx.names().other)} op ${stamp(row.confirmed_at)}${row.reason ? ` — ${esc(row.reason)}` : ''}</li>`).join('');
    const correction = latest && e.distributionState === 'stale';
    return `<section class="fin-card"><h3>Maandverdeling controleren en bevestigen</h3>
      <p class="muted">De verdeling rond de 26e is een verwachte datum, geen automatische verwerking. Eén van jullie bevestigt; de ander hoeft dat niet te herhalen.</p>
      ${correction ? '<label class="fin-reason">Reden van de correctie<input data-fin-reason maxlength="240" placeholder="Bijvoorbeeld: percentage aangepast" required></label>' : ''}
      <button type="button" class="primary" data-fin-confirm-distribution ${e.canConfirm && state.remote.members.includes(uid()) && !state.busy ? '' : 'disabled'}>${correction ? 'Correctie definitief vastleggen' : 'Verdeling definitief bevestigen'}</button>
      ${!e.canConfirm && e.status === 'red' ? '<p class="muted">Definitief bevestigen is geblokkeerd zolang er een tekort is.</p>' : ''}
      ${history ? `<h4>Vastgelegd</h4><ul class="fin-history">${history}</ul>` : ''}</section>`;
  }

  function participationPanel() {
    const remote = state.remote;
    if (remote.status !== 'ready' || !remote.allMembers?.some(m => m.user_id === uid() && m.role === 'owner')) return '';
    const profiles = globalThis.SamenThuisProfile25?.getHousehold?.() || [];
    return `<section class="fin-card"><h3>Financiële deelnemers</h3><p class="muted">Deelname bepaalt wie meetelt in de maandverdeling, niet wie gezamenlijke financiën kan inzien.</p>${remote.allMembers.map((m,i) => {
      const p = profiles.find(p => p.userId === m.user_id);
      const name = m.user_id === uid() ? state.ctx.names().self : (p && globalThis.SamenThuisProfile25.displayName(p)) || 'Huishoudlid ' + (i+1);
      return `<div class="fin-row"><strong>${esc(name)}</strong><button type="button" class="secondary" data-fin-participant="${esc(m.user_id)}" ${state.busy ? 'disabled' : ''}>${m.finance_participant ? 'Deelname stoppen' : 'Laten deelnemen'}</button></div>`;
    }).join('')}</section>`;
  }

  function verdelingPane() {
    const ctx = state.ctx, remote = state.remote, data = evaluation(), e = data.evaluation;
    const notices = { signedout: 'Meld je aan via Instellingen om je inkomen te bevestigen. Zonder account zie je alleen een voorlopige berekening uit de verwachte inkomens.',
      nohousehold: 'Je account is nog niet gekoppeld aan een huishouden. Maak of koppel een huishouden in Instellingen.',
      migration: remote.error, error: remote.error, loading: 'Gegevens laden…' };
    const notice = notices[remote.status] || (remote.status === 'idle' ? notices.loading : '');
    const ordered = [...data.people].sort((a, b) => Number(Boolean(b.own)) - Number(Boolean(a.own)));
    const budget = ctx.budget();
    return `<div class="fin-grid">
      ${notice ? `<p class="fin-note" role="status">${esc(notice)}</p>` : ''}${state.notice ? `<p class="fin-note" role="status">${esc(state.notice)}</p>` : ''}${state.personal.conflict ? `<div class="button-row" data-fin-personal-conflict><button class="secondary" type="button" data-fin-personal-resolve="local">Mijn versie bewaren</button><button class="secondary" type="button" data-fin-personal-resolve="remote">Andere versie gebruiken</button></div>` : ''}
      <label class="fin-month">Maand<input type="month" data-fin-month value="${esc(state.month)}"></label>
      ${participationPanel()}
      ${statusBox(e)}
      <section class="fin-card"><h3>Gezamenlijk afdraagpercentage</h3>
        <form class="fin-percent" data-fin-percent><label>Percentage van het eigen netto-inkomen voor financiële deelnemers<input name="pct" inputmode="decimal" value="${esc(String(budget.contributionPct ?? 0).replace('.', ','))}"></label>
        <button class="secondary" type="submit">Percentage opslaan</button></form>
        <p class="muted">Eén percentage voor alle financiële deelnemers; de bedragen verschillen door het inkomen. Aanpassen herberekent alles direct en voert nooit zelf een verdeling uit.</p></section>
      <div class="fin-two">${ordered.map(incomeCard).join('')}</div>
      ${allocationChart(e)}<section class="fin-card"><h3>Berekening</h3>${calcTable(e)}${shortfallBox(e)}${allocationTable(e, data.reservations)}</section>
      ${distributionPanel(data)}</div>`;
  }

  function potRow(pot, personal) {
    const flags = [pot.kind === 'saving' ? 'Sparen' : pot.kind === 'investment' ? 'Beleggen' : 'Vast', pot.scope === 'personal' || personal ? 'Persoonlijk' : 'Gezamenlijk', pot.active ? 'Actief' : 'Gepauzeerd'];
    return `<article class="fin-row"><div><strong>${esc(pot.name)}</strong><small>${flags.join(' · ')}${pot.startDate ? ` · vanaf ${esc(pot.startDate)}` : ''}${pot.endDate ? ` · t/m ${esc(pot.endDate)}` : ''}</small></div>
      <b>${eur(pot.monthlyCents)}<small>/mnd</small></b>
      <span class="fin-actions"><button type="button" class="secondary" data-fin-pot-edit="${esc(pot.id)}" ${personal ? 'data-personal="1"' : ''}>Wijzig</button>
      <button type="button" class="secondary" data-fin-pot-toggle="${esc(pot.id)}" ${personal ? 'data-personal="1"' : ''}>${pot.active ? 'Pauzeer' : 'Activeer'}</button></span></article>`;
  }

  function potForm(pot, personal) {
    const p = pot || { id: '', name: '', monthlyCents: 0, kind: 'fixed', scope: personal ? 'personal' : 'joint', active: true, startDate: '', endDate: '' };
    return `<form class="fin-form" data-fin-pot-form ${personal ? 'data-personal="1"' : ''}><input type="hidden" name="id" value="${esc(p.id)}">
      <label>Naam<input name="name" maxlength="80" required value="${esc(p.name)}"></label>
      <label>Maandelijks bedrag (€)<input name="amount" inputmode="decimal" required value="${(p.monthlyCents / 100).toFixed(2)}"></label>
      ${personal ? '' : `<label>Type<select name="kind"><option value="fixed" ${p.kind === 'fixed' ? 'selected' : ''}>Vast potje</option><option value="saving" ${p.kind === 'saving' ? 'selected' : ''}>Sparen</option><option value="investment" ${p.kind === 'investment' ? 'selected' : ''}>Beleggen</option></select></label>`}
      <label>Startdatum (optioneel)<input type="date" name="startDate" value="${esc(p.startDate)}"></label>
      <label>Einddatum (optioneel)<input type="date" name="endDate" value="${esc(p.endDate)}"></label>
      <label class="fin-check"><input type="checkbox" name="active" ${p.active ? 'checked' : ''}> Actief</label>
      <button class="primary" type="submit">${pot ? 'Wijzigingen bewaren' : 'Potje toevoegen'}</button></form>`;
  }

  function rabobankPotCard(pot) {
    const balance = pot.balanceCents === null ? 'Saldo nog invullen' : eur(pot.balanceCents);
    const coverage = pot.coverageCents === null ? '—' : eur(pot.coverageCents);
    const coverageClass = pot.coverageCents !== null && pot.coverageCents < 0 ? 'is-negative' : '';
    const contents = pot.bills.length
      ? `<ul class="fin-rabo-bill-list">${pot.bills.map(bill => `<li>${esc(bill.name)} <small>${eur(bill.amountCents)} · ${esc(bill.frequency)}</small></li>`).join('')}</ul>`
      : '<p class="muted">Nog geen terugkerende uitgaven aan dit potje gekoppeld.</p>';
    const next = pot.nextDate ? `${esc(pot.nextDate)} · ${esc(pot.nextName)}` : 'Geen geplande betaling';
    return `<article class="fin-card fin-rabo-pot ${coverageClass}">
      <header><div><h4>${esc(pot.name)}</h4><p class="muted">${esc(pot.note || 'Doel en inhoud bepalen jullie zelf.')}</p></div><span class="fin-pill ${pot.assignedCount ? 'ok' : 'wait'}">${pot.assignedCount} gekoppeld</span></header>
      <dl class="fin-rabo-metrics">
        <div><dt>Huidig saldo</dt><dd>${balance}</dd></div>
        <div><dt>Maandelijks reserveren</dt><dd>${eur(pot.monthlyCents)}</dd></div>
        <div><dt>Jaarbehoefte</dt><dd>${eur(pot.annualCents)}</dd></div>
        <div><dt>Na komende maand</dt><dd>${coverage}</dd></div>
      </dl>
      <p class="fin-rabo-next"><strong>Eerstvolgende betaling:</strong> ${next}</p>
      <div><strong>Inhoud</strong>${contents}</div>
      <details class="fin-rabo-edit"><summary>Saldo en doel/invulling wijzigen</summary>
        <form class="fin-form" data-rabobank-pot-form>
          <input type="hidden" name="potId" value="${esc(pot.id)}">
          <label>Rabobank-saldo (€)<input name="balance" inputmode="decimal" placeholder="Bijv. 150,00" value="${pot.balanceCents === null ? '' : (pot.balanceCents / 100).toFixed(2)}"></label>
          <label>Doel / inhoud (optioneel)<input name="note" maxlength="240" value="${esc(pot.note)}" placeholder="Bijv. alleen vaste abonnementen"></label>
          <button type="submit" class="secondary">Potje bewaren</button>
        </form>
      </details>
    </article>`;
  }

  function rabobankPotjesPane() {
    const budget = state.ctx.budget(), ledger = state.ctx.ledger();
    const pots = R.overview({
      saved: budget.rabobankPots, bills: ledger.recurringBills, month: state.month, finance: F, ledger: L
    });
    const unassigned = (ledger.recurringBills || []).filter(bill => bill.active !== false && !R.isId(bill.rabobankPotId));
    const assign = unassigned.length ? `<section class="fin-card fin-rabo-unassigned"><h4>Terugkerende uitgaven nog indelen</h4>
      <p class="muted">Bestaande uitgaven zijn niet automatisch verplaatst. Kies zelf het Rabobank-potje; pas daarna telt de uitgave mee in dit overzicht.</p>
      <div class="fin-list">${unassigned.map(bill => `<form class="fin-rabo-assign" data-rabobank-bill-form>
        <strong>${esc(bill.name)}</strong><small>${eur(bill.amountCents)} · ${esc(bill.frequency)}</small>
        <input type="hidden" name="billId" value="${esc(bill.id)}">
        <label class="sr-only" for="rabo-${esc(bill.id)}">Rabobank-potje voor ${esc(bill.name)}</label>
        <select id="rabo-${esc(bill.id)}" name="potId" required>${R.options('', 'Kies potje').map(option => `<option value="${esc(option.value)}"${option.selected ? ' selected' : ''}>${esc(option.label)}</option>`).join('')}</select>
        <button type="submit" class="secondary">Koppelen</button>
      </form>`).join('')}</div></section>` : '';
    return `<section class="fin-card fin-rabo-intro"><h3>Rabobank-potjes</h3>
      <p class="muted">Dit is een overzicht van jullie bestaande Rabobank-potjes. Saldi vul je zelf in; Samen Thuis maakt geen bankmutaties. Een bedragstijging bij een gekoppelde vaste last verandert direct de benodigde reservering en de dekking, niet het ingevoerde banksaldo.</p></section>
      <div class="fin-rabo-grid">${pots.map(rabobankPotCard).join('')}</div>${assign}`;
  }

  function potjesPane() {
    const budget = state.ctx.budget(), data = evaluation(), e = data.evaluation;
    const pots = F.ensureRemainderPot((budget.finPots || []).map(F.normalizePot)).filter(pot => pot.kind !== 'remainder');
    const editId = state.editPot, editing = pots.find(pot => pot.id === editId && !state.editPersonal);
    const personalEdit = state.personal.pots.find(pot => pot.id === editId && state.editPersonal);
    // Rabobank-potjes zijn het primaire overzicht. De bestaande planning blijft beschikbaar,
    // maar wordt niet langer als een tweede, verwarrende potjeslijst gepresenteerd.
    return `<div class="fin-grid fin-rabo-page">${rabobankPotjesPane()}
      <details class="fin-card fin-rabo-legacy">
        <summary>Bestaande budgetplanning en privépotjes behouden</summary>
        <p class="muted">Dit zijn planningscategorieën in Samen Thuis, geen extra Rabobank-potjes. Ze blijven ongewijzigd beschikbaar voor bestaande berekeningen.</p>
        <section class="fin-rabo-legacy-section"><h4>Gezamenlijke planningscategorieën</h4>
          <div class="fin-list">${pots.map(pot => potRow(pot, false)).join('') || '<p class="muted">Nog geen eigen potjes.</p>'}</div>${potForm(editing, false)}</section>
        <section class="fin-rabo-legacy-section"><h4>${esc(e.remainderName)}</h4><b>${eur(e.remainderCents)}</b>
          <p class="muted">Automatisch restbedrag na vaste gezamenlijke allocaties in ${esc(state.month)}. Dit is geen Rabobank-saldo.</p></section>
        <section class="fin-rabo-legacy-section"><h4>Mijn persoonlijke potjes <span class="fin-pill ok">🔒 alleen voor jou zichtbaar</span></h4>
          ${state.remote.status === 'ready' && state.personal.loaded ? `<div class="fin-list">${state.personal.pots.map(pot => potRow(pot, true)).join('') || '<p class="muted">Nog geen persoonlijke potjes.</p>'}</div>${potForm(personalEdit, true)}`
            : '<p class="muted">Meld je aan en pas de databasemigratie toe om privépotjes te bewaren.</p>'}
        </section>
      </details></div>`;
  }
  function vasteLastenPane() {
    const data = evaluation(), r = data.reservations;
    const rows = r.items.map(item => {
      const due = item.due.map(d => `${esc(d.date)} (${esc(d.status)})${item.scope === 'joint' && !d.paid ? ` <button type="button" class="secondary" data-bill-agenda="${esc(item.billId)}" data-bill-date="${esc(d.date)}">Naar agenda</button>` : ''}`).join(', ') || 'geen betaling deze maand';
      return `<tr><th scope="row">${esc(item.name)}<small>${item.scope === 'personal' ? 'persoonlijk' : 'gezamenlijk'}</small></th><td>${eur(item.reservedCents)}</td><td>${eur(item.reservedBalanceCents)}</td><td>${eur(item.spentCents)}</td><td>${due}</td></tr>`;
    }).join('');
    return `<div class="fin-grid" data-fin-slot="vastelasten"><section class="fin-card"><h3>Beschikbaar, gereserveerd en uitgegeven</h3>
      <p class="muted">Een reservering is geen uitgave. Een geregistreerde betaling verbruikt de reservering en telt één keer als uitgave. Zonder bankkoppeling blijft een betaling "gepland" totdat je hem zelf registreert.</p>
      <div class="fin-table-wrap"><table class="fin-table"><thead><tr><th>Vaste last</th><th>Gereserveerd deze maand</th><th>Reservering over</th><th>Uitgegeven deze maand</th><th>Betaling</th></tr></thead>
      <tbody>${rows || '<tr><td colspan="5">Nog geen terugkerende uitgaven.</td></tr>'}</tbody></table></div>
      <p><b>Beschikbaar budget (restbedrag):</b> ${eur(data.evaluation.remainderCents)} · <b>Gereserveerd:</b> ${eur(r.reservedCents)} · <b>Werkelijk uitgegeven:</b> ${eur(r.spentCents)}</p></section></div>`;
  }

  function transactiesPane() {
    const ctx = state.ctx, ledger = ctx.ledger();
    const mine = state.personal.expenses.filter(item => (item.month || item.date.slice(0, 7)) === state.month);
    const linkable = ledger.expenses.filter(item => item.scope !== 'personal').slice(0, 50);
    const targets = [...(ctx.trips() || []).map(trip => ({ module: 'trip', id: trip.id, label: `Reis: ${trip.name}` })), { module: 'auto', id: 'auto', label: 'Auto' }, { module: 'sport', id: 'sport', label: 'Sport' }, { module: 'household', id: 'household', label: 'Huishoudelijke aankoop' }];
    const linked = ledger.expenses.filter(item => (item.links || []).length).slice(0, 20).map(item =>
      `<li>${esc(item.description)} — ${eur(item.amountCents)} → ${(item.links || []).map(link => esc(targets.find(t => t.module === link.module && t.id === link.id)?.label || `${link.module}`)).join(', ')}</li>`).join('');
    return `<div class="fin-grid" data-fin-slot="transacties"><section class="fin-card"><h3>Eén transactieregister</h3>
      <p class="muted">Een uitgave wordt één keer geregistreerd (hieronder). Andere modules tonen dezelfde transactie via een koppeling, zonder duplicaat.</p>
      ${linkable.length ? `<form class="fin-form" data-fin-link-form><label>Transactie<select name="expenseId">${linkable.map(item => `<option value="${esc(item.id)}">${esc(item.date)} · ${esc(item.description)} · ${eur(item.amountCents)}</option>`).join('')}</select></label>
        <label>Koppel aan<select name="target">${targets.map(t => `<option value="${esc(t.module)}|${esc(t.id)}">${esc(t.label)}</option>`).join('')}</select></label><button class="secondary" type="submit">Koppelen</button></form>` : '<p class="muted">Nog geen uitgaven om te koppelen.</p>'}
      ${linked ? `<ul class="fin-history">${linked}</ul>` : ''}</section>
      <section class="fin-card"><h3>Mijn privé-uitgaven <span class="fin-pill ok">🔒 alleen voor jou zichtbaar</span></h3>
      ${state.remote.status === 'ready' && state.personal.loaded ? `<form class="fin-form" data-fin-personal-expense><label>Datum<input type="date" name="date" required value="${esc(ctx.today())}"></label><label>Bedrag (€)<input name="amount" inputmode="decimal" required></label>
        <label>Omschrijving<input name="description" maxlength="160" required></label><label>Persoonlijk potje<select name="potId"><option value="">Geen potje</option>${state.personal.pots.map(pot => `<option value="${esc(pot.id)}">${esc(pot.name)}</option>`).join('')}</select></label><button class="primary" type="submit">Toevoegen</button></form>
        <ul class="fin-history">${mine.map(item => `<li>${esc(item.date)} · ${esc(item.description)} · ${eur(item.amountCents)} <button type="button" class="secondary" data-fin-personal-remove="${esc(item.id)}">Verwijder</button></li>`).join('')}</ul>`
        : '<p class="muted">Meld je aan om privé-uitgaven te bewaren. Ze worden nooit gedeeld met je huisgenoot.</p>'}</section></div>`;
  }

  function beleggenPane() {
    const ctx = state.ctx, ledger = ctx.ledger(), budget = ctx.budget();
    const pots = ctx.pots();
    const deposits = ledger.expenses.filter(item => item.potId === 'pot:investing');
    const overview = F.investmentOverview(ledger, pots, Math.round((Number(budget.investing) || 0) * 100), deposits);
    return `<div class="fin-grid"><section class="fin-card"><h3>Beleggen (gescheiden van sparen)</h3>
      <div class="fin-two"><article class="fin-card"><small>Gepland per maand</small><b>${eur(overview.plannedCents)}</b></article><article class="fin-card"><small>Gereserveerd</small><b>${eur(overview.reservedCents)}</b></article><article class="fin-card"><small>Daadwerkelijk ingelegd</small><b>${eur(overview.investedCents)}</b></article></div>
      <p class="muted">Een geplande of gereserveerde allocatie is nog geen belegde waarde. Bevestig pas een inleg wanneer het geld echt is overgemaakt; er is geen koppeling met een broker.</p>
      <form class="fin-form" data-fin-invest><label>Ingelegd bedrag (€)<input name="amount" inputmode="decimal" required></label><label>Datum<input type="date" name="date" required value="${esc(ctx.today())}"></label><button class="primary" type="submit">Inleg bevestigen</button></form>
      <ul class="fin-history">${deposits.map(item => `<li>${esc(item.date)} · ${eur(item.amountCents)} bevestigde inleg</li>`).join('')}</ul></section></div>`;
  }

  // ---- Montage ---------------------------------------------------------------------------------------
  function mount(ctx) {
    state.ctx = ctx;
    const view = document.querySelector('#view');
    if (!view || view.querySelector('.fin-pane') || !view.querySelector('.budget23')) return;
    // Elk onderdeel is een eigen blok in de weergave; de bestaande subpagina-navigatie (nav-core/nav-groups) toont er één per keer.
    const panes = { verdeling: verdelingPane, potjes: potjesPane, vastelasten: vasteLastenPane, transacties: transactiesPane, beleggen: beleggenPane };
    Object.entries(panes).forEach(([key, build]) => {
      const section = document.createElement('section');
      section.className = 'fin-pane';
      section.dataset.finPane = key;
      section.innerHTML = build();
      view.append(section);
    });
    if (state.remote.status === 'idle' || Date.now() - state.remote.loadedAt > 20000) refresh(false);
  }

  async function refresh(force) {
    const changed = await loadRemote(force);
    const applied = state.ctx.applyDistributions(state.remote.distributions, state.remote.householdId);
    if (changed || applied || state.remote.status !== 'idle' && !state.firstPaint) { state.firstPaint = true; if (!state.typing) state.ctx.render(); }
  }

  function repaint() { state.ctx.render(); }

  async function guarded(action, successNotice) {
    if (state.busy) return;
    state.busy = true; state.notice = '';
    try { await action(); if (successNotice) state.notice = successNotice; }
    catch (error) { state.notice = friendly(error); }
    finally { state.busy = false; await loadRemote(true); state.ctx.applyDistributions(state.remote.distributions, state.remote.householdId); repaint(); }
  }

  document.addEventListener('click', event => {
    const personalChoice = event.target.closest('[data-fin-personal-resolve]');
    if (personalChoice) { resolvePersonalConflict(personalChoice.dataset.finPersonalResolve).then(repaint).catch(error => { state.notice = friendly(error); repaint(); }); return; }
    const ctx = state.ctx; if (!ctx || !document.querySelector('.fin-pane')) return;
    const participant = event.target.closest('[data-fin-participant]');
    if (participant) {
      const remote = state.remote;
      const member = remote.allMembers?.find(m => m.user_id === participant.dataset.finParticipant);
      if (remote.status !== 'ready' || !member || !remote.allMembers.some(m => m.user_id === uid() && m.role === 'owner')) return;
      if (!confirm('Financiële deelname wijzigen? Eerdere vastgelegde verdelingen blijven behouden.')) return;
      guarded(() => rpc('set_finance_participation', {p_household: remote.householdId, p_user: member.user_id, p_enabled: !member.finance_participant}), 'Financiële deelname aangepast.');
      return;
    }
    if (event.target.closest('[data-fin-confirm-income]')) {
      const person = peopleList().find(item => item.own);
      if (!person?.entered) return;
      guarded(() => rpc('finance_confirm_income', { p_household: state.remote.householdId, p_month: state.month, p_expected_net_cents: person.netCents }), 'Je inkomen is bevestigd.');
      return;
    }
    if (event.target.closest('[data-fin-confirm-distribution]')) {
      const data = evaluation(), e = data.evaluation;
      if (!e.canConfirm || !state.remote.members.includes(uid())) return;
      const reason = document.querySelector('[data-fin-reason]')?.value || '';
      if (data.latest && !reason.trim()) { state.notice = 'Geef een reden voor de correctie.'; repaint(); return; }
      if (!confirm(`Maandverdeling ${state.month} definitief bevestigen? Totaal gezamenlijk budget ${eur(e.totalContributionCents)}, restbedrag ${e.remainderName} ${eur(e.remainderCents)}.`)) return;
      guarded(async () => {
        await rpc('finance_confirm_distribution', {
          p_household: state.remote.householdId, p_month: state.month, p_expected_revision: data.latest ? data.latest.revision : 0,
          p_share_bp: e.shareBp, p_input_hash: e.inputHash, p_snapshot: F.distributionSnapshot(e), p_reason: reason.trim()
        });
      }, 'De maandverdeling is definitief vastgelegd en eenmalig verwerkt.');
      return;
    }
    const toggle = event.target.closest('[data-fin-pot-toggle]');
    if (toggle) {
      const personal = Boolean(toggle.dataset.personal), list = personal ? state.personal.pots : ctx.budget().finPots || [];
      const pot = list.find(item => item.id === toggle.dataset.finPotToggle);
      if (pot) { pot.active = pot.active === false; personal ? savePersonal().then(repaint) : (ctx.save(), repaint()); }
      return;
    }
    const edit = event.target.closest('[data-fin-pot-edit]');
    if (edit) { state.editPot = edit.dataset.finPotEdit; state.editPersonal = Boolean(edit.dataset.personal); repaint(); return; }
    const remove = event.target.closest('[data-fin-personal-remove]');
    if (remove) { state.personal.expenses = state.personal.expenses.filter(item => item.id !== remove.dataset.finPersonalRemove); savePersonal().then(repaint); }
  });

  document.addEventListener('change', event => {
    if (event.target.matches('[data-fin-month]') && /^\d{4}-\d{2}$/.test(event.target.value)) { state.month = event.target.value; state.notice = ''; repaint(); }
  });
  document.addEventListener('focusin', event => { state.typing = event.target.matches?.('.fin-pane input'); });
  document.addEventListener('focusout', () => { state.typing = false; });

  document.addEventListener('submit', event => {
    const ctx = state.ctx; if (!ctx || !event.target.closest('.fin-pane')) return;
    const form = event.target, values = Object.fromEntries(new FormData(form));
    if (form.matches('[data-fin-income-form]')) {
      event.preventDefault();
      const cents = toCents(values.net);
      if (!Number.isFinite(cents) || cents < 0) { state.notice = 'Vul een geldig bedrag in, bijvoorbeeld 2450,00.'; repaint(); return; }
      guarded(() => rpc('finance_set_income', { p_household: state.remote.householdId, p_month: state.month, p_net_cents: cents }), 'Je inkomen is opgeslagen. Controleer het bedrag en bevestig het zelf.');
    } else if (form.matches('[data-fin-percent]')) {
      event.preventDefault();
      try { F.shareBp(values.pct); } catch (error) { state.notice = error.message; repaint(); return; }
      ctx.budget().contributionPct = Number(String(values.pct).replace(',', '.'));
      ctx.save(); state.notice = 'Percentage opgeslagen. Alles is opnieuw berekend; er is niets automatisch verwerkt.'; repaint();
    } else if (form.matches('[data-rabobank-pot-form]')) {
      event.preventDefault();
      const rawBalance = String(values.balance || '').trim();
      const balanceCents = rawBalance ? toCents(rawBalance) : null;
      if (balanceCents !== null && !Number.isFinite(balanceCents)) { state.notice = 'Vul een geldig Rabobank-saldo in.'; repaint(); return; }
      try {
        const budget = ctx.budget();
        budget.rabobankPots = R.saveRecord(budget.rabobankPots, { id: values.potId, balanceCents, note: values.note });
        ctx.save(); state.notice = 'Rabobank-potje bijgewerkt.'; repaint();
      } catch (error) { state.notice = error.message || 'Het Rabobank-potje kon niet worden bijgewerkt.'; repaint(); }
    } else if (form.matches('[data-rabobank-bill-form]')) {
      event.preventDefault();
      if (!R.isId(values.potId)) { state.notice = 'Kies een Rabobank-potje.'; repaint(); return; }
      const bill = ctx.ledger().recurringBills.find(item => item.id === values.billId);
      if (!bill) { state.notice = 'Deze terugkerende uitgave bestaat niet meer.'; repaint(); return; }
      bill.rabobankPotId = values.potId;
      ctx.save(); state.notice = 'Terugkerende uitgave gekoppeld aan Rabobank-potje.'; repaint();
    } else if (form.matches('[data-fin-pot-form]')) {
      event.preventDefault();
      const personal = Boolean(form.dataset.personal), cents = toCents(values.amount);
      if (!Number.isFinite(cents)) { state.notice = 'Vul een geldig bedrag in.'; repaint(); return; }
      const candidate = F.normalizePot({ ...values, id: values.id || `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, monthlyCents: cents, active: values.active === 'on', scope: personal ? 'personal' : 'joint', kind: personal ? 'fixed' : values.kind });
      const list = personal ? state.personal.pots : (ctx.budget().finPots = Array.isArray(ctx.budget().finPots) ? ctx.budget().finPots : []);
      const next = list.some(pot => pot.id === candidate.id) ? list.map(pot => pot.id === candidate.id ? candidate : pot) : [...list, candidate];
      const check = F.validatePots(next);
      if (!check.ok) { state.notice = check.errors[0]; repaint(); return; }
      if (personal) { state.personal.pots = next; savePersonal().then(() => { state.editPot = ''; repaint(); }).catch(error => { state.notice = friendly(error); repaint(); }); }
      else { ctx.budget().finPots = next; state.editPot = ''; ctx.save(); repaint(); }
    } else if (form.matches('[data-fin-link-form]')) {
      event.preventDefault();
      const [module, id] = String(values.target).split('|');
      try { L.linkExpense(ctx.ledger(), values.expenseId, { module, id }); ctx.save(); state.notice = 'Transactie gekoppeld; er is geen duplicaat aangemaakt.'; } catch (error) { state.notice = error.message; }
      repaint();
    } else if (form.matches('[data-fin-personal-expense]')) {
      event.preventDefault();
      const cents = toCents(values.amount);
      if (!Number.isFinite(cents) || cents <= 0 || !L.validDate(values.date)) { state.notice = 'Vul een geldig bedrag en datum in.'; repaint(); return; }
      state.personal.expenses = [{ id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, date: values.date, month: values.date.slice(0, 7), amountCents: cents, description: String(values.description).slice(0, 160), potId: values.potId || '' }, ...state.personal.expenses];
      savePersonal().then(repaint).catch(error => { state.notice = friendly(error); repaint(); });
    } else if (form.matches('[data-fin-invest]')) {
      event.preventDefault();
      try {
        const ledger = ctx.ledger();
        L.addExpense(ledger, { amount: values.amount, date: values.date, category: 'Beleggen', potId: 'pot:investing', description: 'Bevestigde inleg beleggen', externalId: `investment:${values.date}:${toCents(values.amount)}` }, ctx.pots());
        ctx.syncMirrors(); ctx.save(); state.notice = 'Inleg bevestigd.';
      } catch (error) { state.notice = error.code === 'INSUFFICIENT_FUNDS' ? 'Er is minder gereserveerd voor beleggen dan je wilt inleggen. Verdeel eerst de maand of verlaag het bedrag.' : error.message; }
      repaint();
    }
  });

  // Wijzigingen van de andere persoon (inkomen, bevestiging, verdeling) verschijnen zonder handmatig vernieuwen.
  setInterval(() => { if (state.ctx && document.querySelector('.fin-pane') && !document.hidden) refresh(true); }, 30000);

  // savePersonal: ook voor de browsertest van de identiteitsvergrendeling (opdracht 7); bestaande leden ongewijzigd.
  globalThis.SamenThuisFinanceUi = { mount, state, refresh, savePersonal };
})();
