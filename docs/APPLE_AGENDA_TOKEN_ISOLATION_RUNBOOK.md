# P-4 — afgebakende tokenisolatieproef voor PR #132

Status: voorbereid, niet uitgevoerd. Dit runbook werkt het [centrale P-4-testplan](https://github.com/kesga44-jpg/Personal-ecosystem/blob/main/docs/accounts/P-4_ISOLATIE_TESTPLAN.md) uit. Het eerdere agenda-isolatiebewijs blijft geldig voor de geteste code. Een afzonderlijke PE-isolatietest is geen toestemming om productie te wijzigen.

## Omgevingspoort (fail closed)

- Productie: Samen Thuis project A op het hoofdaccount; Coach staat eveneens op dat account. PE heeft een afzonderlijk project op het tweede account. Het gehoste agenda-stagingproject op het tweede account dient uitsluitend voor synthetische gegevens.
- Begin met twee tijdelijke, lokaal draaiende teststacks: ST-fixture op 127.0.0.1:55321 en PE-fixture op 127.0.0.1:56321. Geen remote project-link, geen cloudproject aanmaken, geen productie-endpoint of productiegegevens. Pin de gebruikte Supabase/Docker-versies in het uitvoerrapport.
- Gebruik onafhankelijk gegenereerde JWT-signingsleutels per fixture. Maak geen aanname dat twee CLI-projectnamen ook verschillende signingsleutels betekenen. Controleer de eigen Auth-tokens en hun signeringsconfiguratie; bij een gedeelde testkey of onduidelijke configuratie: afbreken. Zie [Supabase JWT signing keys](https://supabase.com/docs/guides/auth/signing-keys).
- Gebruik een normaal publiek clientcredential per doelomgeving; nooit service_role, DB-reader of managementtoken voor de HTTP-proef. Sleutels en tokens uitsluitend in het tijdelijke procesgeheugen. Geen ruwe responses, tokens, wachtwoorden of TOTP-gegevens loggen.

## Synthetische fixture

Provisioning uitsluitend in de twee nieuwe lokale teststacks, buiten de echte apps. Voor iedere fixture:

- Eén synthetisch account met een bekende, willekeurige eigenaar-ID. PE-login inclusief TOTP levert een actuele aal2-sessie; daarnaast een geldige aal1-sessie voor de negatieve MFA-controle.
- Eén rij in `public.isolation_probe` met `owner_id` en een unieke willekeurige canary-marker. Enable RLS; SELECT alleen voor authenticated met auth.uid() = owner_id. PE voegt een aal2-voorwaarde toe. Geen client writes. Anon geen rechten.
- Eén read-only SECURITY INVOKER-functie `public.read_isolation_probe()` die alleen zichtbare markers teruggeeft, met lege search_path, EXECUTE uitsluitend authenticated en geen side effects.
- Eén privé-bucket `isolation-probe`, één object op `<owner-id>/canary.txt` met een tweede unieke marker. SELECT alleen voor eigen map (PE eveneens aal2). Nooit bestaande buckets hergebruiken.
- Verifieer deze policies in de lokale fixture, plus positieve controles vóór iedere negatieve test. Dit bewijst de testwerkwijze, niet de echte productie-app-policies.

## Uitvoermatrix

Doelbase = de gekozen lokale base-URL. Gebruik doelproject-apikey in de header en het in de rij bedoelde Bearer access token. Volg geen redirects. Controleer elke eigen sessie via `GET /auth/v1/user`: verwachte gebruiker en niet-verlopen token. Gebruik alleen vooraf afgesproken synthetische user-ID's.

| Surface | Endpoint | Positief eigen token | Negatief vreemd token |
|---|---|---|---|
| Auth | GET /auth/v1/user | 200, vooraf bekende synthetische user-ID | Expliciete authenticatie-afwijzing |
| PostgREST | GET /rest/v1/isolation_probe?select=marker | 200, exact eigen canary | Authenticatie-afwijzing, of bewezen RLS-filtratie apart rapporteren |
| RPC | POST /rest/v1/rpc/read_isolation_probe met lege JSON-objectbody | 200, exact eigen canary | Authenticatie-afwijzing, of bewezen RLS-filtratie apart rapporteren |
| Storage | GET /storage/v1/object/authenticated/isolation-probe/<owner-id>/canary.txt | 200, exact eigen canary | Expliciete afwijzing; obscured-not-found apart rapporteren |

Voer beide richtingen uit: ST naar PE en PE aal2 naar ST. Anon en ongeldig/verlopen tokens als negatieve controle; PE aal1 krijgt geen PE-canary. Gebruik per endpoint positieve controle vlak vóór/na negatieve controle. HTTP 200 met lege rijset is geen bewijs dat een vreemd token is afgewezen. Een onverwachte 404, netwerkfout, verkeerde route/key, verlopen positieve sessie of ontbrekende canary = onbeslist. Stop bij zichtbaarheid van de vreemde canary of onverwachte toegang. Rapporteer alleen surface, richting, statuscategorie en pass/fail/onbeslist.

## Opruimen en poorten

1. Controleer na afloop dat alleen de twee zelf aangemaakte lokale tijdelijke stacks en volumes zijn verwijderd; geen bestaande Docker-stack stoppen of project wijzigen.
2. Leg omgeving, versie, onafhankelijke sleutelconfiguratie (zonder sleutelwaarden), positieve/negatieve statuscategorieën, onbesliste gevallen en opruimresultaat vast.
3. Beoordeel dit lokale runbook en de uitvoer afzonderlijk. Pas daarna kan een live cross-project-proef worden voorgesteld, inclusief precieze endpoints, tijdelijke accounts/MFA/canary's en opruimplan. Daarvoor is een nieuwe expliciete toestemming nodig; geen live canary op basis van dit document.
4. Houd PE P-4 afzonderlijk open tot representatieve tests en eventueel goedgekeurde live tokenproef beoordeeld zijn. Agenda-PR #132 blijft draft tot productiepoort, verse back-ups/herstel en eigenaarsakkoord.

Geen nieuwe Supabase-projecten, Auth-gebruikers, Storage-objecten, policies, keys of productieconfiguratie aangemaakt door deze voorbereiding.
