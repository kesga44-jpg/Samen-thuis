/* Weerpagina-uitbreiding: kledingadvies (illustraties) en pollen/luchtkwaliteit met bron en tijdstip. */
(() => {
  'use strict';
  const W = window.SamenThuisWeatherAdvice;
  if (window.__ST_WX__ || !W) return;
  window.__ST_WX__ = true;
  const AIR_KEY = 'samenThuisAirV27';
  const e2 = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const json = k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (_) { return null; } };

  async function airData(loc, force) {
    const key = `${loc.lat},${loc.lon}`, c = json(AIR_KEY);
    if (!force && c && c.key === key && Date.now() - c.t < 30 * 60 * 1000) return { q: c.q, stale: false };
    try {
      if (!navigator.onLine) throw new Error('offline');
      const u = new URL('https://air-quality-api.open-meteo.com/v1/air-quality');
      u.searchParams.set('latitude', String(loc.lat)); u.searchParams.set('longitude', String(loc.lon));
      u.searchParams.set('current', 'european_aqi,pm2_5,pm10,alder_pollen,birch_pollen,grass_pollen,mugwort_pollen,ragweed_pollen');
      u.searchParams.set('timezone', 'Europe/Amsterdam');
      const r = await fetch(u); if (!r.ok) throw new Error(String(r.status));
      const q = await r.json();
      try { localStorage.setItem(AIR_KEY, JSON.stringify({ t: Date.now(), key, q })); } catch (_) { /* use live data */ }
      return { q, stale: false };
    } catch (_) { return c && c.key === key ? { q: c.q, stale: true } : null; }
  }
  window.SamenThuisWeatherExtras = async function (holder, forecast, loc, force) {
    const adv = W.advice(forecast.current, forecast.daily);
    const clothes = adv ? `<section class="card weather-clothes27"><div class="card-head"><h2>Kledingadvies</h2><small class="muted">Voelt als ${adv.feels}° · regen ${Math.round(adv.rain)}%</small></div><ul class="clothes-list27" style="display:flex;flex-wrap:wrap;gap:14px;list-style:none;padding:0">${adv.items.map(i => `<li style="text-align:center;min-width:72px">${W.icon(i.id)}<div class="small-note">${e2(i.label)}</div></li>`).join('')}</ul></section>` : '';
    holder.innerHTML = clothes + '<section class="card"><div class="card-head"><h2>Pollen & luchtkwaliteit</h2></div><p class="muted">Laden…</p></section>';
    const res = await airData(loc, force), s = res && W.airSummary(res.q);
    if (!holder.isConnected) return;
    const particles = [['PM2.5',s?.pm25],['PM10',s?.pm10]].filter(([,v]) => Number.isFinite(v))
      .map(([label,v]) => `${label} ${v} µg/m³`).join(' · ');
    const air = s ? `<section class="card weather-air27"><div class="card-head"><h2>Pollen & luchtkwaliteit</h2><small class="muted">Bron: ${e2(s.source)}${s.time ? ' · peiltijd ' + e2(s.time.replace('T', ' ')) : ''}${res.stale ? ' · offline, laatst bekende waarden' : ''}</small></div><p><strong>AQI ${s.aqi}</strong> · ${e2(s.label)}</p><p>${particles}</p><ul class="list">${s.pollen.map(p => `<li class="list-item"><span>${e2(p.name)}</span><strong>${e2(p.level)} · ${e2(p.value)} korrels/m³</strong></li>`).join('') || '<li class="muted">Geen pollenmetingen beschikbaar.</li>'}</ul><p class="small-note"><a href="https://open-meteo.com/">Open-Meteo</a> (CC BY 4.0) · Geen medisch advies.</p></section>`
      : '<section class="card"><div class="card-head"><h2>Pollen & luchtkwaliteit</h2></div><p class="muted">Gegevens niet beschikbaar (geen verbinding of geen metingen voor deze locatie).</p></section>';
    holder.innerHTML = clothes + air;
  };
})();
