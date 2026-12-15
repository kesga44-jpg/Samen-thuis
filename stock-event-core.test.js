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
