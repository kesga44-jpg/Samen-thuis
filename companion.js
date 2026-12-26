(() => {
  'use strict';
  const core = window.CompanionCore;
  const auth = window.SamenThuisAuth25;
  const identity = window.SamenThuisIdentity;
  const account = window.SamenThuisAccountSync;
  if (!core || !auth || !identity || !account) return;

  const names = { planning: 'Agenda', groceries: 'Boodschappen', chores: 'Huishoudtaken',
    meals: 'Maaltijden', stock: 'Voorraad' };
  const policies = {
    manual: '30 dagen · handmatig verlengen',
    automatic: '30 dagen · verlengen bij publiceren',
    never: 'Geen vervaldatum'
  };
  const policyOptions = current => Object.entries(policies).map(([key, label]) =>
    `<option value="${key}" ${key === current ? 'selected' : ''}>${label}</option>`).join('');
  const blank = key => ({ key, devices: [], selected: null, pairing: '', message: '', busy: false });
  let state = blank(null);
  const live = () => {
    const id = identity.current();
    if (identity.switching() || identity.locked() || id.mode !== 'account' || !id.householdId ||
        id.accountId !== auth.session()?.user?.id || !account.active() ||
        auth.base() !== DEFAULT_PROJECT_URL) return null;
    return id;
  };
  const onPage = () => current === 'settings' && location.hash === '#/settings/synchronisatie';
  function assertCurrent(id, page) {
    if (!onPage() || live()?.key !== id.key || state !== page) {
      throw new Error('Instellingen of account gewijzigd. Open Companion OS opnieuw.');
    }
  }
  async function rpc(id, page, name, args) {
    const session = await auth.ready();
    assertCurrent(id, page);
    if (!session?.access_token || session.user?.id !== id.accountId) throw new Error('Meld je opnieuw aan.');
    const response = await fetch(`${DEFAULT_PROJECT_URL}/rest/v1/rpc/${name}`, {
      method: 'POST', cache: 'no-store', headers: auth.headers(session.access_token), body: JSON.stringify(args)
    });
    const body = await response.json().catch(() => null);
    assertCurrent(id, page);
    if (body?.code === '40001') throw new Error('De snapshot is inmiddels gewijzigd. Vernieuw de apparatenlijst.');
    if (response.status === 401 || response.status === 403) throw new Error('Alleen de eigenaar van het huishouden kan apparaten beheren.');
    if (!response.ok) throw new Error('Companion OS is niet bereikbaar. Controleer de verbinding en installatie.');
    return body;
  }
  async function act(work) {
    const id = live(), page = state;
    if (!id || id.key !== page.key || page.busy) return;
    page.busy = true;
    const card = document.querySelector('[data-companion-card]');
    card?.querySelectorAll('button').forEach(button => { button.disabled = true; });
    try { await work(id, page); }
    catch (error) { page.message = error.message; }
    finally {
      page.busy = false;
      if (state === page && onPage()) render();
    }
  }
  async function refresh(id, page) {
    page.devices = await rpc(id, page, 'companion_devices_list', { p_household: id.householdId });
  }
  const expiry = value => new Date(value).toLocaleString('nl-NL');
  const active = device => !device.revoked_at &&
    (device.expires_at === null || Date.parse(device.expires_at) > Date.now());
  const expiryLabel = device => {
    if (device.revoked_at) return 'Ingetrokken';
    if (device.expires_at === null) return policies.never;
    return (active(device) ? 'Verloopt op ' : 'Verlopen op ') + expiry(device.expires_at);
  };
  const dates = () => Array.from({ length: 14 }, (_, day) => addDays(todayISO(), day));

  function choices(device, days) {
    const options = (key, rows, label) => device.scopes.includes(key)
      ? `<fieldset><legend>${names[key]} · kies de items</legend>${rows.map(row =>
        `<label><input type="checkbox" name="${key}" value="${esc(row.id)}"> ${esc(label(row))}</label>`
      ).join('') || '<p>Geen items beschikbaar.</p>'}</fieldset>` : '';
    return options('planning', data.planning.filter(row => days.includes(row.date)), row => `${row.date} ${row.title}`) +
      options('stock', data.stock, row => row.title);
  }

  const originalRender = render;
  render = function (...args) {
    const result = originalRender.apply(this, args);
    const id = onPage() ? live() : null;
    if (state.key !== (id?.key ?? null)) state = blank(id?.key ?? null);
    const view = document.querySelector('#view');
    if (!id || !view || view.querySelector('[data-companion-card]') ||
        account.diagnosticAccount().role === 'member') return result;
    const page = state;
    const selected = page.devices.find(device => device.id === page.selected && active(device));
    const selectedDays = dates();
    const card = document.createElement('section');
    card.className = 'card settings-card';
    card.dataset.companionCard = '';
    card.innerHTML = `<h2>Companion OS</h2>
      <p>Koppel een apparaat met zijn openbare sleutel. Publiceer vanuit deze instellingen een versleutelde momentopname voor dat apparaat.</p>
      <form class="form-grid" data-companion-register>
        <label>Apparaatnaam<input name="label" required maxlength="80"></label>
        <label>Openbare sleutel (JWK)<textarea name="key" required maxlength="4096"></textarea></label>
        <fieldset><legend>Toegestane gegevens</legend>${core.scopes.map(scope =>
          `<label><input type="checkbox" name="scope" value="${scope}"> ${names[scope]}</label>`).join('')}</fieldset>
        <label>Geldigheid<select name="expiry">${policyOptions('manual')}</select></label>
        <button class="primary" type="submit">Apparaat koppelen</button>
      </form>
      ${page.pairing ? '<label>Koppelgegevens voor het apparaat<textarea readonly data-companion-token autocomplete="off"></textarea></label><button class="secondary" data-companion-hide>Verberg koppelgegevens</button>' : ''}
      <button class="secondary" data-companion-refresh>Apparaten ophalen</button>
      <ul>${page.devices.map(device => `<li><strong>${esc(device.label)}</strong>
        · ${esc(expiryLabel(device))}
        · ${esc(device.published_at ? 'Gepubliceerd op ' + expiry(device.published_at) : 'Geen momentopname')}
        ${active(device) ? `<button class="secondary" data-companion-select="${esc(device.id)}">Gegevens delen</button>` : ''}
        ${!device.revoked_at ? `
          <form data-companion-expiry="${esc(device.id)}">
            <label>Geldigheid voor ${esc(device.label)}<select name="expiry">${policyOptions(device.expiry_mode)}</select></label>
            <button type="submit" class="secondary">Geldigheid opslaan</button>
          </form>
          ${device.expires_at !== null ? `<button class="secondary" data-companion-renew="${esc(device.id)}">Verleng toegang</button>` : ''}
          <button class="secondary" data-companion-revoke="${esc(device.id)}">Intrekken</button>` : ''}
      </li>`).join('')}</ul>
      ${selected ? `<form class="form-grid" data-companion-publish>
        <h3>Delen met ${esc(selected.label)}</h3>
        <p>Deze momentopname vervangt de vorige. Agenda, maaltijden en huishoudtaken beslaan vandaag en de volgende 13 dagen.</p>
        <p>Automatisch opgenomen binnen de gekozen categorieën: ${esc(selected.scopes.filter(scope =>
          scope !== 'planning' && scope !== 'stock').map(scope => names[scope]).join(', ') || 'geen')}.</p>
        ${choices(selected, selectedDays)}
        <button class="primary" type="submit">Momentopname publiceren</button></form>` : ''}
      <p role="status">${esc(page.message)}</p>`;
    if (page.pairing) card.querySelector('[data-companion-token]').value = page.pairing;
    if (page.busy) card.querySelectorAll('button').forEach(button => { button.disabled = true; });
    view.append(card);
    return result;
  };

  async function setExpiry(id, page, deviceId, mode) {
    const changed = await rpc(id, page, 'companion_set_expiry', {
      p_device: deviceId, p_expiry_mode: mode
    });
    page.message = changed ? 'Geldigheid opgeslagen.' : 'Dit apparaat is ingetrokken of niet meer beschikbaar.';
    await refresh(id, page);
  }

  document.addEventListener('submit', event => {
    const form = event.target;
    if (!form.matches('[data-companion-register], [data-companion-publish], [data-companion-expiry]')) return;
    event.preventDefault();
    const values = new FormData(form);
    if (form.dataset.companionExpiry) {
      act((id, page) => setExpiry(id, page, form.dataset.companionExpiry, values.get('expiry')));
      return;
    }
    if (form.matches('[data-companion-register]')) {
      act(async (id, page) => {
        const label = values.get('label').trim();
        const scopes = values.getAll('scope');
        if (!label || !scopes.length) throw new Error('Vul de apparaatnaam in en kies minstens één categorie.');
        let key;
        try { key = JSON.parse(values.get('key')); }
        catch { throw new Error('Plak de openbare JWK-sleutel uit Companion OS.'); }
        await core.importPublicKey(key);
        const { credential, credentialHash } = await core.createCredential();
        const deviceId = await rpc(id, page, 'companion_register', {
          p_household: id.householdId, p_label: label, p_public_key: { kty: key.kty, n: key.n, e: key.e },
          p_credential_hash: credentialHash, p_scopes: scopes, p_expiry_mode: values.get('expiry')
        });
        page.pairing = JSON.stringify({ version: 1, projectUrl: DEFAULT_PROJECT_URL,
          publishableKey: DEFAULT_PUBLISHABLE_KEY, deviceId, credential });
        page.selected = deviceId;
        page.message = 'Neem de koppelgegevens over op het apparaat.';
        await refresh(id, page);
      });
      return;
    }
    act(async (id, page) => {
      const device = page.devices.find(row => row.id === page.selected && active(row));
      const code = IDENTITY_STORE.readCode(localStorage, id);
      if (!device || !code?.code || code.code.length < 12) {
        throw new Error('Kies een actief apparaat en ontgrendel de huishoudsync.');
      }
      const sections = core.project(data, {
        planning: values.getAll('planning'), stock: values.getAll('stock')
      }, dates(), occursOn, isChoreDone);
      const envelope = await core.encryptSnapshot(device, sections);
      await rpc(id, page, 'companion_publish', {
        p_device: device.id, p_expected_revision: device.revision, p_envelope: envelope
      });
      page.selected = null;
      page.message = 'Momentopname gepubliceerd.';
      await refresh(id, page);
    });
  });
  document.addEventListener('click', event => {
    const button = event.target.closest('[data-companion-card] button');
    if (!button || state.busy) return;
    const { companionRefresh, companionSelect, companionRevoke, companionHide, companionRenew } = button.dataset;
    if (companionHide !== undefined) { state.pairing = ''; render(); }
    if (companionSelect) { state.selected = companionSelect; render(); }
    if (companionRefresh !== undefined) act(async (id, page) => {
      await refresh(id, page);
      page.message = page.devices.length ? 'Apparatenlijst bijgewerkt.' : 'Geen apparaten gevonden.';
    });
    if (companionRenew) act(async (id, page) => {
      const changed = await rpc(id, page, 'companion_renew', { p_device: companionRenew });
      page.message = changed ? 'Toegang weer 30 dagen geldig.' : 'De toegang kon niet worden verlengd.';
      await refresh(id, page);
    });
    if (companionRevoke && confirm('Toegang voor dit apparaat intrekken?')) {
      act(async (id, page) => {
        const revoked = await rpc(id, page, 'companion_revoke', { p_device: companionRevoke });
        page.pairing = '';
        page.selected = null;
        page.message = revoked ? 'Toegang ingetrokken.' : 'Apparaat niet gevonden.';
        await refresh(id, page);
      });
    }
  });
})();
