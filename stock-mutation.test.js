const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require('node:path').join(__dirname,'app.js'),'utf8');
const start=source.indexOf('function applyStockChanges(changes,');
const end=source.indexOf('function uniqueStockMatch',start);
assert.ok(start>=0 && end>start);
function setup(stock){
 const data={stock};
 const apply=vm.runInNewContext(source.slice(start,end)+'\napplyStockChanges',{data,id:require('node:crypto').randomUUID});
 return {apply,stock};
}
test('stock batch applies multiple changes to the same item',()=>{
 const {apply,stock}=setup([{id:'a',amount:5}]);
 assert.equal(apply([{stockId:'a',delta:2},{stockId:'a',delta:-3}]),true);
 assert.equal(stock[0].amount,4);
});
test('invalid later mutation leaves entire stock unchanged',()=>{
 for(const bad of [{stockId:'b',delta:-3},{stockId:'missing',delta:1},{stockId:'b',delta:Infinity}]){
  const {apply,stock}=setup([{id:'a',amount:5},{id:'b',amount:2}]);
  assert.equal(apply([{stockId:'a',delta:2},bad]),false);
  assert.deepEqual(stock,[{id:'a',amount:5},{id:'b',amount:2}]);
 }
});
test('ambiguous stock identity is rejected',()=>{
 const {apply,stock}=setup([{id:'a',amount:5},{id:'a',amount:2}]);
 assert.equal(apply([{stockId:'a',delta:1}]),false);
 assert.deepEqual(stock,[{id:'a',amount:5},{id:'a',amount:2}]);
});

const sync=require('./household-sync-core.js');
const initial=()=>[{id:'milk',amount:5,unit:'l'}];
function changed(delta,source,rows=initial()){
 const {apply,stock}=setup(structuredClone(rows));
 assert.ok(apply([{stockId:'milk',delta}],source));
 return stock;
}
const merge=(l,r,b=initial())=>sync.mergeData({stock:b},{stock:l},{stock:r});
test('independent equal decrements survive concurrent sync, retries and later changes',()=>{
 const l=changed(-1), r=changed(-1);
 const first=merge(l,r);
 assert.ok(first.ok);
 const result=first.value.stock;
 assert.equal(result[0].amount,3);
 assert.deepEqual(merge(r,l).value.stock,result);
 assert.equal(merge(l,result).value.stock[0].amount,3);
 assert.equal(merge(changed(-1,undefined,result),changed(2,undefined,result),result).value.stock[0].amount,4);
});
test('same receipt or meal is counted once, conflicting payloads and negative stock block sync',()=>{
 for(const source of ['meal:1','receipt:1']){
   const l=changed(1,source);
   assert.equal(merge(l,changed(1,source)).value.stock[0].amount,6);
   assert.equal(merge(l,changed(2,source)).ok,false);
   assert.equal(setup(l).apply([{stockId:'milk',delta:1}],source),false);
 }
 assert.equal(merge(changed(-3),changed(-3)).ok,false);
});
test('untracked concurrent snapshots need a decision, not a guessed delta',()=>{
 const stock=initial();stock[0].amount=4;
 assert.equal(merge(stock,stock).ok,false);
 assert.equal(merge(changed(-1),stock).ok,false);
 const [plan]=sync.planSections({local:{stock},remote:{stock:{version:2,value:stock}},base:{stock:{hash:sync.hashValue(initial()),version:1}}});
 assert.equal(plan.action,'conflict');
});
