const test=require('node:test');
const assert=require('node:assert/strict');
const {buildEvent,productHistory}=require('./stock-event-core');
test('history filters products and deduplicates replayed events',()=>{
 const receipt=buildEvent('receipt','r1',[{stockId:'a',unit:'kg',delta:1}]);
 const meal=buildEvent('meal','m1',[{stockId:'a',unit:'kg',delta:-0.1},{stockId:'a',unit:'kg',delta:-0.2},{stockId:'b',unit:'l',delta:-1}]);
 const state={version:1,baselineId:'b1',baseline:[{id:'a',unit:'kg',amount:2},{id:'b',unit:'l',amount:2}],events:[receipt,receipt,meal]};
 const before=JSON.stringify(state);
 assert.deepEqual(productHistory(state,'a').map(x=>[x.kind,x.delta]),[['meal',-0.3],['receipt',1]]);
 assert.equal(productHistory(state,'b').length,1);
 assert.throws(()=>productHistory(state,'missing'),/Unknown stock item/);
 assert.equal(JSON.stringify(state),before);
});

test('dated history is newest first, unknown dates last',()=>{
 const make=(id,date)=>buildEvent('receipt',id,[{stockId:'a',unit:'kg',delta:1}],date);
 const state={version:1,baselineId:'b1',baseline:[{id:'a',unit:'kg',amount:2}],events:[make('old','2026-12-01T10:00:00.000Z'),make('unknown'),make('new','2026-12-15T10:00:00.000Z')]};
 assert.deepEqual(productHistory(state,'a').map(x=>x.sourceId),['new','old','unknown']);
 assert.throws(()=>make('bad','yesterday'),/Invalid event timestamp/);
});
