(function(){
 'use strict';
 const D=window.SamenThuisDiagnostics;
 if(!D)return;
 let storage;
 try{storage=window.sessionStorage;}catch{}
 let store=D.create(storage);
 let scope='';
 let lastSuccess=null;
 let integrity=[];
 function setAccount(uid){
 const next=typeof uid==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(uid)?uid.toLowerCase():'';
 if(next===scope)return;
 scope=next;
 lastSuccess=null;
 integrity=[];
 if(!scope){store=D.create(undefined);return;}
 let backing;try{backing=window.localStorage;}catch{}
 const prefix='st-diagnostics-account:'+scope+':';
 store=D.create({getItem:k=>backing.getItem(prefix+k),setItem:(k,v)=>backing.setItem(prefix+k,v),removeItem:k=>backing.removeItem(prefix+k)});
 }

 const labels={SERVER_POOL:'Databaseverbinding bezet',SERVER_TIMEOUT:'Server reageert niet tijdig',OFFLINE:'Apparaat offline',NETWORK_ERROR:'Verbindingsprobleem',AUTH_ACCESS:'Account of toegang controleren',AUTH_EXPIRED:'Aanmelding verlopen',FORBIDDEN:'Onvoldoende rechten',MIGRATION_REQUIRED:'Database-update vereist',SYNC_PARTIAL:'Synchronisatie onvolledig',SYNC_CONFLICT:'Synchronisatieconflict',KEY_INVALID:'Versleutelingscode controleren',STORAGE_FULL:'Opslag vol',STORAGE_ERROR:'Opslagprobleem',APP_ERROR:'Onverwachte appfout',IMPORT_ERROR:'Import mislukt',UPDATE_ERROR:'Update mislukt',UNKNOWN:'Onbekende fout'};
 const advice={SERVER_POOL:'Wacht minimaal een minuut; voorkom herhaald synchroniseren.',SERVER_TIMEOUT:'Wacht even en probeer later opnieuw.',OFFLINE:'Controleer wifi of mobiele data.',NETWORK_ERROR:'Controleer de verbinding; probeer later opnieuw.',AUTH_ACCESS:'Controleer je aanmelding en huishoudlidmaatschap.',AUTH_EXPIRED:'Meld je opnieuw aan met hetzelfde account.',FORBIDDEN:'Controleer de toegangsrechten.',MIGRATION_REQUIRED:'Deel het rapport met de beheerder.',SYNC_PARTIAL:'Controleer de synchronisatiestatus per onderdeel.',SYNC_CONFLICT:'Vergelijk beide versies voordat je een keuze maakt.',KEY_INVALID:'Controleer de bestaande huishoudcode; wijzig deze niet zomaar.',STORAGE_FULL:'Maak eerst een veilige back-up; wis geen appgegevens.',STORAGE_ERROR:'Deel het rapport; maak indien mogelijk een back-up.',APP_ERROR:'Deel het rapport en beschrijf de handeling.',IMPORT_ERROR:'Controleer de import voordat je opnieuw importeert.',UPDATE_ERROR:'Controleer de appversie en verbinding.',UNKNOWN:'Deel het rapport en beschrijf wat er gebeurde.'};
 function assetVersion(name){for(const script of document.scripts){try{const u=new URL(script.src,location.href);if(u.origin===location.origin&&u.pathname.split('/').pop()===name){const v=u.searchParams.get('v');if(/^\d{1,8}$/.test(v||''))return Number(v);}}catch{}}return null;}
 function sections(){try{return (window.SamenThuisAccountSync?.diagnosticSections()||[]).filter(x=>/^[a-zA-Z][a-zA-Z0-9_-]{0,60}$/.test(x.section)&&['Conflict','Mislukt','Niet bevestigd','Verstuurd','Ontvangen','Basis bevestigd'].includes(x.status)).map(x=>({section:x.section,status:x.status}));}catch{return [];}}
 function sectionHtml(){const rows=sections();return '<details><summary>Synchronisatie per onderdeel</summary><p>Laatste beschikbare ronde op dit apparaat; geen bewijs van synchronisatie bij je huisgenoot.</p>'+(rows.length?'<ul>'+rows.map(x=>'<li>'+x.section+' · '+x.status+'</li>').join('')+'</ul>':'<p>Nog niet gecontroleerd.</p>')+'</details>';}
 function queueStatus(){try{return window.SamenThuisAccountSync?.diagnosticQueue()||{status:'unknown'};}catch{return {status:'unknown'};}}
 function queueHtml(){const q=queueStatus();const names={planning:'Agenda',meals:'Maaltijden',groceries:'Boodschappen',chores:'Huishouden',stock:'Voorraad',trips:'Reizen',tripFolders:'Reismappen',tripSections:'Reisonderdelen',cars:'Voertuigen',fuelEntries:'Tankbeurten',budgetV23:'Financiën',home:'Woning',freezer:'Vriezer',ideas:'Ideeën'};const pending=(q.pendingModules||[]).filter(k=>Object.hasOwn(names,k)).map(k=>names[k]);return '<details><summary>Synchronisatiewachtrij</summary>'+(q.status==='local'?'<p>Onderdelen met onbevestigde lokale wijzigingen: '+q.pending+'</p>'+(pending.length?'<p>Wachtend: '+pending.join(', ')+'</p>':'')+(q.otherPending?'<p>Overige onderdelen: '+q.otherPending+'</p>':'')+'<p>Open conflicten: '+q.conflicts+'</p><p>Open financiële conflicten: '+q.financialConflicts+'</p><p>Synchronisatie bezig: '+(q.busy?'Ja':'Nee')+'</p>':'<p>Wachtrij niet vastgesteld voor dit account.</p>')+'<p>Lokale indicatie; geen onafhankelijke serverbevestiging.</p></details>';}
 function accountStatus(){try{return window.SamenThuisAccountSync?.diagnosticAccount()||{session:'unknown',household:'unknown'};}catch{return {session:'unknown',household:'unknown'};}}
 function integrationHtml(){const rows=sections();const modules=[['Agenda',['planning','calendar']],['Boodschappen',['groceries']],['Huishouden',['chores']],['Reizen',['trips','tripFolders','tripSections']],['Auto',['cars','fuelEntries']],['Financiën',['budgetV23']],['Voorraad',['stock']]];return '<details><summary>Integraties en gegevensstromen</summary><p>Lokale synchronisatie-indicaties; externe diensten zijn niet live gecontroleerd. Een gesynchroniseerde agenda bewijst niet dat de Apple-opdracht is uitgevoerd. Controleer bij ontbrekende imports eerst de uitvoer van de opdracht en daarna de wachtrij.</p><ul>'+modules.map(([name,keys])=>{const matches=rows.filter(x=>keys.includes(x.section));return '<li>'+name+': '+(matches.length?matches.map(x=>x.status).join(' / '):'Niet bevestigd')+'</li>';}).join('')+'</ul></details>';}
 function recoveryHtml(){return '<details><summary>Veilig herstelcentrum</summary><p>Begin met een diagnose en gebruik alleen acties die geen huishoudgegevens wissen.</p><ol><li>Controleer de internetverbinding en aanmeldstatus.</li><li>Download een diagnoserapport voordat je instellingen wijzigt.</li><li>Probeer synchronisatie opnieuw via de knop hieronder. Bij serverproblemen geldt de bestaande wachttijd.</li><li>Controleer de synchronisatie per onderdeel en vergelijk zo nodig beide apparaten.</li><li>Maak een back-up voordat je gegevens herstelt of de app opnieuw installeert.</li></ol><p>Wis geen browseropslag of accountgegevens om een synchronisatieprobleem op te lossen.</p></details>';}
 function updateHtml(){const app=assetVersion('app.js'),sync=assetVersion('account-sync.js'),diag=assetVersion('diagnostics-runtime.js');return '<details><summary>App en updates</summary><p>Geladen appversie: '+(app??'Onbekend')+'</p><p>Synchronisatiemodule: '+(sync??'Onbekend')+'</p><p>Diagnosemodule: '+(diag??'Onbekend')+'</p><p>Serviceworker: '+(navigator.serviceWorker?.controller?'Actief':'Niet bevestigd')+'</p><p>Nieuwste serverversie is niet gecontroleerd. Herlaad de app pas nadat je wijzigingen zijn opgeslagen.</p><button type="button" class="secondary" data-diag-update>Controleren op appupdate</button><p role="status" data-diag-update-status></p></details>';}
 function deviceStatus(){return {display:window.matchMedia?.('(display-mode: standalone)').matches||navigator.standalone===true?'standalone':'browser',network:navigator.onLine===false?'offline':'available',serviceWorker:!!navigator.serviceWorker?.controller,secureContext:window.isSecureContext===true};}
 function deviceHtml(){const d=deviceStatus();return '<details><summary>Dit apparaat</summary><p>Weergave: '+(d.display==='standalone'?'Geïnstalleerde app':'Browser')+'</p><p>Beveiligde context: '+(d.secureContext?'Ja':'Nee')+'</p><p>Offline ondersteuning: '+(d.serviceWorker?'Serviceworker actief':'Niet bevestigd')+'</p><p>Dit is alleen de status van dit apparaat. Andere actieve sessies worden niet bijgehouden.</p></details>';}
 function accountHtml(){const a=accountStatus();return '<details><summary>Account en huishouden</summary><p>Aanmeldsessie: '+(a.session==='present'?'Aanwezig':'Niet bevestigd')+'</p><p>Huishouden: '+(a.household==='confirmed'?'Eerder opgehaald':'Niet bevestigd')+'</p><p>Huishoudrol: '+(a.role==='owner'?'Eigenaar':a.role==='member'?'Lid':'Onbekend')+'</p><p>Accountsynchronisatie: '+(a.syncEnabled===true?'Ingeschakeld':a.syncEnabled===false?'Uitgeschakeld':'Onbekend')+'</p><p>Synchronisatie bezig: '+(a.busy===true?'Ja':a.busy===false?'Nee':'Onbekend')+'</p><button type="button" class="secondary" data-acct-membership>Huishoudlidmaatschap controleren</button><p>Gebruikt de bestaande huishoudcontrole; het resultaat verschijnt bij de accountinstellingen. Er worden geen leden of rechten gewijzigd.</p></details>';}
 function report(){return {...store.report(),lastConfirmedSync:lastSuccess,account:accountStatus(),device:deviceStatus(),queue:queueStatus(),sections:sections(),integrity:integrity.map(x=>({...x})),generatedAt:new Date().toISOString(),network:navigator.onLine===false?'offline':'available',assets:{diagnostics:assetVersion('diagnostics-runtime.js'),app:assetVersion('app.js'),accountSync:assetVersion('account-sync.js')}};}
 function history(r){return r.events.length?'<details><summary>Foutgeschiedenis bekijken</summary><ul>'+r.events.slice().reverse().map(e=>'<li><strong>'+labels[e.code]+'</strong> · '+e.code+' · '+new Date(e.time).toLocaleString('nl-NL')+'<p>'+advice[e.code]+'</p></li>').join('')+'</ul></details>':'<p>Geen geregistreerde fouten.</p>';}
 function download(){const url=URL.createObjectURL(new Blob([JSON.stringify(report(),null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='samen-thuis-diagnose.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}

 window.SamenThuisDiagnosticRuntime={
   integrityHtml(collections){const names={planning:'Agenda',trips:'Reizen',stock:'Voorraad',chores:'Huishouden',groceries:'Boodschappen',tripFolders:'Reismappen',tripSections:'Reisonderdelen',cars:'Voertuigen',fuelEntries:'Tankbeurten',expenses:'Uitgaven',incomes:'Inkomsten',finPots:'Rabobank-potjes',recurringBills:'Vaste lasten'};integrity=Object.keys(names).map(key=>({module:key,...D.inspectRows(collections[key])}));const links=D.inspectLinks(collections.tripSections,collections.tripFolders,'tripFolderId');integrity.push({module:'tripSectionFolder',...links},{module:'fuelCar',...D.inspectLinks(collections.fuelEntries,collections.cars,'carId')});integrity.push({module:'fuelBookings',...D.inspectFuelBookings(collections.fuelEntries,collections.expenses)});integrity.push({module:'expensePots',...D.inspectExpensePots(collections.expenses,collections.potSnapshots)});integrity.push({module:'billPots',...D.inspectExpensePots(collections.recurringBills,collections.potSnapshots)},{module:'billPayments',...D.inspectBillPayments(collections.expenses)});return '<section class="card settings-card"><h2>Gegevensintegriteit</h2><p>Lokale controle op ontbrekende en dubbele identificatienummers. Geen gegevens gewijzigd.</p><ul>'+integrity.map(x=>'<li>'+(names[x.module]||(x.module==='billPayments'?'Betalingen vaste lasten':x.module==='billPots'?'Vaste last → potje':x.module==='expensePots'?'Uitgave → potje':x.module==='fuelBookings'?'Tankbeurt → boeking':x.module==='fuelCar'?'Tankbeurt → voertuig':'Reisonderdeel → reismap'))+': '+(x.status==='unknown'?'Niet gecontroleerd':x.module==='billPayments'?x.duplicates+' dubbele betalingen, '+x.incomplete+' onvolledige koppelingen':(x.module==='expensePots'||x.module==='billPots')?x.missing+' zonder potje, '+x.unconfirmed+' zonder bevestigd potje':x.module==='fuelBookings'?x.missing+' ontbrekende, '+x.broken+' verweesde, '+x.duplicates+' dubbele boekingen':(x.module==='tripSectionFolder'||x.module==='fuelCar')?x.missing+' ontbrekende koppelingen, '+x.broken+' ongeldige koppelingen':x.count+' registraties, '+x.duplicates+' dubbele ID’s, '+x.missingIds+' ontbrekende ID’s')+'</li>').join('')+'</ul></section>';},
   warningHtml(collections){
     const messages=[];
     if(navigator.onLine===false)messages.push('Je apparaat is offline. Synchronisatie kan wachten tot de verbinding terug is.');
     const pending=sections().filter(x=>['Conflict','Mislukt','Niet bevestigd'].includes(x.status)).length;
     if(pending)messages.push(pending+' onderdelen waren bij de laatste controle niet volledig bevestigd.');
     const events=store.report().events;
     const latest=events.at(-1);
     if(latest&&['SERVER_POOL','SERVER_TIMEOUT','AUTH_ACCESS','KEY_INVALID','MIGRATION_REQUIRED','STORAGE_ERROR'].includes(latest.code)&&Date.now()-latest.time<3600000&&(!lastSuccess||latest.time>Date.parse(lastSuccess)))messages.push(labels[latest.code]+' · '+advice[latest.code]);
     if(collections){const checks=[D.inspectFuelBookings(collections.fuelEntries,collections.expenses),D.inspectExpensePots(collections.recurringBills,collections.potSnapshots),D.inspectBillPayments(collections.expenses)];if(checks.some(x=>x.status==='attention'))messages.push('Financiële koppelingen vragen aandacht. Bekijk de integriteitscontrole in Instellingen.');}
     if(!messages.length)return '';
     return '<section class="card"><div class="card-head"><h2>Systeemmeldingen</h2><button type="button" class="text-btn" data-view="settings">Diagnostiek bekijken</button></div><ul>'+messages.map(m=>'<li>'+m+'</li>').join('')+'</ul></section>';
   },
   setAccount,
   markSyncSuccess(){lastSuccess=new Date().toISOString();},
   recordSync(kind,source,error){store.record(error?.code==='PGRST003'?'SERVER_POOL':D.syncCode(kind,navigator.onLine===false),{source,errorType:error?.name,status:error?.status,serverCode:error?.code});},
   record(code){store.record(code);},
   report(){return report();},
   clear(){store.clear();},
   html(){const r=store.report();return `<section class="card settings-card" id="st-diagnostics"><p class="eyebrow">Systeem & beheer</p><h2>Diagnostiek</h2><p>Netwerk: ${navigator.onLine===false?'Offline':'Verbinding beschikbaar; serverstatus niet gecontroleerd'}</p><p>${r.events.length} meldingen ${scope?'voor dit account op dit apparaat':'in deze browsersessie'}.</p><p>${r.storageAvailable?'Lokale opslag beschikbaar':'Opslag niet beschikbaar; meldingen alleen in geheugen'}</p><p>Laatste bevestigde synchronisatie in deze sessie: ${lastSuccess?new Date(lastSuccess).toLocaleString('nl-NL'):'Nog niet vastgesteld'}</p>${accountHtml()}${deviceHtml()}${updateHtml()}${integrationHtml()}${recoveryHtml()}${queueHtml()}${history(r)}${sectionHtml()}<div class="button-row"><button type="button" class="secondary" data-diag-retry>Synchronisatie opnieuw proberen</button><button type="button" class="secondary" data-diag-session>Aanmeldsessie controleren</button><button type="button" class="secondary" data-diag-download>Rapport downloaden</button><button type="button" class="secondary" data-diag-copy>Rapport kopiëren</button><button type="button" class="secondary" data-diag-clear>Geschiedenis wissen</button></div><p role="status" data-diag-status></p><details><summary>Vergelijk met een ander apparaat</summary><p>Importeer een diagnoserapport van je huisgenoot. Alleen lokale aantallen worden vergeleken; gelijke aantallen bewijzen geen gelijke inhoud.</p><label>Diagnoserapport <input type="file" accept=".json,application/json" data-diag-compare></label><p role="status" data-diag-comparison></p></details></section>`;}
 };
 document.addEventListener('click',async e=>{
 const button=e.target.closest?.('[data-diag-copy],[data-diag-clear],[data-diag-download],[data-diag-retry],[data-diag-session],[data-diag-update]');
 if(!button)return;
 const status=document.querySelector('[data-diag-status]');
 if(button.hasAttribute('data-diag-update')){
 const output=button.parentElement.querySelector('[data-diag-update-status]');
 button.disabled=true;
 try{
 if(navigator.onLine===false)throw Error('offline');
 const reg=await navigator.serviceWorker?.getRegistration();
 if(!reg){if(output?.isConnected)output.textContent='Geen serviceworkerregistratie beschikbaar.';return;}
 await reg.update();
 if(output?.isConnected){
 const q=queueStatus();
 const safe=q.status==='local'&&q.pending===0&&q.conflicts===0&&q.financialConflicts===0&&!q.busy;
 output.textContent=reg.waiting?(safe?'Update wacht op activering. Geen onbevestigde onderdelen of conflicten vastgesteld. Maak zo nodig een back-up en sluit de app pas daarna.':'Update wacht op activering. Sluit de app nog niet: synchronisatiestatus onbekend of er zijn onbevestigde wijzigingen/conflicten. Maak een back-up en controleer de wachtrij.'):reg.installing?'Update wordt voorbereid.':'Updatecontrole uitgevoerd; geen wachtende update vastgesteld.';
 }
 }catch{if(output?.isConnected)output.textContent='Updatecontrole niet gelukt. Controleer de verbinding.';}
 finally{button.disabled=false;}
 return;
 }
 if(button.hasAttribute('data-diag-session')){
 const account=scope;button.disabled=true;
 try{const result=await window.SamenThuisAccountSync?.diagnosticSessionCheck();if(account===scope&&status?.isConnected)status.textContent=result==='available'?'Aanmeldsessie beschikbaar. Servertoegang nog niet bevestigd.':'Aanmeldsessie niet bevestigd. Controleer verbinding en account.';}
 catch{if(account===scope&&status?.isConnected)status.textContent='Aanmeldcontrole mislukt.';}
 finally{button.disabled=false;}
 return;
 }
 if(button.hasAttribute('data-diag-retry')){
 const sync=window.SamenThuisAccountSync,account=scope;
 if(!scope||!sync?.active()||navigator.onLine===false){if(status)status.textContent='Synchronisatie niet beschikbaar. Controleer je account en verbinding.';return;}
 button.disabled=true;
 try{const result=await sync.sync({manual:true});if(account===scope&&status?.isConnected)status.textContent=result?.status==='ok'?'Synchronisatieronde afgerond. Controleer de bevestigde onderdelen.':result?.status==='server'?'Server tijdelijk niet beschikbaar. Wacht voordat je opnieuw probeert.':'Synchronisatie niet volledig bevestigd. Bekijk de foutgeschiedenis.';}
 catch{if(account===scope&&status?.isConnected)status.textContent='Synchronisatie mislukt. Bekijk de foutgeschiedenis.';}
 finally{button.disabled=false;}
 return;
 }
 if(button.hasAttribute('data-diag-clear')){
 if(!confirm('Alleen de diagnosegeschiedenis wissen?'))return;
 store.clear();
 const card=document.querySelector('#st-diagnostics');
 if(card)card.outerHTML=window.SamenThuisDiagnosticRuntime.html();
 }else if(button.hasAttribute('data-diag-download')){
 try{download();if(status)status.textContent='Download gestart.';}catch{if(status)status.textContent='Download mislukt.';}
 }else{
 try{await navigator.clipboard.writeText(JSON.stringify(report(),null,2));if(status)status.textContent='Rapport gekopieerd.';}
 catch{if(status)status.textContent='Kopiëren mislukt.';}
 }
 });
 document.addEventListener('change',async e=>{
 const input=e.target.closest?.('[data-diag-compare]');if(!input)return;
 const output=input.closest('details')?.querySelector('[data-diag-comparison]');
 const file=input.files?.[0],account=scope;
 if(!file||!output)return;
 try{
 if(!account||file.size>262144)throw Error('invalid');
 const other=JSON.parse(await file.text());
 if(account!==scope||!output.isConnected)return;
 const local=report();const result=D.compareReports(local,other);
 const names={planning:'Agenda',trips:'Reizen',stock:'Voorraad',chores:'Huishouden',groceries:'Boodschappen',tripFolders:'Reismappen',tripSections:'Reisonderdelen',cars:'Voertuigen',fuelEntries:'Tankbeurten',expenses:'Uitgaven',incomes:'Inkomsten',finPots:'Potjes',recurringBills:'Vaste lasten'};
 output.textContent=result.status!=='compared'?'Rapport niet geschikt voor vergelijking.':result.differences.length?result.differences.map(x=>names[x.module]+': dit apparaat '+x.local+', ander apparaat '+x.other).join(' · '):'Geen verschillen gevonden in de vergelijkbare aantallen. Dit bewijst geen volledige synchronisatie.';
 if(result.status==='compared'){
 const version=v=>Number.isSafeInteger(v)&&v>0&&v<100000000?String(v):'onbekend';
 const time=v=>typeof v==='string'&&v.length<=30&&Number.isFinite(Date.parse(v))?new Date(v).toLocaleString('nl-NL'):'niet bevestigd';
 output.textContent+=' | Appversie: '+version(local.assets?.app)+' / '+version(other.assets?.app)+' | Laatste bevestigde synchronisatie: '+time(local.lastConfirmedSync)+' / '+time(other.lastConfirmedSync);
 const suggestions=[];
 if(version(local.assets?.app)!=='onbekend'&&version(other.assets?.app)!=='onbekend'&&local.assets.app!==other.assets.app)suggestions.push('Controleer op beide apparaten of de nieuwste appversie is geladen.');
 if(result.differences.length)suggestions.push('Controleer op beide apparaten de synchronisatie per onderdeel en probeer daarna opnieuw te vergelijken. Verwijder geen gegevens.');
 if(!local.lastConfirmedSync||!other.lastConfirmedSync)suggestions.push('Voer eerst op beide apparaten een bevestigde synchronisatie uit.');
 if(suggestions.length)output.textContent+=' | Advies: '+suggestions.join(' ');

 }
 }catch{if(account===scope&&output.isConnected)output.textContent='Rapport niet leesbaar of te groot (maximaal 256 KB).';}
 finally{input.value='';}
 });
 window.addEventListener('error',e=>{let script;try{const u=new URL(e.filename,location.href);if(u.origin===location.origin)script=u.pathname.split('/').pop();}catch{}store.record('APP_ERROR',{source:'global',errorType:e.error?.name,script,line:e.lineno});});
 window.addEventListener('unhandledrejection',e=>store.record('APP_ERROR',{source:'global',errorType:e.reason?.name,status:e.reason?.status,serverCode:e.reason?.code}));
})();
