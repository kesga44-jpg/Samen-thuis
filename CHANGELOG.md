## Browser QA — ontwerpbaseline

- Bestaande geïsoleerde Chromium-smoketest in CI; screenshots van Vandaag en Voeding op 375, 768 en 1280 px. Geen runtime- of gegevenswijzigingen.

# Changelog Samen Thuis

Indeling volgens [Keep a Changelog](https://keepachangelog.com/nl/1.1.0/). Eerdere versies staan in de losse `*_V*.md`/`UPDATE_*.md`-notities.

## [Unreleased]

### Apple Agenda
- Opt-in herkenning van nieuwe agenda’s met expliciete bevestiging en persoonstoewijzing.
- Bestaande koppeling behouden bij inschakelen van herkenning; individuele agenda’s weigeren.
- Handmatige synchronisatie via bestaande accountsync en zichtbare importmeldingen.
- Herkenningsmodus bewaart ontbrekende afspraken; bestaande versleuteling blijft behouden.


### Toegevoegd
- Optionele Apple Agenda-momentopnamen via iPhone Opdrachten: intrekbare apparaatkoppeling, versleutelde importwachtrij, verwerking in bestaande planning na accountsync. Zie `docs/APPLE_AGENDA_SHORTCUT.md`. Moderne Supabase publishable/secret API keys; de bestaande JWT-gateway blijft ingeschakeld. Alleen na afzonderlijke productie-installatie.

### Gewijzigd
- Sync-veiligheid op één apparaat (client-side, geen databasewijziging): tabbladen overschrijven elkaars opslag niet meer (herkomst per versie in `meta.__tabRev`, 3-wegs samenvoegen via het storage-event, terugschrijven bij gemiste wijzigingen); één accountsync-ronde tegelijk per apparaat (Web Locks, met lease in localStorage als terugval); wijzigingen tijdens een lopende ronde worden niet meer door een oudere cloudrespons overschreven maar in een vervolgronde samengevoegd; basiswaarden, onbevestigde uploads en conflictstatus staan duurzaam in IndexedDB (`samenThuisSyncMetaV1`, terugval localStorage/geheugen). Nieuwe modules `tab-sync-core.js` en `sync-meta-store.js`; tests `sync-tab-safety.test.js` en `e2e/sync-tabs.mjs`.
- Review sync-veiligheid: vaste vastlegvolgorde na een ronde (`commitRound`; geen versie bevestigd zonder duurzame basis), expliciete opslagstatus (durable/limited/session), time-out op Supabase-verzoeken, lease als best effort gedocumenteerd, tabbladconflicten per pad met beide waarden en herstelfunctie, financiële conflicten apart gemeld, IndexedDB: wachten bij blocked, strikte duurzaamheid, atomische migratie. Zie `docs/SYNC_INTEGRATION_TESTPLAN.md`.
- Financiële conflictbeveiliging (`finance-conflict-core.js`): centrale lijst financiële onderdelen; conflict op hetzelfde veld blokkeert de upload van dat onderdeel tot een expliciete keuze per veld; record pas weg na serverbevestiging en duurzame administratie; bescherming tegen herintroductie door oude kopieën; audit zonder bedragen. Keuzekaart in Instellingen → Synchronisatie. Tests `finance-conflicts.test.js`, `e2e/sync-tabs.mjs`.
- Financiële conflicten geïsoleerd per account en huishouden: scope in record en key, rondes en oplossen alleen binnen de eigen scope, veilige migratie van oude records (quarantaine bij onbekende identiteit), geen upload van een lokale waarde die bij een conflict van een andere identiteit hoort. Tests `finance-isolation.test.js`.
- Lokale gegevensisolatie per account en huishouden (`identity-store-core.js`): dataset per identiteit, identiteit vast per paginalading (wissel = herladen), vergrendelde staat zonder standaardset, crashbestendige migratie met quarantaine, back-ups met herkomst, identiteitscontrole vóór elke schrijfstap in de syncronde, `fuelEntries` financieel, `finance_config` met conditionele opslag in plaats van last-write-wins. Zie `docs/LOCAL_DATA_ISOLATION.md`; tests `identity-isolation.test.js`, `e2e/identity-isolation.mjs`.
- Resterende isolatielekken (opdracht 7): back-ups zonder bewezen herkomst nooit meer in een account, schema-/versiecontrole, apparaatinstellingen niet uit back-ups; bewaarde gegevens en tabbladconflicten per identiteit, quarantaine alleen in een expliciete lokale herstelmodus; financiële apparaatconflicten alleen in het eigen lokale profiel; identiteitsvergrendeling voor `finance_config` en persoonlijke voorkeuren (late antwoorden verworpen); huishoudcode per account + huishouden met fail-closed gedrag bij een leeg huishouden. Tests `isolation-v7.test.js`, `e2e/isolation-v7.mjs`, echte PostgreSQL-concurrency in `migrations-pg.test.js`.
- Vervolg opdracht 7: oude financiële apparaatconflicten (zonder profiel) worden bij migratie aantoonbaar aan het juiste profiel of account gekoppeld en blokkeren anders in elke accountronde de upload tot een bewuste keuze of vrijgave (M1); strikte allowlist voor back-ups in een account, ook bij samenvoegen via Importeren; onbekende onderdelen lokaal in quarantaine; synchronisatiemetadata en conflictlogboek in de app afgeschermd op de actieve identiteit. Tests `isolation-m1.test.js`, uitbreiding `isolation-v7.test.js` en `e2e/isolation-v7.mjs`.
- Sync-afronding: serverrevisie voor `finance_config` (migratie 20261124, handmatig toe te passen; app valt zonder migratie terug), opruimknop voor bewaarde gegevens en oude conflictregistraties (eerst download, dan bevestiging), controlewaarde `keycheck` tegen gemengde codes bij een nieuw huishouden, late huishoudprofielen na een accountwissel genegeerd, oude code-synctest omgezet naar een controle van de pauze, bewaking van de back-up-allowlist.
- Database-hardening: token-bucketlimieten voor gevoelige huishoud-RPC's, minimale objectgrants, ingetrokken brede default privileges voor de `postgres`-migratie-eigenaar en veilige `search_path` voor SECURITY DEFINER-functies. PostgreSQL- en lokale Supabase-tests controleren grants, RLS, rate-limits en synthetische gegevens; de aparte `supabase_admin`-defaults blijven een gedocumenteerde platformbeperking (`docs/LOCAL_STAGING.md`).
- Auto: betere leesbaarheid van de tankbeurtknop, statistiekfilters en de statistiekkaart in lichte en donkere thema's.
- De bèta-prijstracker gebruikt alleen exacte, betrouwbare PrijsProfeet-matches met dezelfde productidentiteit en verpakking; vier verschillende prijzen blijven vereist en kortingspercentages vormen geen automatische grens.
- Bèta-prijswaarnemingen bewaren bron-, winkel-, product-, EAN- en verpakkingsgegevens. Oude onvolledige waarnemingen blijven behouden maar worden niet automatisch vergeleken; bij API-fouten blijft de laatst bekende prijs staan.
- PrijsProfeet-documentatie bijgewerkt op basis van de officiële API-documentatie en voorwaarden.
- API-register opnieuw getraceerd vanaf `index.html`; BrainyQuote RSS-cache, veilige tekstweergave en bestaande Edge Function-fallback hersteld met tests.

## [26.0-rc1] — 2026-11-08 (releasekandidaat, gesplitst in 8 PR's, niet gemerged)

### Gewijzigd ten opzichte van de eerste versie hieronder
- **Voedingsarchitectuur gecorrigeerd** (ADR 0001, geaccepteerd): Osta is de primaire plek voor recepten. Samen Thuis maakt geen recepten meer aan (formulier verwijderd), toont receptinhoud alleen-lezen ("Receptkopieën uit Osta") en legt alleen voedingsannotaties vast (productkoppeling, gram waar de bron geen gewicht geeft, porties voor planning). Bij opnieuw importeren wint de bron; wat de bron niet meer levert blijft behouden en wordt gemeld; vervallen ingrediënten en koppelingen worden genoemd. Twijfelgevallen worden standaard als aparte kopie toegevoegd.
- Centrale documentatiepatch voor `personal-ecosystem` (`docs/personal-ecosystem-voeding.patch`).

### Toegevoegd
- **Synchronisatie: wijzigingen van beide huisgenoten automatisch samenvoegen** (oude code-sync en accountsync). Alleen bij hetzelfde veld aan beide kanten anders gewijzigd vraagt de app een keuze; nieuwe knop **Beide samenvoegen** (ook voor conflicten die al openstonden). Lokale basiskopie per route; opslag vol → basis wordt opgeruimd en de app valt terug op kiezen.
- Browsertests: `e2e/sync-merge.mjs` (twee apparaten), `e2e/import-browser.mjs` (PDF, DOCX, XLSX, XLS, OCR, manipulatietest SRI).
- `scripts/sync-sw-assets.mjs`; tests `sync-merge.test.js`, `weather-attribution.test.js`; `docs/RC_VALIDATION.md`.

### Versies
- Gewijzigde scripts hebben een hogere `?v=`; service worker per PR een nieuwe cachenaam (eindstand `samen-thuis-v43-voeding`).

## [26.0] — 2026-11-08 (eerste versie, vervangen door rc1)

### Toegevoegd
- **Voeding** (Meer → Huishouden → Voeding) met vier subpagina's:
  - *Productinformatie*: Open Food Facts op barcode of naam (alleen na klik), voedingswaarden per 100 g en per portie, ingrediënten, allergenen en sporen in het Nederlands, Nutri-Score/NOVA, kwaliteitsscore met concrete tekortkomingen, handmatig product van het etiket. Ontbrekend wordt "onbekend", nooit 0.
  - *Recepten*: (in rc1 vervangen door alleen-lezen receptkopieën) ingrediënten koppelen aan producten en grammen; voedingswaarde per portie met dekking ("≥" bij onvolledige gegevens); opgegeven waarden van de bron apart zichtbaar; naar boodschappen.
  - *Voeding bij het weekmenu*: per maaltijd de waarde per portie, recept koppelen (of voorstel op titel), handmatig te starten regelgebaseerde voedingscontrole, ingrediënten van de week naar boodschappen.
  - *Osta en recepten uitwisselen*: gedeelde Osta-tekst, schema.org/Recipe JSON-LD en eigen formaat `samen-thuis.recipes` v1; altijd voorbeeld vóór opslaan; dubbelen herkend; geen verlies van voedingsinformatie; export in eigen formaat en schema.org.
- `food-facts-core.js`, `nutrition-core.js`, `osta-exchange-core.js`, `nutrition.js`, `css/nutrition.css`.
- Centrale zoekfunctie doorzoekt recepten (ook op ingrediënt) en producten.
- `cdn-libs.js`: register van externe bibliotheken met exacte versie en SHA-384; `scripts/verify-sri.mjs`.
- `supabase/functions/_shared/guard.ts`: JWT-controle, CORS-allowlist, groottelimiet, limiet per gebruiker.
- Lokale "gedachte van de dag" (eigen teksten).
- Tests: 71 nieuwe (`food-facts-core`, `nutrition-core`, `osta-exchange-core`, `nutrition-integration`, `edge-guard`, `cdn-libs`, `sw-assets`, `integrations-policy`, uitbreiding `quotes-core`); optionele browsertest `e2e/smoke.mjs`.
- Documentatie: `CLAUDE.md`, `AGENTS.md`, `docs/ARCHITECTURE.md`, `docs/API_INTEGRATIONS.md`, `docs/DATA_MODEL.md`, `docs/MIGRATIONS.md`, `docs/SECURITY.md`, `docs/TESTING_AND_RELEASE.md`, `docs/INSTALLATION.md`, `docs/IMPLEMENTATION_STATUS.md`, `docs/adr/0001-voedingsplanning-in-samen-thuis.md` (voorgesteld), `.env.example`, `UPLOAD_MANIFEST.md`.

### Gewijzigd
- Edge Functions `grocery-prices` en `data-sources` vereisen een aangemelde gebruiker en accepteren alleen toegestane origins (R7). De app stuurt het sessietoken mee. **Actief na redeploy.** Foutmeldingen bevatten geen interne details meer.
- Bibliotheken worden geladen met `integrity` en `crossorigin`; `tesseract.js` exact gepind op 5.1.1; pdf.js alleen na hashcontrole (R5).
- Service worker `samen-thuis-v37-voeding`: precachet alle assets uit `index.html` (o.a. ontbrekende `rewards-core.js`).
- Weer, weerpagina en luchtkwaliteit tonen de verplichte bronvermelding Open-Meteo (CC BY 4.0).
- Navigatie: Voeding toegevoegd aan Meer en als hub met subpagina's.
- CI: syntaxcontrole voor nieuwe modules en controle op Node ≥ 22.18.
- Deploy-instructies zonder `--no-verify-jwt` (`OPEN_DATA_BRONNEN.md`, `INSTALLATIE_BETA.md`).
- `README.md` bijgewerkt; app-versie 26.0.

### Verwijderd
- Extern BrainyQuote-script uit `index.html` (R4). De RSS-tekst blijft optioneel als ge-escapete tekst. Geen gegevens verwijderd.

### Beveiliging
- R4 opgelost, R5 grotendeels opgelost (restrisico tesseract-worker/taaldata), R7 opgelost in code. R1, R3, S-6, S-7 open (zie `docs/SECURITY.md`).

### Niet gewijzigd
- Database, migraties, RLS, Storage, Supabase-configuratie, Sport & Training, financiële logica, opslagformaat `samenThuisDataV2` (alleen additief).
