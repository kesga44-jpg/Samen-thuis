const test=require('node:test');
const assert=require('node:assert/strict');
const {previewReceipt}=require('./stock-event-core');
test('receipt preview is read-only and stable',()=>{
 const grocery={id:'g1',done:true},stock={id:'s1',unit:'l',amount:2};
 const a=previewReceipt(grocery,stock,0.5);
 assert.equal(a.amount,2.5);
 assert.deepEqual(a,previewReceipt(grocery,stock,0.5));
 assert.equal(stock.amount,2);
 assert.equal(grocery.stockReceipt,undefined);
});
test('unreceived or previously processed groceries cannot be previewed',()=>{
 const stock={id:'s1',unit:'l',amount:2};
 for(const grocery of [{id:'g1',done:false},{id:'g1',done:true,stockReceipt:{}}]) assert.throws(()=>previewReceipt(grocery,stock,1),/Invalid receipt/);
});
