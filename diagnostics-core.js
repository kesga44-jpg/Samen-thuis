(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports) module.exports=api;
  else root.SamenThuisDiagnostics=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const codes=Object.freeze({SERVER_POOL:'server',SERVER_TIMEOUT:'server',OFFLINE:'network',NETWORK_ERROR:'network',AUTH_ACCESS:'account',MIGRATION_REQUIRED:'server',AUTH_EXPIRED:'account',FORBIDDEN:'account',SYNC_PARTIAL:'sync',SYNC_CONFLICT:'sync',KEY_INVALID:'encryption',STORAGE_FULL:'storage',STORAGE_ERROR:'storage',APP_ERROR:'app',IMPORT_ERROR:'import',UPDATE_ERROR:'update',UNKNOWN:'unknown'});
  const allowed=new Set(Object.keys(codes));
  const key='st-diagnostics-v1';
  const limit=100;
  function create(storage,now=()=>Date.now()){
    let events=[];
    let durable=true;
    function clean(e){
      if(!e||!allowed.has(e.code)||!Number.isFinite(e.time)||e.time<0||e.time>8640000000000000) return null;
      const event={code:e.code,module:codes[e.code],time:e.time};
      if(['membership','profile','chalkboard','sync','global'].includes(e.source))event.source=e.source;
      if(['TypeError','ReferenceError','SyntaxError','RangeError','Error','AbortError','TimeoutError','OperationError'].includes(e.errorType))event.errorType=e.errorType;
      if(Number.isInteger(e.status)&&e.status>=400&&e.status<=599)event.status=e.status;
      if(['PGRST003','PGRST301','PGRST202','42501','40001'].includes(e.serverCode))event.serverCode=e.serverCode;
      if(['app.js','account-sync.js','household-sync-core.js','diagnostics-runtime.js'].includes(e.script)){event.script=e.script;if(Number.isSafeInteger(e.line)&&e.line>0&&e.line<1000000)event.line=e.line;}
      return event;
    }
    try{
      const raw=JSON.parse(storage.getItem(key)||'[]');
      if(Array.isArray(raw)) events=raw.map(clean).filter(Boolean).slice(-limit);
    }catch{durable=false;}
    function record(code,details={}){
      const safe=allowed.has(code)?code:'UNKNOWN';
      const event=clean({...details,code:safe,time:now()});
      if(!event)return;
      events.push(event);events=events.slice(-limit);
      try{storage.setItem(key,JSON.stringify(events));durable=true;}catch{durable=false;}
    }
    function report(){return {schema:1,storageAvailable:durable,events:events.map(e=>({...e}))};}
    function clear(){events=[];try{storage.removeItem(key);durable=true;}catch{durable=false;}}
    return {record,report,clear};
  }
  function syncCode(kind, offline=false){
    switch(kind){
      case 'server': return 'SERVER_TIMEOUT';
      case 'network': return offline===true?'OFFLINE':'NETWORK_ERROR';
      case 'auth': return 'AUTH_ACCESS';
      case 'migration': return 'MIGRATION_REQUIRED';
      case 'forbidden': return 'FORBIDDEN';
      case 'conflict': return 'SYNC_CONFLICT';
      case 'partial': return 'SYNC_PARTIAL';
      case 'storage': return 'STORAGE_ERROR';
      case 'key': return 'KEY_INVALID';
      default: return 'UNKNOWN';
    }
  }
  function inspectRows(rows){
    if(!Array.isArray(rows))return {status:'unknown'};
    const seen=new Set();let duplicates=0,missingIds=0;
    for(const row of rows){
      if(!row||typeof row.id!=='string'||!row.id.trim()){missingIds++;continue;}
      if(seen.has(row.id))duplicates++;else seen.add(row.id);
    }
    return {status:duplicates||missingIds?'attention':'checked',count:rows.length,duplicates,missingIds};
  }
  function inspectLinks(rows,targets,field){
    if(!Array.isArray(rows)||!Array.isArray(targets))return {status:'unknown'};
    const ids=new Set(targets.filter(x=>x&&typeof x.id==='string').map(x=>x.id));
    let missing=0,broken=0;
    for(const row of rows){const ref=row?.[field];if(typeof ref!=='string'||!ref.trim())missing++;else if(!ids.has(ref))broken++;}
    return {status:missing||broken?'attention':'checked',missing,broken};
  }
  function inspectFuelBookings(fuels,expenses){
    if(!Array.isArray(fuels)||!Array.isArray(expenses))return {status:'unknown'};
    const counts=new Map();
    for(const e of expenses){if(typeof e?.externalId==='string'&&e.externalId.startsWith('fuel:'))counts.set(e.externalId,(counts.get(e.externalId)||0)+1);}
    const ids=new Set(fuels.filter(f=>typeof f?.id==='string'&&f.id).map(f=>'fuel:'+f.id));
    let missing=0,broken=0,duplicates=0;
    for(const f of fuels){if(typeof f?.id==='string'&&f.id&&Number(f.total)>0&&!counts.has('fuel:'+f.id))missing++;}
    for(const [id,n] of counts){if(!ids.has(id))broken+=n;if(n>1)duplicates+=n-1;}
    return {status:missing||broken||duplicates?'attention':'checked',missing,broken,duplicates};
  }
  function inspectExpensePots(expenses,snapshots){
    if(!Array.isArray(expenses)||!snapshots||typeof snapshots!=='object'||Array.isArray(snapshots))return {status:'unknown'};
    let missing=0,unconfirmed=0;
    for(const e of expenses){if(typeof e?.potId!=='string'||!e.potId.trim())missing++;else if(!Object.prototype.hasOwnProperty.call(snapshots,e.potId))unconfirmed++;}
    return {status:missing||unconfirmed?'attention':'checked',missing,unconfirmed};
  }
  function inspectBillPayments(expenses){
    if(!Array.isArray(expenses))return {status:'unknown'};
    const seen=new Set();let duplicates=0,incomplete=0;
    for(const e of expenses){if(!e?.fixedBillId&&!e?.billOccurrenceDate)continue;
      if(typeof e.fixedBillId!=='string'||!e.fixedBillId||typeof e.billOccurrenceDate!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(e.billOccurrenceDate)){incomplete++;continue;}
      const key=JSON.stringify([e.fixedBillId,e.billOccurrenceDate]);if(seen.has(key))duplicates++;else seen.add(key);
    }
    return {status:duplicates||incomplete?'attention':'checked',duplicates,incomplete};
  }
  function compareReports(a,b){
    if(a?.schema!==1||b?.schema!==1||!Array.isArray(a.integrity)||!Array.isArray(b.integrity))return {status:'unknown',differences:[]};
    const modules=['planning','trips','stock','chores','groceries','tripFolders','tripSections','cars','fuelEntries','expenses','incomes','finPots','recurringBills'];
    const differences=[];let comparable=0;
    for(const module of modules){
      const x=a.integrity.find(r=>r?.module===module),y=b.integrity.find(r=>r?.module===module);
      if(!Number.isSafeInteger(x?.count)||x.count<0||!Number.isSafeInteger(y?.count)||y.count<0)continue;
      comparable++;
      if(x.count!==y.count)differences.push({module,local:x.count,other:y.count});
    }
    return {status:comparable?'compared':'unknown',differences};
  }
  return {create,codes,syncCode,inspectRows,inspectLinks,inspectFuelBookings,inspectExpensePots,inspectBillPayments,compareReports};
});
