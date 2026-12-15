const test=require('node:test');
const assert=require('node:assert/strict');
const {project}=require('./stock-event-core');
const baseline=[{id:'milk',unit:'pack',amount:5}];
const event=(id,delta)=>({id,changes:[{stockId:'milk',unit:'pack',delta}]});
test('distinct concurrent events both survive',()=>assert.equal(project(baseline,[event('a',2),event('b',2)])[0].amount,9));
test('replay is idempotent',()=>assert.equal(project(baseline,[event('a',2),event('a',2)])[0].amount,7));
test('different payload for same ID conflicts',()=>assert.throws(()=>project(baseline,[event('a',2),event('a',3)]),/Event conflict/));
test('negative combined balance is rejected without changing baseline',()=>{
 assert.throws(()=>project(baseline,[event('a',-3),event('b',-3)]),/Invalid combined balance/);
 assert.equal(baseline[0].amount,5);
});
test('unit mismatch rejected',()=>assert.throws(()=>project(baseline,[{id:'a',changes:[{stockId:'milk',unit:'litre',delta:2}]}]),/Invalid change/));

test('decimal quantities cancel exactly',()=>assert.equal(project([{id:'milk',unit:'pack',amount:0.3}],[event('a',-0.1),event('b',-0.2)])[0].amount,0));
test('unsupported precision is rejected',()=>assert.throws(()=>project(baseline,[event('a',0.0000001)]),/Unsupported quantity precision/));

const {buildEvent}=require('./stock-event-core');
test('receipt retries share identity while manual operations remain distinct',()=>{
 const changes=[{stockId:'milk',unit:'pack',delta:2}];
 const a=buildEvent('receipt','g1',changes),b=buildEvent('receipt','g1',changes);
 assert.equal(project(baseline,[a,b])[0].amount,7);
 assert.equal(project(baseline,[a,buildEvent('manual','m1',changes)])[0].amount,9);
});
test('source directions are enforced',()=>{
 assert.throws(()=>buildEvent('meal','m1',[{stockId:'milk',unit:'pack',delta:1}]),/Invalid direction/);
 assert.throws(()=>buildEvent('receipt','g1',[{stockId:'milk',unit:'pack',delta:-1}]),/Invalid direction/);
});

const {restoreState,appendEvent}=require('./stock-event-core');
test('stock state survives JSON round trip without changing original',()=>{
 const state={version:1,baselineId:'baseline-1',baseline,events:[]};
 const next=appendEvent(state,event('a',2));
 const restored=restoreState(JSON.parse(JSON.stringify(next)));
 assert.equal(project(restored.baseline,restored.events)[0].amount,7);
 assert.equal(state.events.length,0);
});
test('invalid appended event leaves previous state intact',()=>{
 const state={version:1,baselineId:'baseline-1',baseline,events:[]};
 assert.throws(()=>appendEvent(state,event('a',-6)),/Invalid combined balance/);
 assert.equal(state.events.length,0);
});
test('unknown state version rejected',()=>assert.throws(()=>restoreState({version:2,baselineId:'b',baseline,events:[]}),/Invalid stock state/));

const {mergeStates}=require('./stock-event-core');
const snapshot=(events=[],baselineId='b')=>({version:1,baselineId,baseline,events});
test('offline changes merge symmetrically and replay once',()=>{
 const a=snapshot([event('a',2)]),b=snapshot([event('b',2)]);
 const merged=mergeStates(a,b);
 assert.deepEqual(merged,mergeStates(b,a));
 assert.deepEqual(merged,mergeStates(merged,a));
 assert.equal(project(merged.baseline,merged.events)[0].amount,9);
});
test('different baseline or event payload rejects merge',()=>{
 assert.throws(()=>mergeStates(snapshot(),snapshot([],'other')),/Baseline conflict/);
 assert.throws(()=>mergeStates(snapshot([event('a',2)]),snapshot([event('a',3)])),/Event conflict/);
});
test('independent consumption cannot silently create negative stock',()=>{
 assert.throws(()=>mergeStates(snapshot([event('a',-3)]),snapshot([event('b',-3)])),/Invalid combined balance/);
});

test('browser global works without CommonJS or storage',()=>{
 const context={};
 require('node:vm').runInNewContext(require('node:fs').readFileSync(require('node:path').join(__dirname,'stock-event-core.js'),'utf8'),context);
 const api=context.SamenThuisStockEvents;
 assert.equal(typeof api.mergeStates,'function');
 assert.equal(api.project(baseline,[event('a',2)])[0].amount,7);
 assert.equal(Object.keys(context).length,1);
});
