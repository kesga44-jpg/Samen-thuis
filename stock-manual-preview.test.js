const test=require('node:test');
const assert=require('node:assert/strict');
const {previewManual}=require('./stock-event-core');
test('manual correction uses exact decimal difference without mutation',()=>{
 const stock={id:'a',unit:'kg',amount:0.3};
 const result=previewManual('c1',stock,0.1);
 assert.equal(result.event.changes[0].delta,-0.2);
 assert.equal(result.amount,0.1);
 assert.equal(stock.amount,0.3);
 assert.deepEqual(result,previewManual('c1',stock,0.1));
 assert.equal(previewManual('c2',stock,0.5).amount,0.5);
 assert.equal(previewManual('c3',stock,0).amount,0);
});
test('unchanged amount needs no event and invalid corrections fail',()=>{
 const stock={id:'a',unit:'kg',amount:1};
 assert.deepEqual(previewManual('c1',stock,1),{event:null,amount:1});
 for(const value of [-1,Infinity,0.0000001]) assert.throws(()=>previewManual('c1',stock,value));
});
