# Test- en releasehandleiding

## 1. Testsoorten

| Soort | Commando | Waar | Vereist |
|---|---|---|---|
| Unit- en integratietests | `node --test *.test.js` | Lokaal en CI | Node ≥ 22.18 (voor `edge-guard.test.js`: TypeScript-stripping) |
| SQL-semantiek (RLS, RPC's) | onderdeel van `migrations-pg.test.js` | Lokaal en CI | PostgreSQL 14–16, **niet-root**-gebruiker (`initdb` weigert root); `PG_BIN` kiest expliciet een versie |
| Lokale Supabase-grants, RLS en seed | `node --test supabase-local.test.js` | Lokaal, na `supabase start`/`db reset` | Docker; vaste Supabase CLI 3.1.0; PostgreSQL 15 |
| Syntax | `node --check app.js` (+ nieuwe modules in CI) | CI | — |
| Browser (mobiel/desktop, offline, Voeding) | `node e2e/smoke.mjs` | Lokaal en Browser QA CI | `npm install --no-save --package-lock=false playwright@1.58.2` en `npx playwright install chromium webkit` |
| Auto-contrast (Bewerk, statistiekfilters en -kaart) | `node e2e/auto-contrast.mjs` | Lokaal (optioneel, niet in CI) | Playwright + Chromium; `E2E_SHOTS` voor screenshots |
| Browser: isolatie oude synchronisatie | `node e2e/sync-merge.mjs` | Lokaal en Browser QA CI | Playwright (Supabase wordt nagebootst) |
| Browser: documentimport en scan (PDF, DOCX, XLSX, XLS, OCR) | `E2E_LIVE_CDN=1 node e2e/import-browser.mjs` of `E2E_NPM_DIR=… node e2e/import-browser.mjs` | Lokaal | Playwright; live: internet; lokaal: uitgepakte npm-pakketten |
| Precache bijwerken | `node scripts/sync-sw-assets.mjs samen-thuis-vNN-onderwerp` | Bij elke asset-wijziging | — |
| SRI-hashes tegen live CDN | `node scripts/verify-sri.mjs` | Lokaal, vóór merge | Internet |

### Overgeslagen tests (verklaard)

Vier importtests worden in Node overgeslagen als `xlsx`, `mammoth` of Tesseract-taaldata niet als Node-module aanwezig zijn (`import-readers.test.js`). Die bibliotheken laadt de app in de browser vanaf het CDN; ze zijn bewust geen afhankelijkheid van de repo.

`supabase-local.test.js` wordt overgeslagen als de container `supabase_db_samen-thuis-staging` niet draait of de huidige gebruiker geen Docker-toegang heeft. De test praat uitsluitend met die expliciet benoemde lokale container en draait fixtures binnen een rollback-transactie; hij gebruikt geen productie-URL of projectkoppeling. De PostgreSQL-semantiekteststub heeft bewust geen brede default privileges. De aparte Supabase-test controleert de echte lokale platformdefaults en waarschuwt voor extra effectieve rechten op legacy- en voorkeurstabellen.

Kies voor losse SQL-runs de PostgreSQL-binaries expliciet (uitvoeren als niet-root):

```bash
runuser -u postgres -- env PG_BIN=/usr/lib/postgresql/14/bin node --test migrations-pg.test.js
runuser -u postgres -- env PG_BIN=/usr/lib/postgresql/16/bin node --test migrations-pg.test.js
```

De lokale Supabase-stack is in deze testopzet op PostgreSQL 15 gepind. Een geslaagde PostgreSQL 14- of 16-run van `migrations-pg.test.js` bewijst niet dat de volledige Supabase-stack op die versie draait.

**Niet als afgerond beschouwen.** Daarom bestaat `e2e/import-browser.mjs`: dezelfde bestanden (plus `multi.xls` en `scan.pdf`) door de echte app-laders in Chromium, inclusief SRI-controle en een manipulatietest. Stand 2026-11-08: 9/9 geslaagd met lokaal geleverde npm-bestanden. **De live-CDN-stand (`E2E_LIVE_CDN=1`) is nog niet gedraaid** (geen internettoegang tot jsDelivr in de bouwomgeving) en is verplicht vóór het mergen van PR 3.

## 2. Wat de nieuwe tests dekken

| Testbestand | Onderwerp | Aantal |
|---|---|---|
| `food-facts-core.test.js` | OFF-normalisatie, onbekend ≠ 0, kJ/natrium-afleiding, kwaliteit, GTIN, limieten (product/zoeken), cache, offline-fallback, alle foutsoorten | 13 |
| `nutrition-core.test.js` | Hoeveelheden, recepten, berekening met dekking, opgegeven waarden apart, weekmenu, boodschappen, productupdate zonder verlies, robuuste normalisatie | 11 |
| `osta-exchange-core.test.js` | Osta-tekst, schema.org JSON-LD, foutformaten, voorbeeld zonder schrijven, dubbelen, herimport (bron wint, annotaties blijven, niets verdwijnt ongemerkt), twijfelgevallen, verliesvrije export/import | 10 |
| `nutrition-integration.test.js` | Opslag in `samenThuisDataV2`, back-up/herstel, accountsync (versleuteld, conflicten), privacy, zoeken, navigatie, XSS in UI, geen netwerk bij renderen, **geen zelfstandig receptenbeheer** (ADR 0001) | 11 |
| `edge-guard.test.js` | JWT verplicht, publishable key geweigerd, CORS-allowlist, preflight, 405/413/429/503, rate limiter, opschonen, app stuurt token | 9 |
| `cdn-libs.test.js` | Exacte versies + SRI, geen ongeregistreerde CDN-URL, geen extern script in `index.html`, integriteitscontrole (goed/fout/netwerk) | 6 |
| `sw-assets.test.js` | Precache = alles uit `index.html`, bestanden bestaan, nieuwe cacheversie, offline fallback, oude caches weg | 4 |
| `integrations-policy.test.js` | Open-Meteo-bronvermelding (dubbel met `weather-attribution`), geen secrets, geen betaalde/externe AI, geen Web Push, geen nieuwe energie-/Socrata-koppeling, OFF alleen lezen, geen Osta-API | 7 |
| `quotes-core.test.js` (uitgebreid) | Lokale gedachte van de dag, geen extern script in `index.html` | +3 |
| `sync-merge.test.js` | Automatisch samenvoegen: toevoegingen van beide, verschillende velden, verwijderen, tekstlijsten, zonder basis, scenario Kees/Daphne met nagebootste cloud, echt conflict, hold, race, oude code-sync | 11 |
| `weather-attribution.test.js` | Open-Meteo-bronvermelding op drie plekken, geen sleutel, cache | 2 |
| `migrations-pg.test.js` | Migraties op een tijdelijke PostgreSQL: expliciete rolrechten, RLS/RPC's, importfixtures, ontbrekende seedtabel, gelijktijdige state-writes, finance en lokale rollback | — |
| `supabase-local.test.js` | Supabase-platformdefaults versus migratiegrants, rollen/eigenaarschap, RLS, SECURITY DEFINER en synthetische account-/legacy-importscenario's; geen Phase 3 | — |


`e2e/sync-merge.mjs` (5 controles): twee browsercontexten met nagebootste `household_data`; de oude route blijft gepauzeerd, stuurt geen verzoeken vanaf de eerste paginalaad, behoudt lokale gegevens en wijzigt de oude cloudrij niet. Dit bewijst geen werking van accountsync.

`e2e/import-browser.mjs` (9 controles): PDF via geverifieerde pdf.js-import, DOCX, XLSX (alle werkbladen), XLS, OCR van een afbeelding, gescande PDF, gemanipuleerde mammoth en pdf.js worden geweigerd.

`e2e/smoke.mjs`: Chromium en WebKit, 375/768/1280 px en 812×375 landscape, dashboard, alle geregistreerde routes, personalisatie, voeding, offline laden en RSS-fixture. Overige externe verzoeken worden geblokkeerd. Gebruik `E2E_BROWSER=webkit` voor een lokale WebKit-run.

## 3. Release-checklist

1. Branch vanaf `main` (of de vorige PR in de stapel); nooit direct op `main`. Eén onderwerp per PR (zie `docs/IMPLEMENTATION_STATUS.md` § 3).
2. `node --test *.test.js` groen (als niet-root, met PostgreSQL); bij wijzigingen aan databasebeveiliging ook de lokale Supabase-test na `db reset`.
3. Bij asset-wijziging: `?v=` in `index.html` verhoogd en `node scripts/sync-sw-assets.mjs samen-thuis-vNN-onderwerp` gedraaid (`sw-assets.test.js` controleert de lijst).
4. Bij bibliotheekwijziging: `node scripts/verify-sri.mjs` groen.
5. Browser QA op beide engines groen; controleer ook legacy-isolatie. WebKit op Linux vervangt geen fysieke iOS-test.
6. `CHANGELOG.md` en betrokken documentatie bijgewerkt.
7. PR-beschrijving: doel, bestanden, risico, testplan, wat níet getest is.
8. Eigenaar reviewt en merget. GitHub Pages publiceert `main`.
9. Na publicatie handmatig op telefoon en laptop: app openen, verversen (nieuwe service worker), Voeding openen, één barcode opzoeken (eerste live OFF-controle), weer/pollen tonen bronvermelding.
10. Edge Functions alleen na apart akkoord deployen (`docs/MIGRATIONS.md` § 3), daarna aanbiedingen testen met en zonder aanmelding.

## Praktijkcontrole accountsync (apart van CI)

Gebruik twee bevoegde accounts in een testhuishouden, bij voorkeur staging. Leg vooraf de backup- en herstelstatus vast. Voeg op beide apparaten verschillende herkenbare testboodschappen toe, controleer ontvangst na terugkeer naar de app en na offline/herverbinden, en controleer een gelijktijdige wijziging van hetzelfde testveld. Leg uitkomst, appversie en eventuele conflicten vast zonder persoonsgegevens of sleutels in logs. Stop bij ontbrekende gegevens; geen legacy-afsluiting of productie-mutaties zonder afzonderlijke goedkeuring volgens [PR E](PR_E_STATUS.md). Deze checklist is nog geen uitgevoerd praktijkbewijs.

## 4. Terugdraaien

- Frontend: revert van de merge-commit; de nieuwe service worker wordt bij de volgende versie vervangen (verhoog `CACHE` opnieuw).
- Gegevens: `nutrition` blijft in `samenThuisDataV2` staan en wordt door oudere versies bewaard; er gaat niets verloren.
- Edge Functions: vorige versie opnieuw deployen.
