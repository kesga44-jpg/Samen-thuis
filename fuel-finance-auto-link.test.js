const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const ledger=require('./budget-ledger-core.js');

const app=fs.readFileSync(path.join(__dirname,'app.js'),'utf8');

test('tankbeurten hebben één automatische, stabiele financiële koppeling',()=>{
  assert.match(app,/const FUEL_LEDGER_POT_ID = 'brandstof'/);
  assert.match(app,/externalId: 'fuel:' \+ fuel\.id/);
  assert.match(app,/window\.addEventListener\('samen-thuis:fuel-upsert'/);
  assert.match(app,/window\.addEventListener\('samen-thuis:fuel-remove'/);
  assert.match(app,/data-fuel-ledger-sync/);
});

test('gekoppelde brandstofuitgave kan worden bijgewerkt en verwijderd zonder duplicaat',()=>{
  const pots=[{id:'pot:brandstof'}];
  const value=ledger.normalize({});
  const externalId='fuel:f-1';
  ledger.addExpense(value,{
    id:'linked-expense:fuel%3Af-1',amount:42.5,date:'2026-12-22',category:'Tanken',
    description:'Tankbeurt · Station A',potId:'pot:brandstof',externalId,link:{module:'auto',id:'f-1'}
  },pots,{allowOverdraw:true});
  ledger.updateEntry(value,'expenses','linked-expense:fuel%3Af-1',{
    amount:47.25,date:'2026-12-23',category:'Tanken',description:'Tankbeurt · Station B',
    externalId,link:{module:'auto',id:'f-1'}
  },pots,{allowOverdraw:true});
  assert.equal(value.expenses.length,1);
  assert.equal(value.expenses[0].amountCents,4725);
  assert.equal(value.expenses[0].date,'2026-12-23');
  assert.equal(value.expenses[0].potId,'pot:brandstof');
  assert.equal(ledger.removeEntry(value,'expenses','linked-expense:fuel%3Af-1'),true);
  assert.equal(value.expenses.length,0);
});