# Samen Thuis en Companion OS

Samen Thuis geeft een zelfstandig Companion-apparaat alleen-lezen toegang tot een versleutelde momentopname via Supabase A. De eigenaar kiest bij registratie de categorieën en publiceert een momentopname vanuit **Instellingen → Synchronisatie → Companion OS**. Agenda-items en voorraadproducten worden per publicatie aangevinkt. Het apparaat gebruikt zijn eigen sleutel en toegangscode.

## Ingebruikname

1. Test de migraties en deze flow op een lokale Supabase-stack. Pas daarna de migraties `20261226093000_companion_devices.sql` en `20261226094000_companion_rpc.sql` in volgorde toe tijdens een goedgekeurde uitrol.
2. Laat Companion OS lokaal een RSA-OAEP/SHA-256-sleutelpaar genereren met 3072 bits en exponent 65537. Exporteer alleen de openbare JWK (`kty`, `n`, `e`). De privésleutel blijft op het apparaat.
3. Meld je in Samen Thuis aan als eigenaar, ontgrendel de huishoudsync en open **Instellingen → Synchronisatie → Companion OS**. Vul een apparaatnaam en de JWK in en kies toegestane categorieën en stel de geldigheid voor dit apparaat in.
4. Zet de eenmalig getoonde JSON met `version`, `projectUrl`, `publishableKey`, `deviceId` en `credential` over naar het apparaat via een kanaal dat jij beheert. Bewaar de JSON en de privésleutel alleen in de beveiligde opslag van het apparaat.
5. Kies **Gegevens delen** bij het apparaat, vink de gewenste agenda-items en voorraadproducten aan en publiceer. Publiceer opnieuw zodra je de weergave wilt actualiseren. De publicatietijd geeft aan hoe actueel de momentopname is.
6. Kies **Intrekken** om ophalen te blokkeren en de opgeslagen snapshot voor dat apparaat te verwijderen. Dit kan eerder ontsleutelde gegevens op het apparaat niet wissen.

## Geldigheid per apparaat

| Instelling | Gedrag |
| --- | --- |
| 30 dagen · handmatig verlengen | **Verleng toegang** maakt het apparaat weer 30 dagen geldig vanaf het moment van verlengen. |
| 30 dagen · verlengen bij publiceren | Elke geslaagde publicatie vóór de vervaldatum maakt het apparaat opnieuw 30 dagen geldig. Na verlopen kan de eigenaar de toegang herstellen met **Verleng toegang**. |
| Geen vervaldatum | Toegang blijft geldig tot de eigenaar die intrekt. |

De eigenaar kan de instelling voor elk apparaat wijzigen. Daarbij blijft dezelfde toegangscode geldig. Bij het opslaan van een instelling met een einddatum begint een nieuwe periode van 30 dagen. Intrekking is definitief voor de betreffende koppeling.

## Ophalen door Companion OS

Stuur een HTTPS POST naar `{projectUrl}/rest/v1/rpc/companion_read` met `apikey: {publishableKey}` en `Content-Type: application/json`. Gebruik de Supabase-rol `anon`, dus stuur geen gebruikerssessie mee. Zet de apparaattoegangscode in de JSON-body als `p_credential`, het apparaat-ID als `p_device` en de laatst geaccepteerde versie als `p_after_revision` (0 bij de eerste aanvraag). Bewaar of log de code nergens buiten de beveiligde apparaatopslag.

Het antwoord is `null` bij onbekende, ongeldige, verlopen of ingetrokken toegang. Bij geldige toegang heeft het antwoord velden `revision`, `publishedAt`, `expiresAt` en `envelope`. Een revisie 0 betekent dat nog niets gepubliceerd is. Een lege envelop bij dezelfde revisie betekent dat er geen nieuwe inhoud beschikbaar is. Wis bij geweigerde toegang of lokale overschrijding van een ingevulde `expiresAt` de beschikbare weergave. Een geldige koppeling zonder vervaldatum heeft `expiresAt: null`. Bij netwerkuitval kan de laatste geaccepteerde versie als verouderd worden getoond zolang de koppeling lokaal geldig is.

Envelop v1 heeft de velden `v`, `iv`, `key`, `ciphertext`. De laatste drie zijn base64url zonder padding. Ontsleutel `key` met RSA-OAEP met SHA-256, MGF1-SHA-256 en leeg label. Gebruik de resulterende 32 bytes als AES-256-GCM-sleutel, `iv` als 12-byte nonce en `ciphertext` als ciphertext met de aangehechte 128-bit tag. De UTF-8 additional authenticated data is `samen-thuis-companion:v1:{deviceId}:{revision}`. Accepteer alleen een strikt nieuwere revisie met een geldige tag en sla deze samen met de geaccepteerde snapshot op. De ontsleutelde UTF-8 JSON heeft `generatedAt` en `sections`.

| Categorie | Velden | Selectie |
| --- | --- | --- |
| `planning` | `id`, `title`, `date`, `time`, `endTime` | Aangevinkte afspraken in de komende 14 kalenderdagen inclusief vandaag |
| `groceries` | `id`, `label`, `checked` | De boodschappenlijst |
| `chores` | `id`, `date`, `status` (`open` of `done`) | Geplande herhalingen in de komende 14 kalenderdagen inclusief vandaag |
| `meals` | `date`, `title`, `type` | Maaltijdplanning in de komende 14 kalenderdagen inclusief vandaag |
| `stock` | `id`, `label`, `amount`, `unit` | Aangevinkte voorraadproducten |

Elke publicatie vervangt alle secties van de vorige publicatie voor het apparaat. Financiën, profielen, recepten, notities, reizen en vriezergegevens vallen buiten dit contract. Een Companion-apparaat kan geen huishoudgegevens wijzigen. De backend bewaart het versleutelde pakket en een hash van de apparaattoegangscode.

## Verificatie en herstel

- Draai `node --test *.test.js` met PostgreSQL 14–16.
- Probeer eigenaar, huisgenoot, eigenaar van een ander huishouden en het apparaat afzonderlijk. Controleer publicatie, intrekking, verlopen toegang, verkeerd token, scope, ontbrekende momentopname en dezelfde of oudere revisie.
- Test de overdracht en ontsleuteling vanaf een Companion OS-apparaat tegen een lokale Supabase-stack voordat je productie activeert.
- De rollback van de tweede migratie verwijdert de RPC's en sluit daarmee de koppeling af. De tabellen en versleutelde snapshots blijven dan beschikbaar voor herstel. Draai de tabelrollback daarna alleen na een back-up en een besluit om de apparaatregistraties en snapshots definitief te verwijderen.
