const test=require('node:test');
const assert=require('node:assert/strict');
const {prepareBaseline,appendEvent,buildEvent,project}=require('./stock-event-core');
test('migration preserves quantities and does not invent history',()=>{
 const stock=[{id:'a',unit:'kg',amount:'2.5',title:'Pasta'},{id:'b',unit:'l',amount:0}];
 const before=JSON.stringify(stock);
 const state=prepareBaseline(stock,'baseline-1');
 assert.deepEqual(project(state.baseline,state.events).map(x=>x.amount),[2.5,0]);
 assert.deepEqual(state.events,[]);
 assert.equal(JSON.stringify(stock),before);
 const updated=appendEvent(state,buildEvent('manual','c1',[{stockId:'a',unit:'kg',delta:1}]));
 assert.deepEqual(prepareBaseline(stock,'other',updated),updated);
});
test('migration rejects ambiguous or invalid stock',()=>{
 const row={id:'a',unit:'kg',amount:1};
 for(const stock of [[row,row],[{...row,amount:-1}],[{...row,amount:null}],[{...row,amount:0.0000001}]]) assert.throws(()=>prepareBaseline(stock,'b1'));
});
