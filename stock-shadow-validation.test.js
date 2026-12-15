const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const core=require('./stock-event-core');
const source=fs.readFileSync(require('node:path').join(__dirname,'app.js'),'utf8');
const start=source.indexOf('function applyStockChanges(changes)');
const end=source.indexOf('function uniqueStockMatch',start);
assert.ok(start>=0&&end>start);
function setup(api){
 const data={stock:[{id:'a',unit:'kg',amount:2}]};
 const warnings=[];
 const apply=vm.runInNewContext(source.slice(start,end)+'\napplyStockChanges',{data,window:{SamenThuisStockEvents:api},console:{warn:m=>warnings.push(m)}});
 return {data,warnings,apply};
}
test('real shadow core agrees with legacy stock',()=>{
 const s=setup(core);
 assert.equal(s.apply([{stockId:'a',delta:-0.25}]),true);
 assert.equal(s.data.stock[0].amount,1.75);
 assert.equal(s.warnings.length,0);
});
test('shadow failure or disagreement cannot alter accepted legacy mutation',()=>{
 for(const api of [{project(){throw Error('failure')}},{project(){return [{id:'a',amount:99}]}}]){
 const s=setup(api);
 assert.equal(s.apply([{stockId:'a',delta:1}]),true);
 assert.equal(s.data.stock[0].amount,3);
 assert.equal(s.warnings.length,1);
 }
});
test('invalid legacy mutation never invokes shadow core',()=>{
 const s=setup({project(){throw Error('unexpected')}});
 assert.equal(s.apply([{stockId:'a',delta:-3}]),false);
 assert.equal(s.data.stock[0].amount,2);
 assert.equal(s.warnings.length,0);
});
test('missing shadow module preserves existing behavior',()=>{
 const s=setup(undefined);
 assert.equal(s.apply([{stockId:'a',delta:1}]),true);
 assert.equal(s.data.stock[0].amount,3);
 assert.equal(s.warnings.length,0);
});
