# Isolatiebewijs PR #132 — 20 december 2026

**Status: agenda-specifieke lokale en hosted stagingcontroles geslaagd; geen productievrijgave.**

Geteste code: `0db75c835d6e62f758a5f62701adec53e70bebe7`. Alleen synthetische gegevens in tests. Geen productiegegevens gewijzigd, geen persoonsgegevens of sleutels in dit rapport.

## Scope en geldende besluiten

ADR 0001 in Personal Ecosystem definieert ISO-1–12 voor de oorspronkelijke gedeelde-projectarchitectuur. B-35/ADR 0032 herziet de PE-project- en Auth-keuze: PE heeft een eigen project, Samen Thuis blijft eigenaar van public, Coach is afzonderlijk. Dit is geen vrijstelling van isolatie. Het nieuwe agenda-object behoort uitsluitend tot Samen Thuis en is als additieve verandering van public bedoeld; het raakt geen ander app-schema, Auth, Storage, bestaande planningsrows of andere projecten. De oude, formele PE P-4-tokenisolatiepoort is niet automatisch gesloten door projectscheiding.

## Controle per criterium

| Criterium | Resultaat en bewijs | Scope |
|---|---|---|
| ISO-1 | Groen: inbox RLS aan, gecontroleerd in hosted staging en lokale migratie-delta. | Nieuwe Samen Thuis-tabel. |
| ISO-2 | Groen: anon kan inboxkolommen niet lezen/schrijven en kan geen agenda-RPC uitvoeren. | Nieuwe objecten, lokaal en hosted. |
| ISO-3 | Groen: geen onvoorwaardelijke inboxpolicy; eigenaar én huishoudlid vereist. | Hosted catalogus en RLS-tests. |
| ISO-4 | Groen: pair/revoke zijn SECURITY DEFINER met lege search_path, anon/PUBLIC ingetrokken; opslag-RPC is SECURITY INVOKER, alleen serverrol uitvoerbaar. | Nieuwe functies, code, lokale en hosted controles. |
| ISO-5 | Groen: enkel bedoelde FK naar huishoudlidmaatschap binnen public; geen nieuwe cross-app-FK. | Hosted catalogus en migratie. |
| ISO-6 | Groen binnen agenda-scope: echte lokale Supabase-baseline zonder agenda-migratie; Auth en Storage schema en bucketinventaris identiek vóór/na. Exacte public/Auth/Storage-schemaherstelvergelijking na rollback en identieke heruitvoering geslaagd. Public wordt uitsluitend uitgebreid met inbox plus 3 RPC's. | Niet tegen een productie-kopie; geen nieuwe ontwikkelapp in public. |
| ISO-7 | Groen: eigenaar vs huisgenoot vs vreemde vs anon, intrekken, serverrol en replay getest. | Synthetische accounts, lokale tests en hosted stagingrapport. |
| ISO-8 | De fysieke projectscheiding is vastgesteld en de bestaande lokale huishouden/legacy-isolatiecontroles slagen. Geen nieuwe toegang tot sport-, lichaams-, gezondheids- of questgegevens. | De oude volledige cross-project tokenproef (ADR 0032/P-4) is niet uitgevoerd en vraagt apart akkoord; geen volledige algemene ISO-8/P-4-vrijgave claimen. |
| ISO-9 | Groen: de nieuwe opslag-RPC schrijft uitsluitend inbox; Edge Function raakt household_state niet aan. Browser gebruikt bestaande accountsync zonder nieuw data-eigenaarschap. | Code- en toegangscontrole. |
| ISO-10 | Groen voor bestaande Storage: schema, policies en bucketinventaris identiek in volledige lokale baseline. Geen nieuwe bucket of Storage-schrijfrecht. | Sport-media van de oude gedeelde-projectarchitectuur niet onderdeel van deze migratie. |
| ISO-11 | Groen voor Samen Thuis: volledige testworkflow incl. PostgreSQL, historische en actuele geïsoleerde Supabase-tests, Chromium en WebKit geslaagd. | Geen productieproef of fysieke iPhone. |
| ISO-12 | Open voor productie: Security Advisor na toegestane uitrol; geen productie-acties op basis van dit rapport. | Apart vrijgavepunt. |

## CI-bewijs op genoemde codecommit

- [Tests, inclusief PostgreSQL](https://github.com/kesga44-jpg/Samen-thuis/actions/runs/50603164933): geslaagd.
- [Agenda staging, inclusief nieuwe migration-delta, historical en isolated](https://github.com/kesga44-jpg/Samen-thuis/actions/runs/50603164966): alle jobs geslaagd.
- [Browser QA, Chromium en WebKit](https://github.com/kesga44-jpg/Samen-thuis/actions/runs/50603164932): beide jobs geslaagd.
- [Hosted stagingrapport](../../docs/APPLE_AGENDA_STAGING_REPORT.md): echte HTTPS-gateway, moderne api-key en onafhankelijke koppelcode, ciphertext, rate limit, herroeping en gebruikersisolatie; JWT-controle aan.

## Resterende vrijgavevoorwaarden

- Laat de eigenaar de toepassing van de historische ISO-8/P-4-criteria op de inmiddels gescheiden projecten bevestigen; onafhankelijke live cross-project tokenproeven alleen met afzonderlijk akkoord. De agenda-specifieke tests geven geen algemene certificering van andere apps.
- Maak vlak vóór livegang een verse versleutelde database- én Storage-back-up met herstelbewijs volgens ADR 0010/0014. Eerdere geslaagde back-ups zijn geen verse vrijgave.
- Expliciet eigenaarsakkoord voor de beperkte productie-migratie en Edge Function; geen andere project- of schemawijzigingen, gateway-JWT blijft aan.
- Na gecontroleerde uitrol: Security Advisor en synthetische rooktest; eigenaar beslist over merge; echte iPhone-test en activatie.

Geen productie-deploy, merge of migratie uitgevoerd.
