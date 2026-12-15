const test=require('node:test');
const assert=require('node:assert/strict');
const sync=require('./household-sync-core.js');
const ledger=require('./budget-ledger-core.js');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require('node:path').join(__dirname,'app.js'),'utf8');
const match=source.match(/const input = (\{\.\.\.fields,id:'linked-expense:'\+encodeURIComponent\(fields.externalId\),potId:pot.id\});/);
assert.ok(match,'stable linked expense identity');
function book(amount){
 const fields={externalId:'fuel:f1',amount,date:'2026-12-15',category:'Tanken',description:'Tankbeurt'};
 const input=vm.runInNewContext('('+match[1]+')',{fields,pot:{id:'p'}});
 const value=ledger.normalize({});
 ledger.addExpense(value,input,[{id:'p'}],{allowOverdraw:true});
 return value;
}
test('same linked expense on two devices merges once',()=>{
 const result=sync.mergeSection(ledger.normalize({}),book(25),book(25));
 assert.equal(result.ok,true);
 assert.equal(result.value.expenses.length,1);
});
test('different amounts for same linked expense report conflict',()=>{
 const result=sync.mergeSection(ledger.normalize({}),book(25),book(30));
 assert.equal(result.ok,false);
 assert.equal(result.value.expenses.length,1);
});
