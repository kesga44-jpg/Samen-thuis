const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {project,buildEvent}=require('./stock-event-core');
const source=fs.readFileSync(require('node:path').join(__dirname,'app.js'),'utf8');
const start=source.indexOf('function applyStockChanges(changes)');
const end=source.indexOf('function uniqueStockMatch',start);
assert.ok(start>=0&&end>start);
test('existing and event stock calculations agree for valid sequential operations',()=>{
 const baseline=[{id:'milk',unit:'l',amount:5},{id:'rice',unit:'kg',amount:2}];
 const data={stock:JSON.parse(JSON.stringify(baseline))};
 const apply=vm.runInNewContext(source.slice(start,end)+'\napplyStockChanges',{data});
 const events=[
 buildEvent('receipt','g1',[{stockId:'milk',unit:'l',delta:2}]),
 buildEvent('meal','m1',[{stockId:'milk',unit:'l',delta:-0.25},{stockId:'rice',unit:'kg',delta:-0.125}]),
 buildEvent('manual','c1',[{stockId:'rice',unit:'kg',delta:0.5}])];
 for(let i=0;i<events.length;i++){
 assert.equal(apply(events[i].changes),true);
 assert.deepEqual(data.stock,project(baseline,events.slice(0,i+1)));
 }
});
test('both implementations reject a negative stock batch',()=>{
 const baseline=[{id:'milk',unit:'l',amount:1}];
 const data={stock:JSON.parse(JSON.stringify(baseline))};
 const apply=vm.runInNewContext(source.slice(start,end)+'\napplyStockChanges',{data});
 const e=buildEvent('meal','m1',[{stockId:'milk',unit:'l',delta:-2}]);
 assert.equal(apply(e.changes),false);
 assert.throws(()=>project(baseline,[e]),/Invalid combined balance/);
 assert.equal(data.stock[0].amount,1);
});
