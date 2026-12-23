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
   clear(){store.clear();}
 };
 window.addEventListener('error',()=>store.record('APP_ERROR'));
 window.addEventListener('unhandledrejection',()=>store.record('APP_ERROR'));
})();
