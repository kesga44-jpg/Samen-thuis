# Systeem & beheer — ontwikkelplan

Na PR 151 afzonderlijk implementeren. Geen extra betaalde diensten als bestaande architectuur volstaat.

1. Lokale begrensde foutregistratie: vaste foutcodes, tijd, module, versie, herstelstatus. Geen ruwe fouttekst, URLs, tokens, codes, persoonsgegevens of payloads in export; onbekende fouten krijgen generieke code. Opslagfalen mag app niet blokkeren.
2. Systeemstatus: onderscheid onbekend, offline, serveroverbelasting, auth, rechten, versleuteling, opslag, update, gedeeltelijke sync. Toon laatste succesvolle controle en bron. Geen extra polling bij overbelasting.
3. Sync per module: versies, pending, conflicts, laatste succes; cloud aantallen uitsluitend indien werkelijk vastgesteld. Vergelijk privacyveilige rapporten van twee apparaten.
4. Gegevensintegriteit: read-only controle van duplicaten, ontbrekende koppelingen en ongeldige referenties; geen automatische verwijdering.
5. Herstel: backoff, veilige sessievernieuwing, preview, bevestiging en geverifieerde backup voor risicovolle acties. Nooit stil overschrijven.
6. Accounts en apparaten: eigen sessies, huishouden en rechten; respecteer max twee leden. Testomgeving volledig geïsoleerd.
7. Backups, updates, integraties en feedback: status, laatste succes, veilige export, versiehistorie, privacyveilige diagnose JSON.
8. Preventieve waarschuwingen op Vandaag alleen wanneer actie nodig is; technische details onder Meer > Instellingen > Systeem & beheer.
9. Tests: offline, 401/403/429/5xx, PGRST003, opslag vol, corrupte metadata, meerdere tabs, accountwissel, privacy export, herstel zonder dataverlies, mobiele toegankelijkheid.

Acceptatie: geen productiegegevens muteren door diagnose; geen geheimen in rapport; onbekende status nooit groen; diagnostiek veroorzaakt geen verzoekstorm; tests met twee geïsoleerde accounts. Herbruikbare foutcodes voor andere apps zonder gedeelde gegevens of accounts.
