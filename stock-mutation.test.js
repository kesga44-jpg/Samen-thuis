const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require('node:path').join(__dirname,'app.js'),'utf8');
const start=source.indexOf('function applyStockChanges(changes)');
const end=source.indexOf('function uniqueStockMatch',start);
assert.ok(start>=0 && end>start);
function setup(stock){
 const data={stock};
 const apply=vm.runInNewContext(source.slice(start,end)+'\napplyStockChanges',{data});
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
