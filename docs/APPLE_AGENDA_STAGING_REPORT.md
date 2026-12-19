# Hosted Apple Agenda staging — 19 december 2026

**Status: hosted transporttest geslaagd; geen productie-installatie of vrijgave.**

Een apart tijdelijk Supabase-project (tweede account, eu-west-1) is gebruikt met uitsluitend synthetische testgegevens. De prerequisieten voor huishoudlidmaatschap en RLS kwamen uit de bestaande chalkboard-migratie; de membership-helper heeft dezelfde lege search_path als productie. De exacte nieuwe agenda-inboxmigratie was toegepast. De eerste Edge Function-versie gaf 503 bij geldige credentials; Postgres rapporteerde `permission denied for table apple_agenda_inbox` tijdens het opslaan met de beperkte kolomgrants. De moderne gateway en lookup werkten wel.

Oplossing: SECURITY INVOKER-RPC `store_apple_agenda_snapshot`, alleen EXECUTE voor service_role, geen bredere tabel- of kolomgrants. De RPC gebruikt de huidige kolomrechten en doet een atomaire compare-and-swap en 60-secondencontrole. De aangepaste functie is onveranderd met JWT-verificatie aan in hosted staging gedeployed.

| Hosted controle | Resultaat |
|---|---|
| Geen API-key / verkeerde API-key | 401 / 401 |
| Geldige API-key, ontbrekende / verkeerde koppelcode | 401 / 401 |
| Geldige API-key + geldige koppelcode, zonder Authorization | 200, accepted=true |
| Direct opnieuw verzenden | 429 |
| Opgeslagen envelope bevat geen synthetische plaintext; RSA-OAEP/AES-GCM ontsleutelt tot exact oorspronkelijke JSON | Geslaagd |
| Eigenaar leest inbox, huisgenoot en externe gebruiker niet | Geslaagd |
| Alleen service_role kan opslag-RPC uitvoeren; service_role heeft geen SELECT op envelope | Geslaagd |
| Verouderde compare-and-swap | Geweigerd |
| Koppelcode ingetrokken via owner-RPC, opnieuw aanvragen | 401 |

Geen productiegegevens, productiesleutels, echte afspraken of Cloudflare gebruikt. Geen credentials in dit rapport. De tijdelijke omgeving blijft los van Samen Thuis en Personal Ecosystem.

**Grenzen:** dit is een hosted transport- en gerichte RLS-test, geen volledige gecombineerde ISO-1–11-test, geen volledige productie-kopie en geen echte iPhone-test. De historische en actuele lokale databasecontroles blijven in CI; de lokale gateway-test is vervangen door dit aantoonbare hosted bewijs omdat CLI 3.1.0 de moderne keyvariabelen niet levert. Vóór productie: CI groen, formeel isolatierapport inclusief verwachte additieve public-wijziging, verse back-ups/hersteltests en afzonderlijk eigenaarsakkoord. Dit rapport geeft geen toestemming om productie te wijzigen.
