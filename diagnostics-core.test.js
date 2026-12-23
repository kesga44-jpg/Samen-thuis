const test=require('node:test');
const assert=require('node:assert/strict');
const D=require('./diagnostics-core.js');
function storage(){const m=new Map();return {getItem:k=>m.get(k),setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};}
test('diagnostics persists only allowlisted codes and bounded history',()=>{
 const s=storage(),d=D.create(s,()=>123);
 d.record('secret-token-example');
 for(let i=0;i<101;i++)d.record('SERVER_POOL');
 assert.equal(d.report().events.length,100);
 assert.deepEqual(D.create(s).report(),d.report());
 d.record('private@example.com');
 assert.equal(d.report().events.at(-1).code,'UNKNOWN');
 assert.ok(!JSON.stringify(d.report()).includes('private@example.com'));
});
test('storage failure keeps in-memory diagnostics available',()=>{
 const s={getItem(){throw Error('denied')},setItem(){throw Error('full')},removeItem(){throw Error('denied')}};
 const d=D.create(s,()=>123);d.record('STORAGE_FULL');
 assert.equal(d.report().storageAvailable,false);
 assert.equal(d.report().events.length,1);
 d.clear();assert.equal(d.report().events.length,0);
});
test('corrupt and untrusted persisted fields are discarded',()=>{
 const s=storage();s.setItem('st-diagnostics-v1',JSON.stringify([{code:'SERVER_POOL',time:123,secret:'token'},{code:'invalid',time:123}]));
 const d=D.create(s);assert.deepEqual(d.report().events,[{code:'SERVER_POOL',module:'server',time:123}]);
 d.clear();assert.equal(D.create(s).report().events.length,0);
});

test('sync categories distinguish confirmed offline and access errors',()=>{
 assert.equal(D.syncCode('network'),'NETWORK_ERROR');
 assert.equal(D.syncCode('network',true),'OFFLINE');
 assert.equal(D.syncCode('auth'),'AUTH_ACCESS');
 assert.equal(D.syncCode('key'),'KEY_INVALID');
 assert.equal(D.syncCode('migration'),'MIGRATION_REQUIRED');
 assert.equal(D.syncCode('server'),'SERVER_TIMEOUT');
 assert.equal(D.syncCode('private payload'),'UNKNOWN');
});

test('integrity inspection counts duplicate and missing identifiers without exposing them',()=>{
 const rows=[{id:'private-id'},{id:'private-id'},{}];
 assert.deepEqual(D.inspectRows(rows),{status:'attention',count:3,duplicates:1,missingIds:1});
 assert.equal(D.inspectRows(null).status,'unknown');
 assert.equal(D.inspectRows([]).status,'checked');
 assert.equal(rows.length,3);
});

test('reference checks distinguish missing and orphaned links',()=>{
 assert.deepEqual(D.inspectLinks([{carId:'a'},{carId:'b'},{}],[{id:'a'}],'carId'),{status:'attention',missing:1,broken:1});
 assert.equal(D.inspectLinks([],undefined,'carId').status,'unknown');
});

test('fuel booking checks count missing orphaned and duplicate bookings',()=>{
 const fuels=[{id:'a',total:10},{id:'b',total:20},{id:'c',total:0}];
 const expenses=[{externalId:'fuel:a'},{externalId:'fuel:a'},{externalId:'fuel:z'}];
 assert.deepEqual(D.inspectFuelBookings(fuels,expenses),{status:'attention',missing:1,broken:1,duplicates:1});
 assert.equal(D.inspectFuelBookings(fuels,null).status,'unknown');
});
test('historical pot snapshots remain valid',()=>{
 assert.deepEqual(D.inspectExpensePots([{potId:'old'},{potId:'unknown'},{}],{old:{active:false}}),{status:'attention',missing:1,unconfirmed:1});
 assert.equal(D.inspectExpensePots([],null).status,'unknown');
});
test('bill payments distinguish duplicate occurrences from separate months',()=>{
 const a={fixedBillId:'a',billOccurrenceDate:'2026-01-01'};
 assert.deepEqual(D.inspectBillPayments([a,a,{...a,billOccurrenceDate:'2026-02-01'},{fixedBillId:'a'},{}]),{status:'attention',duplicates:1,incomplete:1});
});

test('report comparison uses only known module counts',()=>{
 const a={schema:1,integrity:[{module:'planning',count:3},{module:'private',count:1}]};
 const b={schema:1,integrity:[{module:'planning',count:2},{module:'private',count:5}]};
 assert.deepEqual(D.compareReports(a,b),{status:'compared',differences:[{module:'planning',local:3,other:2}]});
 assert.equal(D.compareReports(a,{}).status,'unknown');
});

test('empty or invalid module counts cannot establish equality',()=>{assert.equal(D.compareReports({schema:1,integrity:[]},{schema:1,integrity:[]}).status,'unknown');});

test('safe error metadata survives reload without private details',()=>{
 const s=storage(),d=D.create(s,()=>123);
 d.record('SERVER_POOL',{source:'profile',errorType:'Error',status:504,serverCode:'PGRST003',script:'app.js',line:123,message:'secret-token',stack:'private@example.com'});
 assert.deepEqual(D.create(s).report().events,[{code:'SERVER_POOL',module:'server',time:123,source:'profile',errorType:'Error',status:504,serverCode:'PGRST003',script:'app.js',line:123}]);
 d.record('APP_ERROR',{source:'private@example.com',errorType:'secret-token',status:999,serverCode:'secret-token',script:'private.js',line:123});
 assert.deepEqual(d.report().events.at(-1),{code:'APP_ERROR',module:'app',time:123});
});
