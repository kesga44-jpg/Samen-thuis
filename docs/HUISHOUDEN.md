# Audit huishoudelijke workflows

| Prioriteit | Onderdeel | Vooraf | Bron en wijziging | Controle |
|---|---|---|---|---|
| P0 | Back-up en scheiding | Gedeeltelijk | householdFlow toegevoegd aan de toegestane accountvelden. Bestaande opslag, geen SQL. | Isolatie- en back-uptests |
| P0 | Startpagina en lange woorden | Gedeeltelijk | Eerste inhoud op basis van de bestaande routes. Titel krijgt zo nodig extra ruimte. | Alle routes en zeven breedtes |
| P1 | Recept naar boodschappen | Gedeeltelijk | Alleen gekoppelde maaltijden met gekozen personen en bekende grammen. Gelijke productnamen delen een regel. Handmatige regels blijven intact. | Herhalen, wijzigen, afvinken, verwijderen en voorraad getest |
| P1 | Woning, voertuigen en overdracht | Gedeeltelijk | Servicegegevens op bestaande woning- en auto-objecten, selectief afdrukken. Alleen verwijzingen invoeren, geen geheimen. | Datumtest en browserroutes, geen fysieke print |
| P1 | Contract en vooruitblik | Gedeeltelijk | Metadata op bestaande vaste lasten. Verwachte kosten en betaaldata schrijven geen transacties. | Opzeggrens en maandultimo getest |
| P1 | Agenda | Gedeeltelijk | Filterbaar weekoverzicht uit taken en deadlines. Reguliere afspraken blijven in de agenda. | Browserroutes |
| P2 | Start en signalen | Gedeeltelijk | Eerst urgente datums binnen drie dagen, dan zondag, maandgrens, overleg, avondeten en agenda. Eén dag uitstel. | Browserroutes |
| P2 | Routines | Ontbrak als gedeelde checklist | Dag, week, maand, jaar en afwezigheid delen één stapcatalogus. Alleen vinkjes en configuratie worden opgeslagen. | Herladen en navigatie |
| P2 | Besluiten en tijdlijn | Ontbrak | Gekoppelde voorstellen, opmerkingen en besluit. Historie uit besluiten en bezit. | Voorstel en antwoordformulier in browser |
| P2 | Verantwoordelijkheden | Gedeeltelijk | Vier rollen per bestaande huishoudtaak, zonder ranglijst | Browserroute |
| P3 | Toegankelijkheid | Gedeeltelijk | Native formulieren, details, voortgang en aanraakdoelen | Chromium en CI |
| P4 | Extra automatisering | Gedeeltelijk | Vrije recepttekst, vervangende ingrediënten, kosten zonder betrouwbare prijs, automatische vakantie-uitzonderingen en kilometerprognoses blijven open | Geen aannames gedaan |

Een tweede agenda, voorraad of financieel grootboek is overbodig. De koppeling gebruikt exacte productnamen en gram of kilo. Controleer zelf porties, afwijkende eenheden en handmatige boodschappen. Een open regel zonder vergelijkbare eenheid krijgt geen extra automatische regel. Voorraad wordt nooit automatisch afgeboekt. Contractdatums en aankoopgegevens worden door de gebruiker ingevuld.
