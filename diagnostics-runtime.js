(function(){
 'use strict';
 const D=window.SamenThuisDiagnostics;
 if(!D)return;
 let storage;
 try{storage=window.sessionStorage;}catch{}
 const store=D.create(storage);
 window.SamenThuisDiagnosticRuntime={
   recordSync(kind){store.record(D.syncCode(kind,navigator.onLine===false));},
   record(code){store.record(code);},
   report(){return store.report();},
   clear(){store.clear();},
   html(){const r=store.report();return `<section class="card settings-card" id="st-diagnostics"><p class="eyebrow">Systeem & beheer</p><h2>Diagnostiek</h2><p>Netwerk: ${navigator.onLine===false?'Offline':'Verbinding beschikbaar; serverstatus niet gecontroleerd'}</p><p>${r.events.length} meldingen in deze browsersessie.</p><p>${r.storageAvailable?'Sessieopslag beschikbaar':'Opslag niet beschikbaar; meldingen alleen in geheugen'}</p><div class="button-row"><button type="button" class="secondary" data-diag-copy>Rapport kopiëren</button><button type="button" class="secondary" data-diag-clear>Geschiedenis wissen</button></div><p role="status" data-diag-status></p></section>`;}
 };
 document.addEventListener('click',async e=>{
 const button=e.target.closest?.('[data-diag-copy],[data-diag-clear]');
 if(!button)return;
 const status=document.querySelector('[data-diag-status]');
 if(button.hasAttribute('data-diag-clear')){
 if(!confirm('Alleen de diagnosegeschiedenis wissen?'))return;
 store.clear();
 const card=document.querySelector('#st-diagnostics');
 if(card)card.outerHTML=window.SamenThuisDiagnosticRuntime.html();
 }else{
 try{await navigator.clipboard.writeText(JSON.stringify(store.report(),null,2));if(status)status.textContent='Rapport gekopieerd.';}
 catch{if(status)status.textContent='Kopiëren mislukt.';}
 }
 });
 window.addEventListener('error',()=>store.record('APP_ERROR'));
 window.addEventListener('unhandledrejection',()=>store.record('APP_ERROR'));
})();
