// Service worker Samen Thuis. Versiebeheer: verhoog CACHE bij elke wijziging in index.html of een asset-versie (?v=).
// sw-assets.test.js controleert dat elke stylesheet en elk script uit index.html hier voorkomt (offline volledig).
const CACHE='samen-thuis-v137-companion-geldigheid';
const ASSETS=['./','./index.html','./css/tokens.css?v=250','./css/base.css?v=249','./css/layout.css?v=253','./css/components.css?v=249','./styles.css?v=260','./sportcoach.css?v=5','./shell.css?v=11','./css/personalization.css?v=7','./css/finance.css?v=6','./css/nutrition.css?v=3','./css/premium.css?v=2','./css/ui-contrast-fixes.css?v=13','./cdn-libs.js?v=1','./data-core.js?v=251','./identity-store-core.js?v=5','./savings-core.js?v=1','./offers-core.js?v=5','./dashboard-core.js?v=6','./chalkboard-core.js?v=1','./household-sync-core.js?v=11','./tab-sync-core.js?v=3','./sync-meta-store.js?v=6','./finance-conflict-core.js?v=5','./personal-preferences-core.js?v=5','./budget-ledger-core.js?v=3','./finance-plan-core.js?v=2','./rabobank-pots-core.js?v=1','./finance-ui.js?v=9','./brainyquote-rss-core.js?v=2','./quotes-core.js?v=2','./rewards-core.js?v=1','./freezer-core.js?v=1','./weather-advice-core.js?v=1','./sportcoach-core.js?v=2','./nav-core.js?v=11','./search-core.js?v=2','./import-core.js?v=2','./import-readers.js?v=1','./food-facts-core.js?v=1','./nutrition-core.js?v=1','./osta-exchange-core.js?v=1','./apple-agenda-core.js?v=5','./backup-crypto.js?v=1','./diagnostics-core.js?v=4','./diagnostics-runtime.js?v=6','./app.js?v=349','./samen-thuis-update-v26-challenges.js?v=262','./account-sync.js?v=24','./inbox-core.js?v=1','./inbox.js?v=1','./weather-extras.js?v=2','./sportcoach.js?v=8','./nutrition.js?v=3','./household-core.js?v=1','./household-flow.js?v=2','./apple-agenda.js?v=7','./companion-core.js?v=1','./companion.js?v=2','./nav-groups.js?v=10','./search.js?v=1','./manifest.webmanifest','./icon.svg'];

self.addEventListener('install',event=>{
  event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(ASSETS)));
});
self.addEventListener('activate',event=>{
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET') return;
  const url=new URL(event.request.url);
  // Externe bronnen (Supabase, Open-Meteo, Open Food Facts, CDN) gaan rechtstreeks; die hebben eigen caches in de app.
  if(url.origin!==location.origin){ event.respondWith(fetch(event.request)); return; }
  event.respondWith(fetch(event.request,{cache:'no-store'}).then(response=>{
    if(response.ok){const copy=response.clone();event.waitUntil(caches.open(CACHE).then(cache=>cache.put(event.request,copy)));}
    return response;
  }).catch(()=>caches.match(event.request).then(cached=>cached||(event.request.mode==='navigate'?caches.match('./index.html'):Response.error()))));
});

// Samen Thuis v26.0
