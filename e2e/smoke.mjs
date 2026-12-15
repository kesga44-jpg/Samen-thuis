// Browsertest (Playwright, ook in CI): laadt de app lokaal op 375, 768 en 1280 px, zonder internet.
// Gebruik: npx playwright install chromium (eenmalig), daarna: node e2e/smoke.mjs   (start zelf een lokale server)
// Controleert: geen JavaScript-fouten, navigatie naar Voeding en subpagina's, product handmatig opslaan,
// recept importeren met voorbeeld, opslag in samenThuisDataV2, en offline herladen via de service worker.
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const engine = process.env.E2E_BROWSER || 'chromium';
if (!['chromium', 'webkit'].includes(engine)) throw new Error(`Onbekende browser: ${engine}`);
let browserType;
try { browserType = require('playwright')[engine]; } catch { console.error('Playwright niet geïnstalleerd'); process.exit(1); }

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const brainyQuoteUrl = 'https://www.brainyquote.com/link/quotebr.rss';
const brainyQuoteFixture = '<rss version="2.0"><channel><item><title>Stay curious &amp; kind. &lt;img src=x onerror=window.__brainyQuoteXss=true&gt;</title><description><![CDATA[<p>Jane Doe</p><script>window.__brainyQuoteXss = true</script>]]></description></item></channel></rss>';
const server = http.createServer((req, res) => {
  const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  const file = p.endsWith('/') ? path.join(p, 'index.html') : p;
  if (!file.startsWith(root) || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
}).listen(0);
const base = `http://localhost:${server.address().port}/`;
const shots = process.env.E2E_SHOTS || '';
if (shots) fs.mkdirSync(shots, { recursive: true });
const results = []; let failed = 0;
const check = (name, ok, detail = '') => { results.push(`${ok ? 'OK  ' : 'FOUT'} ${name}${detail ? ' — ' + detail : ''}`); if (!ok) failed++; };

const browser = await browserType.launch();
for (const width of [375, 768, 1280]) {
  const context = await browser.newContext({ viewport: { width, height: width < 800 ? 800 : 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errors.push(m.text()); });
  // BrainyQuote wordt nagebootst; alle overige externe verzoeken worden geblokkeerd.
  let external = 0, rssRequests = 0;
  await context.route(url => !url.href.startsWith(base), route => {
    external++;
    if (route.request().url() === brainyQuoteUrl) {
      rssRequests++;
      return route.fulfill({ status: 200, contentType: 'application/rss+xml', body: brainyQuoteFixture });
    }
    return route.abort();
  });
  await page.goto(base, { waitUntil: 'load' });
  await page.waitForTimeout(800);
  check(`${width}px: app start zonder JS-fouten`, errors.length === 0, errors.slice(0, 3).join(' | '));

  await page.locator('#stNav a').first().waitFor({state:'visible'});
  const legacyNav = page.locator('body.st-shell :is(.sidebar,.mobile-nav,.bottom-nav,.mobile-nav23,.mobile-nav-scroll23,#mobileNav23,.dock21,.dock219,#dock21,#dock219,#sheet21,.legacy-mobile23,.old21,[data-v19-moremenu]):visible');
  check(`${width}px: oude navigatie blijft onzichtbaar`, await legacyNav.count() === 0);
  check(`${width}px: één actieve navigatieschil`, await page.locator('#stNav:visible').count() === 1);


  await page.goto(base + '#/voeding', { waitUntil: 'load' });
  await page.waitForTimeout(500);
  const tiles = await page.locator('#stCrumbs .st-page-links a').count();
  check(`${width}px: Voeding-hub toont 4 subpagina's`, tiles === 4, String(tiles));

  await page.goto(base + '#/voeding/producten'); await page.waitForTimeout(400);
  const visiblePanes = await page.locator('.nut-pane:not(.st-hidden)').count();
  check(`${width}px: subpagina toont alleen het productenpaneel`, visiblePanes === 1, String(visiblePanes));
  await page.locator('.nut-pane[data-nut="producten"] details.nut-add summary').click();
  await page.fill('[data-nut-form="manual"] input[name="name"]', 'Testkwark');
  await page.fill('[data-nut-form="manual"] input[name="n_energyKcal"]', '60');
  await page.click('[data-nut-form="manual"] button[type="submit"]');
  await page.waitForTimeout(300);
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('samenThuisDataV2') || '{}').nutrition);
  check(`${width}px: handmatig product opgeslagen in samenThuisDataV2`, stored && stored.products.some(p => p.name === 'Testkwark' && p.per100g.fat === null && p.per100g.energyKcal === 60));

  await page.goto(base + '#/voeding/uitwisselen'); await page.waitForTimeout(300);
  await page.fill('#nutImportText', '# Recept: Kwarkbowl\nPorties: 2\nIngrediënten:\n- 250 g kwark\n- 1 banaan');
  await page.click('[data-nut-preview]'); await page.waitForTimeout(200);
  const previewText = await page.locator('.nut-plan').innerText();
  check(`${width}px: importvoorbeeld zonder opslaan`, /Nieuw/.test(previewText) && !(await page.evaluate(() => (JSON.parse(localStorage.getItem('samenThuisDataV2')).nutrition.recipes || []).length)));
  await page.click('[data-nut-apply]'); await page.waitForTimeout(300);
  const recipes = await page.evaluate(() => JSON.parse(localStorage.getItem('samenThuisDataV2')).nutrition.recipes.map(r => r.title));
  check(`${width}px: recept geïmporteerd na bevestiging`, recipes.includes('Kwarkbowl'));

  await page.goto(base + '#/voeding/weekmenu'); await page.waitForTimeout(300);
  check(`${width}px: weekmenu-voeding zichtbaar`, await page.locator('.nut-pane[data-nut="weekmenu"]:not(.st-hidden)').count() === 1);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check(`${width}px: geen horizontale scroll`, overflow <= 1, `${overflow}px`);
  if (shots) await page.screenshot({ path: path.join(shots, `voeding-${width}.png`), fullPage: false });

  await page.goto(base + '#/today'); await page.waitForTimeout(500);
  const todayNav = page.locator('#stCrumbs .st-module-nav');
  check(`${width}px: drie knoppen onder Vandaag`, await todayNav.locator('button').count() === 3);
  await todayNav.locator('[data-view="attention"]').click();
  await page.locator('.st-attention').waitFor();
  check(`${width}px: actieve detailpagina`, page.url().endsWith('#/attention') &&
    await todayNav.locator('[aria-current="page"]').innerText() === 'Aandachtspunten');
  await page.reload();
  await page.locator('.st-attention').waitFor();
  // Render an isolated low-stock item even when the demo trip is in the past.
  await page.evaluate(() => {
    const original = data.stock;
    try {
      data.stock = [{id:'qa-stock',title:'QA melk',amount:0,min:2}];
      render();
    } finally { data.stock = original; }
  });
  const rows = page.locator('.st-attention-row');
  check(`${width}px: tekst en knop hebben eigen ruimte`, await rows.evaluateAll(items =>
    items.length > 0 && items.every(item => {
      const text = item.querySelector('p').getBoundingClientRect();
      const action = item.querySelector('a').getBoundingClientRect();
      return text.width >= 160 && action.height >= 44 && (action.top >= text.bottom || action.left >= text.right);
    })));
  await rows.locator('a[href="#/stock"]').click();
  check(`${width}px: voorraad openen`, page.url().endsWith('#/stock'));
  await page.goBack();
  await todayNav.locator('[data-view="today"]').click();
  await page.locator('.dash18').waitFor();
  if (shots) await page.screenshot({ path: path.join(shots, `vandaag-${width}.png`), fullPage: false });
  check(`${width}px: premium stylesheet loaded`, await page.evaluate(() => [...document.styleSheets].some(s => s.href?.includes('css/premium.css?v=2'))));
  check(`${width}px: dashboard progress present`, await page.locator('.st-mobile-day-progress progress').isVisible());
  check(`${width}px: four actionable dashboard metrics`, await page.locator('.dash18 .stats18 button[data-view]:visible').count() === 4);
  await page.locator('.dash18 .stats18 button[data-view="chores"]').click();
  await page.waitForTimeout(300);
  check(`${width}px: dashboard metric opens routines`, await page.locator('.st-routines-board').isVisible());
  await page.goto(base + '#/today'); await page.reload({waitUntil:'load'}); await page.locator('.dash18 .stats18 button[data-view="chores"]').waitFor({state:'visible'});
  check(`${width}px: date retained`, await page.locator('.dash18 .dh18 h2[data-today-greeting]').isVisible());
  await page.locator('.dash18 .stats18 button[data-view="planning"]').click(); await page.waitForTimeout(300);
  check(`${width}px: seven agenda day controls`, await page.locator('[data-agenda-jump]').count() === 7);
  const agendaState = await page.evaluate(() => ({hash:location.hash,title:document.querySelector('#pageTitle')?.textContent,view:document.querySelector('#view')?.innerText.slice(0,400),hub:document.querySelector('#stHub')?.hidden,controls:document.querySelectorAll('[data-agenda-jump]').length}));
  console.log('Agenda diagnostics',width,JSON.stringify(agendaState),JSON.stringify(errors));
  if (await page.locator('[data-agenda-jump]').first().isVisible()) {
    await page.locator('[data-agenda-jump]').first().click();
  } else {
    check(`${width}px: agenda day button clickable`,false,JSON.stringify(agendaState));
  }
  await page.goto(base + '#/today'); await page.reload({waitUntil:'load'}); await page.locator('.dash18 .stats18 button[data-view="chores"]').waitFor({state:'visible'});
  await page.locator('.dash18 .stats18 button[data-view="chores"]').click(); await page.waitForTimeout(300);
  check(`${width}px: three household progress panels`, await page.locator('.st-household-person progress').count() === 3);
  await page.goto(base + '#/today'); await page.reload({waitUntil:'load'}); await page.locator('.dash18 .stats18 button[data-view="chores"]').waitFor({state:'visible'});
  await page.locator('.dash18 .stats18 button[data-view="groceries"]').click(); await page.waitForTimeout(300);
  check(`${width}px: grocery progress`, await page.locator('.st-food-summary progress').count() === 1);
  await page.goto(base + '#/today'); await page.reload({waitUntil:'load'}); await page.locator('.dash18 .stats18 button[data-view="chores"]').waitFor({state:'visible'});
  check(`${width}px: meal shortcut visible`, await page.locator('.dash18 .st-dashboard-meal-link').isVisible());
  await page.locator('.dash18 .st-dashboard-meal-link').click(); await page.waitForTimeout(300);
  check(`${width}px: meal shortcut opens weekmenu`, await page.locator('.st-meal-week').isVisible());
  await page.goto(base + '#/today'); await page.reload({waitUntil:'load'}); await page.locator('.dash18 .stats18 button[data-view="chores"]').waitFor({state:'visible'});
  check(`${width}px: quote hidden by default`, !(await page.locator('.quote-card').isVisible()));
  await page.goto(base + '#/settings/voorkeuren');
  await page.locator('[data-dashboard-visible="quote"]').check();
  await page.goto(base + '#/today');
  await page.locator('.quote-card').waitFor({state:'visible'});
  const quote = await page.locator('.quote-card').count() ? await page.locator('.quote-card').innerText() : '';
  check(`${width}px: BrainyQuote RSS wordt in de productiekaart getoond`, /Stay curious & kind\./.test(quote) && /Jane Doe/.test(quote));
  check(`${width}px: quote heeft een bronlink en geen geïnjecteerde HTML`, await page.locator('.quote-card a[href="https://www.brainyquote.com/link/quotebr.rss"]').count() === 1 && await page.locator('.quote-card img, .quote-card script').count() === 0 && !(await page.evaluate(() => window.__brainyQuoteXss)));
  const requestsBeforeNavigation = rssRequests;
  await page.goto(base + '#/voeding'); await page.waitForTimeout(150);
  check(`${width}px: paginawissel vraagt RSS niet opnieuw op`, rssRequests === requestsBeforeNavigation && rssRequests === 1);
  console.log(`${width}px: ${external} geblokkeerde externe verzoeken (Supabase/weer)`);
  check(`${width}px: geen JS-fouten tijdens de flow`, errors.length === 0, errors.slice(0, 3).join(' | '));
  // Personalization keyboard navigation regression.
  await page.goto(base + '#/settings/profiel');
  const profileTab = page.locator('#settings-tab-profile');
  await profileTab.waitFor({state:'visible'});
  await profileTab.click();
  await profileTab.press('ArrowRight');
  check(`${width}px: instellingen toetsenbord opent thema`, await page.locator('#settings-pane-theme').isVisible() && await page.locator('#settings-tab-theme').getAttribute('aria-selected') === 'true');
  await page.locator('#settings-tab-theme').press('End');
  check(`${width}px: instellingen End opent voorbeeld`, await page.locator('#settings-pane-preview').isVisible());
  await page.locator('#settings-tab-preview').press('Home');
  check(`${width}px: instellingen Home opent profiel`, await page.locator('#settings-pane-profile').isVisible());
  // A nonempty error card is not a successful forecast.
  // Isolate mocked responses from the service worker and any earlier dashboard requests.
  const weatherPage = await browser.newPage({serviceWorkers:'block',viewport:{width,height:800}});
  await weatherPage.route(url => !url.href.startsWith(base), route => route.abort());
  await weatherPage.route('https://api.open-meteo.com/v1/forecast**', route => route.fulfill({ json:{
    current:{temperature_2m:8,apparent_temperature:4,wind_speed_10m:14,weather_code:3,relative_humidity_2m:75},
    daily:{time:['2026-12-15','2026-12-16'],weather_code:[3,3],temperature_2m_min:[3,4],temperature_2m_max:[8,9],
      precipitation_probability_max:[60,30],precipitation_sum:[1,0]},
    hourly:{time:['2026-12-15T10:00','2026-12-15T11:00'],temperature_2m:[6,7],precipitation:[0,1]}
  }}));
  await weatherPage.route('https://air-quality-api.open-meteo.com/**', route => route.fulfill({json:{
    current:{european_aqi:31,pm2_5:7,pm10:10,grass_pollen:8}
  }}));
  await weatherPage.goto(base+'#/weather');
  await weatherPage.locator('.weather-current25').waitFor();
  await weatherPage.locator('.weather-air27').waitFor();
  const charts = await weatherPage.locator('.weather-chart25 svg').count();
  const advice = await weatherPage.locator('h2').filter({hasText:/^Kledingadvies$/}).count();
  const air = await weatherPage.locator('.weather-air27 strong').first().textContent();
  check(`${width}px: twee weergrafieken`,charts === 2,String(charts));
  check(`${width}px: één kledingadvies`,advice === 1,String(advice));
  check(`${width}px: actuele luchtgegevens`,air === 'AQI 31',air);
  await weatherPage.close();
  for (const route of ['groceries','chores','auto24']) {
    await page.goto(base+'#/'+route);
    await page.waitForTimeout(300);
    check(`${width}px: ${route} toont navigatie bovenaan`,
      await page.locator('#view > .st-module-nav:first-child, #view .auto24 > .auto-tabs24:first-child').count() === 1);
  }
  await page.goto(base+'#/voeding');
  await page.locator('#stCrumbs a[href="#/voeding/producten"]').click();
  await page.locator('#stCrumbs a[href="#/voeding/producten"][aria-current="page"]').waitFor();
  check(`${width}px: productknop opent de juiste subpagina`, page.url().endsWith('#/voeding/producten'));
  await page.goto(base+'#/imports243');
  for (const mode of ['planning','universal']) {
    await page.locator('[data-import-mode="'+mode+'"]').click();
    check(`${width}px: importknop ${mode}`, await page.locator('[data-import-mode="'+mode+'"][aria-current="page"]').isVisible());
  }
  // Integrated redesign: verify every registered route and responsive navigation.
  const routes = await page.evaluate(() => NavCore.allPages().flatMap(p => [NavCore.formatRoute(p), ...(NavCore.HUBS[p]?.subs || []).map(s => NavCore.formatRoute(p, s.key))]));
  for (const route of routes) {
    await page.goto(base + route);
    // Wait for actual rendered content rather than assuming a fixed render time.
    // Keep the assertions below, including diagnostics, even if readiness times out.
    await page.waitForFunction(() => {
      const nav = document.querySelector('#stNav');
      const hub = document.querySelector('#stHub');
      const active = hub && !hub.hidden ? hub : document.querySelector('#view');
      return nav?.querySelectorAll('[aria-current="page"]').length === 1 &&
        !!active && !active.hidden && !!active.innerText.trim();
    }, null, {timeout: 5000}).catch(error => {
      if (error.name !== 'TimeoutError') throw error;
      console.warn('Route readiness timeout:', route);
    });
    const state = await page.evaluate(() => {
      const nav = document.querySelector('#stNav');
      const view = document.querySelector('#view');
      const hub = document.querySelector('#stHub');
      const active = hub && !hub.hidden ? hub : view;
      const rect = nav.getBoundingClientRect();
      return { nav: nav.querySelectorAll('a').length, selected: nav.querySelectorAll('[aria-current="page"]').length, content: !!active && !active.hidden && !!active.innerText.trim(), left: rect.left, top: rect.top, width: rect.width, height: rect.height, overflow: document.documentElement.scrollWidth - innerWidth };
    });
    if (['#/budget19','#/voeding','#/sportcoach','#/settings'].includes(route)) {
      check(`${width}px: ${route} opent een actieve pagina`,
        await page.locator('#stCrumbs .st-page-links [aria-current="page"]').isVisible() &&
        await page.locator('#view').isVisible() && !!(await page.locator('#view').innerText()).trim());
    }
    check(`${width}px: route ${route} toont inhoud en navigatie`, state.nav === 5 && state.selected === 1 && state.content, JSON.stringify(state));
    check(`${width}px: route ${route} navigatiepositie`, width < 768 ? state.top > 0 && state.width >= width - 2 : state.left <= 1 && state.top <= 1 && state.height >= 790 && state.width < width / 2);
    check(`${width}px: route ${route} geen documentoverflow`, state.overflow <= 1, String(state.overflow));
    check(`${width}px: titel past op ${route}`, await page.locator('#pageTitle').evaluate(el =>
      el.scrollWidth <= el.clientWidth + 1 && getComputedStyle(el).overflowY === "visible" && el.getBoundingClientRect().bottom <= el.closest(".topbar").getBoundingClientRect().bottom + 1));
    if (width === 375 && route === '#/planning') {
      check('Dag en datum blijven leesbaar', await page.locator('.st-agenda-day-heading .day-name, .st-agenda-day-heading .day-date').evaluateAll(nodes =>
        nodes.length >= 14 && nodes.every(el => el.offsetHeight <= parseFloat(getComputedStyle(el).lineHeight) + 2)));
    }
    if (width === 375 && route === '#/home') {
      check('Onderhoud heeft ruimte boven de actieknoppen', await page.locator('[data-home-chore]').first().evaluate(button => {
        const label = button.closest('.list-item').querySelector('.item-main');
        return label.clientWidth > 240 && label.getBoundingClientRect().bottom <= button.getBoundingClientRect().top;
      }));
    }
    if (shots && ['#/planning','#/chores','#/meals','#/groceries','#/budget19/dashboard','#/challenges','#/trips','#/settings/profiel','#/auto24','#/sportcoach','#/weather'].includes(route)) await page.screenshot({path:path.join(shots, route.slice(2).replaceAll('/','-')+'-'+width+'.png')});
  }
  check(`${width}px: geen JS-fouten tijdens alle routes`, errors.length === 0, errors.slice(0,5).join(' | '));
  await context.close();
}

// Compact landscape: verify the navigation rail at phone-sized landscape dimensions.
{
  const context = await browser.newContext({ viewport: { width: 812, height: 375 } });
  const page = await context.newPage();
  await context.route(url => !url.href.startsWith(base), route => route.abort());
  await page.goto(base, { waitUntil: 'load' });
  await page.locator('#stNav a').first().waitFor({state:'visible'});
  const state = await page.evaluate(() => {
    const nav = document.querySelector('#stNav');
    const rect = nav.getBoundingClientRect();
    const links = [...nav.querySelectorAll('a')];
    return {width:rect.width, count:links.length, visible:links.every(a=>{const r=a.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight+1}), overflow:document.documentElement.scrollWidth-innerWidth};
  });
  check('landscape: compacte navigatie met vijf bereikbare links', state.width<=100 && state.count===5 && state.visible, JSON.stringify(state));
  check('landscape: geen horizontale documentoverflow', state.overflow<=1, String(state.overflow));
  if (shots) await page.screenshot({path:path.join(shots,'landscape-812.png')});
  await context.close();
}

// Accessibility: reduced motion and stable focus during repeated chrome rendering.
{
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await context.route(url => !url.href.startsWith(base), route => route.abort());
  await page.goto(base, { waitUntil: 'load' });
  const link = page.locator('#stNav a').first();
  await link.waitFor({state:'visible'});
  await link.focus();
  const stable = await page.evaluate(async () => {
    const node = document.activeElement;
    if (typeof render !== 'function') return false;
    render();
    await new Promise(resolve => setTimeout(resolve, 350));
    return node.isConnected && document.activeElement === node;
  });
  check('accessibility: focus remains on unchanged navigation after render', stable);
  const motion = await link.evaluate(el => getComputedStyle(el).transitionDuration.split(',').every(v => parseFloat(v) === 0));
  check('accessibility: navigation respects reduced motion', motion);
  await context.close();
}

// Offline: na eerste bezoek moet de app zonder server laden (service worker).
{
  const context = await browser.newContext({ viewport: { width: 390, height: 800 } });
  const page = await context.newPage();
  await context.route(url => !url.href.startsWith(base), route => route.abort());
  await page.goto(base, { waitUntil: 'load' });
  await page.evaluate(async () => { const r = await navigator.serviceWorker.register('sw.js'); await navigator.serviceWorker.ready; return r.active && r.active.state; });
  await page.waitForTimeout(1500);
  await context.setOffline(true);
  await page.reload({ waitUntil: 'load' }).catch(() => {});
  await page.waitForTimeout(800);
  check('offline: app laadt uit de service-worker-cache', await page.locator('#view').count() === 1 && (await page.title()).includes('Samen Thuis'));
  await page.goto(base + '#/voeding').catch(() => {}); await page.waitForTimeout(400);
  check('offline: Voeding werkt zonder netwerk', await page.locator('#stCrumbs .st-page-links a').count() === 4);
  await context.close();
}
await browser.close(); server.close();
console.log(results.join('\n'));
console.log(`\n${results.length - failed} geslaagd, ${failed} mislukt`);
process.exit(failed ? 1 : 0);
