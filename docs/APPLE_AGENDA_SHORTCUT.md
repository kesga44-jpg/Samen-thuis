# Apple Agenda naar Samen Thuis — installatie en test

Status: backend uitgerold op productie (20 december 2026); frontend nog in PR #132, iPhone-test open. Project A / Samen Thuis (`vwfuetxgapzfivydzhxc`), GitHub Pages; geen Cloudflare. Geen wijziging in Coach of Personal Ecosystem.

## Architectuur en grenzen

De bestaande `planning` en `calendars` zijn versleuteld in `household_state`. Een server kan die niet zelfstandig ontsleutelen. De telefoon verstuurt een beperkte momentopname via HTTPS; de Edge Function verwerkt die tijdelijk in geheugen en versleutelt die vóór opslag met een unieke RSA-OAEP/AES-GCM-sleutel. De wachtrij bewaart alleen de laatste versleutelde momentopname (max 192 KiB aanvraag, maximaal één succesvolle inzending per minuut per koppeling); de browserprivate sleutel is lokaal versleuteld met de bestaande huishoudcode. De functie logt geen inhoud of token. Dit is **geen** end-to-end-versleuteling van telefoon tot browser: de Edge Function ziet de invoer kortstondig. Deel geen medische, cliënt-, werkvertrouwelijke of andere privéagenda’s. De bestaande versleutelde huishoudsync blijft intact.

Een apparaatgebonden, willekeurige 256-bit koppelcode geeft uitsluitend schrijfrecht naar zijn eigen inbox; de database bewaart alleen de SHA-256-hash. Lidmaatschap is vereist voor koppelen, lezen en intrekken; het verwijderen van een lid trekt zijn koppeling in via de foreign key. De gateway behoudt `verify_jwt=true`; volgens de actuele [Supabase-documentatie](https://supabase.com/docs/guides/functions/auth-headers) accepteert deze ook moderne API-keys in de apikey-header. De handler controleert de exacte publieke projectsleutel uit `SUPABASE_PUBLISHABLE_KEYS.default` en daarnaast de onafhankelijke koppelcode. Een publieke sleutel alleen geeft geen toegang. Gebruik geen Authorization-header in de opdracht. De Edge Function leest uitsluitend de moderne server-side sleutel uit `SUPABASE_SECRET_KEYS.default` voor de interne Data API, via de apikey-header. De lokale CLI kan enkelvoudige moderne variabelen `SUPABASE_PUBLISHABLE_KEY` en `SUPABASE_SECRET_KEY` leveren; die worden alleen gebruikt als de overeenkomstige JSON-variabele ontbreekt, nooit als die ongeldig is. Geen service key, huishoudcode of persoonlijk wachtwoord in de opdracht. RLS en kolomgrants beperken de wachtrij. Het opslaan gebeurt via een beperkte SECURITY INVOKER-RPC die uitsluitend uitvoerbaar is door service_role en atomair de pairing, vorige snapshot en snelheidslimiet controleert. De Edge Function raakt `household_state` niet aan. Geen fallback op legacy keys. De secret key mag nooit naar de cliënt.

De gekoppelde browser verwerkt de laatste snapshot na een geslaagde accountsync. De volgende bestaande syncronde deelt de resultaten met de huisgenoot. iOS verstuurt wel op de achtergrond, maar zolang geen gekoppelde browser geopend is blijft de snapshot in de wachtrij. Geen tweede planning, geen nieuw Supabase-project. Eén koppeling per account/huishouden; opnieuw koppelen maakt de vorige code en inbox ongeldig. Bewaar koppeling in dezelfde browser/PWA; na wissen browserdata opnieuw koppelen. Intrekken wist alleen de inbox en laat planning intact.

## Productie-installatie (backend uitgevoerd op 20 december 2026)

1. Controleer CI en SQL/RLS-tests en het [hosted stagingrapport](APPLE_AGENDA_STAGING_REPORT.md). De lokale CLI levert niet dezelfde moderne key-omgevingsvariabelen als hosted Supabase; het hosted gatewaybewijs is daarom apart uitgevoerd. Controleer de bestaande productie-isolatie (ISO-1–11), maak een verse versleutelde database- én Storage-back-up en test herstel volgens ADR 0010. Vraag expliciet akkoord vlak voor uitvoering.
2. Productie heeft de geteste SQL via Supabase MCP geregistreerd als versie `20261220164159`. De oorspronkelijke staging/CI-versie `20261218092400` is daarom in deze PR hernoemd; SQL-inhoud ongewijzigd. Voer deze migratie niet opnieuw uit op productie. Voor een nieuw project: pas alleen de nieuwe migratie `20261220164159_apple_agenda_inbox.sql` op project A toe; geen seed, geen project B. Controleer grants, RLS en advisors.
3. Deploy alleen `apple-agenda` met `verify_jwt=true`. Controleer in Edge Functions → Secrets dat de standaard runtimevariabelen SUPABASE_PUBLISHABLE_KEYS en SUPABASE_SECRET_KEYS aanwezig zijn met een default-key. Gebruik de bestaande project-URL, maak geen aparte sleutels aan als dat niet nodig is. Verifieer via de echte gateway (zonder Authorization-header): ontbrekende/verkeerde apikey → 401, geldige apikey zonder koppelcode of met verkeerde code → 401, beide correct → 200. Controleer dat uitsluitend ciphertext is opgeslagen. Verifieer ook de moderne server-side Data API-call. Als de gateway de moderne apikey nog niet accepteert, stop de uitrol; schakel JWT-verificatie niet uit. De bestaande andere functies en legacy keys worden niet gewijzigd.
4. Merge de PR na succesvolle staging en productievoorbereiding; vernieuw de PWA. Bij rollback eerst de functie verwijderen/deactiveren en importkoppeling stoppen, dan rollback-SQL (wachtrij vervalt; bestaande planning blijft).
5. Verifieer met twee testaccounts/huishoudens en een synthetische afspraak op een echte iPhone, niet met privéafspraken.

## Samen Thuis

1. Open en meld aan in Samen Thuis. Zorg dat accountsync en huishoudcode werken; synchroniseer.
2. Instellingen → Huishouden → Agenda’s beheren: maak zo nodig de gewenste Apple-agenda aan met exact dezelfde naam. Kies Kees, Daphne of Samen. Gebruik geen agenda met dezelfde naam tweemaal.
3. In hetzelfde onderdeel: Apple Agenda automatisch importeren. Vink uitsluitend de agenda’s aan die je wilt delen, druk Koppelen en kopieer de eenmalige 64-tekens koppelcode. Opnieuw koppelen trekt de oude code in.
4. Ga naar Supabase-dashboard → Samen Thuis → Settings → API Keys → Publishable keys. Kopieer de sleutel genaamd **default** (begint met sb_publishable_). Gebruik nooit een secret-key of legacy anon-JWT; de publieke sleutel is niet je koppelcode.

## iPhone (Opdrachten)

Deze instructies zijn afgestemd op de bestaande opdracht: Zoek agenda-activiteiten → Herhaal met elk onderdeel → Formatteer `HH:mm` / Tijdtekst → Formatteer `yyyy-MM-dd` / Datumtekst → Tekst → Stop herhalen → Combineer met Nieuwe regels → Kopieer naar klembord. Behoud de herhaling en beide datumformaten; vervang alleen de zoeklogica en de eindactie en voeg de benodigde snapshotvariabelen toe.

1. Open Opdrachten, open de opdracht 'Agenda naar samen thuis' via de drie puntjes. Dupliceer hem eventueel voor de eerste test.
2. Leg aan het begin één huidige datum/tijd vast (variabele Nu). Formatteer als ISO 8601 met tijdzone (`yyyy-MM-dd'T'HH:mm:ssZZZZZ`) → CapturedAt. Maak vanuit Nu Vandaag (begin van de dag), ThroughDatum (Vandaag + 29 kalenderdagen) en Grens (Vandaag + 30 kalenderdagen). Formatteer Vandaag en ThroughDatum als `yyyy-MM-dd` → From en Through. Daarmee omvat de snapshot precies 30 kalenderdagen, inclusief vandaag.
3. Corrigeer de bestaande Zoek agenda-activiteiten: de optie 'een of meer' mag alleen voor de alternatieve agendanamen gelden, niet tegelijk voor een datumvoorwaarde. Zoek eerst activiteiten met begindatum tussen Vandaag (00:00:00) en Grens min één seconde. Filter daarna de gevonden lijst op 'een of meer' van de geselecteerde agenda's. Als de tweede filter een verplichte begindatum bevat, kies een datum in het verleden die niet in de eerste zoekperiode valt (bijvoorbeeld 1 januari 2000), zodat die OR-voorwaarde geen resultaat toevoegt. Controleer expliciet dat de tweede filter de uitkomst van de eerste als invoer gebruikt. Als jouw iOS geen filter op de gevonden lijst aanbiedt, gebruik per geselecteerde agenda één Zoek agenda-activiteiten met 'alle' voorwaarden: begindatum op of na Vandaag, begindatum vóór Grens en Agenda is [naam]; voeg de resultaten samen tot één lijst. Nooit alle verschillende agendanamen tegelijk met 'alle' combineren. Laat Limiet uit. Gebruik lokale datum/tijd, ook tijdens reizen. Maak geen momentopname na een fout bij toegang tot Agenda.
4. Tel de definitief gefilterde agenda-activiteiten → Count. Gebruik precies dezelfde lijst als invoer voor Herhaal met elk onderdeel. Behoud Formatteer (`HH:mm`) → Tijdtekst en Formatteer (`yyyy-MM-dd`) → Datumtekst, met de eigenschap Begindatum van Herhaal onderdeel als invoer voor beide formatteringen. Selecteer in de tekstactie bij Herhaal onderdeel expliciet de eigenschap Titel. Bij Hele dag laat Tijdtekst leeg. Vervang regeleinden en verticale strepen in titels door een spatie. Behoud de huidige vijfveldsregel met afsluitende verticale streep:
   `Agendanaam | 2026-12-18 | 09:00 | Titel |`
   Optioneel: voeg de eindtijd toe als zesde veld (`... | | 10:00`); zonder zesde veld blijft de eindtijd leeg. Persoon volgt altijd de instelling in Samen Thuis. Combineer de herhaalresultaten met Nieuwe regels → AgendaTekst. Bij Count = 0: gebruik expliciet een lege tekst. Meerdere dagen worden in deze versie op de startdatum getoond.
5. Voeg een Tekst-actie toe → AgendaNamen. Schrijf elke geselecteerde agendanaam exact één keer op een eigen regel, ook als die agenda leeg is. Neem alle werkelijk geselecteerde namen uit de oorspronkelijke opdracht over (controleer ook eventueel buiten beeld staande filters). Dezelfde namen moeten in Samen Thuis bij het koppelen zijn gekozen. Voorbeeld: 'Agenda A' en 'Agenda B' op twee regels.
6. Verwijder of schakel interactieve eindacties uit (Toon resultaat, Kopieer naar klembord, Open app, Deel). Voeg 'Haal inhoud van URL op' toe:
   URL: `https://vwfuetxgapzfivydzhxc.supabase.co/functions/v1/apple-agenda`
   Methode: POST. Headers:
   - apikey: [moderne sb_publishable_-sleutel genaamd default]
   - Verwijder de eerdere Authorization-header volledig; geen Bearer-token nodig.
   - x-agenda-token: [eenmalige koppelcode]
   - Content-Type: application/json
   Request body: JSON, voeg velden toe zoals hieronder. Getallen zijn type **Getal**, de rest **Tekst**.

   | Veld | Type | Waarde |
   |---|---|---|
   | version | Getal | 1 |
   | capturedAt | Tekst | CapturedAt |
   | from | Tekst | From |
   | through | Tekst | Through |
   | calendars | Tekst | AgendaNamen |
   | count | Getal | Count |
   | text | Tekst | AgendaTekst |

7. Test handmatig, sta toegang tot gekozen agenda’s en de URL toe. Verwachte JSON: `{"accepted":true}`. Open dezelfde Samen Thuis-app, kies Nu synchroniseren, controleer agenda; een extra syncronde deelt het resultaat. Herhaal (wacht minstens 60 seconden) en controleer dat geen dubbel item verschijnt. Wijzig daarna de testafspraak, verifieer dat de oude positie weg is; verwijder de testafspraak en controleer.
8. Personaliseer de automatie: Opdrachten → Automatisering → + → Tijdstip → dagelijks 07:00 → Voer onmiddellijk uit → selecteer 'Agenda naar samen thuis'. Herhaal 12:00 en 18:00. Optioneel App → Agenda → Is gesloten → Voer onmiddellijk uit. Schakel meldingen van geslaagde runs desgewenst uit. Test ook terwijl vergrendeld. De wachtrij wordt pas door de gekoppelde browser verwerkt wanneer die online geopend is.

## Reconciliatie en veiligheid

- Eén snapshot voor de exact gekoppelde agenda’s, inclusief lege agenda’s; een ongeldig veld, aantal of scope weigert de hele import. Een valide telling van nul betekent werkelijk nul afspraken binnen de periode. Schakel de opdracht uit bij veranderde agendatoegang.
- Alleen bronrecords van hetzelfde account die binnen het meegegeven datumvenster én actieve agenda vallen kunnen verdwijnen. Uitgesloten of ongemapte agenda’s, historische items, handmatige afspraken en eerdere handimports blijven behouden. Een match met eerder handmatig geïmporteerd item maakt geen duplicaat maar neemt het item niet over; zulke oudere exemplaren worden dus niet automatisch verplaatst/gewist.
- Geen stabiele Apple event-ID beschikbaar via het bestaande tekstformaat; herkenning gaat via agenda/datum/tijd/titel. Wijzigingen in deze velden zijn verwijderen + toevoegen. Gelijknamige afspraken op exact hetzelfde tijdstip worden samengevoegd. Eindtijd wordt bijgewerkt. Geen locaties, notities of deelnemers verstuurd. Geen terugschrijven naar Apple.
- Als een eerder automatisch geïmporteerde afspraak handmatig in Samen Thuis wordt verwijderd, keert hij bij een volgende Apple-snapshot terug zolang hij in Apple bestaat. Wijzig de bron in Apple om dit te voorkomen.
- De app gebruikt het huidige datamodel; geen nieuwe kalenderfunctie en geen wijziging van de bestaande conflictbehandeling. De laatste ontvangen snapshot wordt overschreven, niet als tweede kalender bewaard. Niet buiten datumvenster verwijderen; oude gebeurtenissen blijven historie.
