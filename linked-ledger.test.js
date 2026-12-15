const test = require('node:test');
const assert = require('node:assert/strict');
const ledgerCore = require('./budget-ledger-core.js');
test('linked expenses retain source identity and reject duplicates after reload',()=>{
  const pots=[{id:'p',title:'Huishouden'}];
  let ledger=ledgerCore.normalize({});
  const input={amount:25,date:'2026-12-15',potId:'p',category:'Boodschappen',description:'Test',person:'Samen'};
  for(const externalId of ['fuel:f1','grocery:r1']){
    ledgerCore.addExpense(ledger,{...input,id:externalId,externalId},pots,{allowOverdraw:true});
  }
  ledger=ledgerCore.normalize(JSON.parse(JSON.stringify(ledger)));
  for(const externalId of ['fuel:f1','grocery:r1']){
    assert.ok(ledger.expenses.some(x=>x.externalId===externalId));
    const before=JSON.stringify(ledger);
    assert.throws(()=>ledgerCore.addExpense(ledger,{...input,externalId},pots,{allowOverdraw:true}),/al geregistreerd/);
    assert.equal(JSON.stringify(ledger),before);
  }
  assert.equal(ledger.expenses.length,2);
});
