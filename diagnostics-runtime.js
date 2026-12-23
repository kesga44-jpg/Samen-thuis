(function(){
 'use strict';
 const D=window.SamenThuisDiagnostics;
 if(!D)return;
 let storage;
 try{storage=window.sessionStorage;}catch{}
 const store=D.create(storage);
 const labels={SERVER_POOL:'Databaseverbinding bezet',SERVER_TIMEOUT:'Server reageert niet tijdig',OFFLINE:'Apparaat offline',NETWORK_ERROR:'Verbindingsprobleem',AUTH_ACCESS:'Account of toegang controleren',AUTH_EXPIRED:'Aanmelding verlopen',FORBIDDEN:'Onvoldoende rechten',MIGRATION_REQUIRED:'Database-update vereist',SYNC_PARTIAL:'Synchronisatie onvolledig',SYNC_CONFLICT:'Synchronisatieconflict',KEY_INVALID:'Versleutelingscode controleren',STORAGE_FULL:'Opslag vol',STORAGE_ERROR:'Opslagprobleem',APP_ERROR:'Onverwachte appfout',IMPORT_ERROR:'Import mislukt',UPDATE_ERROR:'Update mislukt',UNKNOWN:'Onbekende fout'};
 function history(r){return r.events.length?'<details><summary>Foutgeschiedenis bekijken</summary><ul>'+r.events.slice().reverse().map(e=>'<li><strong>'+labels[e.code]+'</strong> · '+e.code+' · '+new Date(e.time).toLocaleString('nl-NL')+'</li>').join('')+'</ul></details>':'<p>Geen geregistreerde fouten in deze sessie.</p>';}
 function download(){const url=URL.createObjectURL(new Blob([JSON.stringify(store.report(),null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='samen-thuis-diagnose.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}

 window.SamenThuisDiagnosticRuntime={
   recordSync(kind){store.record(D.syncCode(kind,navigator.onLine===false));},
   record(code){store.record(code);},
   report(){return store.report();},
   clear(){store.clear();},
   html(){const r=store.report();return `<section class="card settings-card" id="st-diagnostics"><p class="eyebrow">Systeem & beheer</p><h2>Diagnostiek</h2><p>Netwerk: ${navigator.onLine===false?'Offline':'Verbinding beschikbaar; serverstatus niet gecontroleerd'}</p><p>${r.events.length} meldingen in deze browsersessie.</p><p>${r.storageAvailable?'Sessieopslag beschikbaar':'Opslag niet beschikbaar; meldingen alleen in geheugen'}</p>${history(r)}<div class="button-row"><button type="button" class="secondary" data-diag-download>Rapport downloaden</button><button type="button" class="secondary" data-diag-copy>Rapport kopiëren</button><button type="button" class="secondary" data-diag-clear>Geschiedenis wissen</button></div><p role="status" data-diag-status></p></section>`;}
 };
 document.addEventListener('click',async e=>{
 const button=e.target.closest?.('[data-diag-copy],[data-diag-clear],[data-diag-download]');
 if(!button)return;
 const status=document.querySelector('[data-diag-status]');
 if(button.hasAttribute('data-diag-clear')){
 if(!confirm('Alleen de diagnosegeschiedenis wissen?'))return;
 store.clear();
 const card=document.querySelector('#st-diagnostics');
 if(card)card.outerHTML=window.SamenThuisDiagnosticRuntime.html();
 }else if(button.hasAttribute('data-diag-download')){
 try{download();if(status)status.textContent='Download gestart.';}catch{if(status)status.textContent='Download mislukt.';}
 }else{
 try{await navigator.clipboard.writeText(JSON.stringify(store.report(),null,2));if(status)status.textContent='Rapport gekopieerd.';}
 catch{if(status)status.textContent='Kopiëren mislukt.';}
 }
 });
 window.addEventListener('error',()=>store.record('APP_ERROR'));
 window.addEventListener('unhandledrejection',()=>store.record('APP_ERROR'));
})();
