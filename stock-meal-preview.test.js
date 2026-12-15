const test=require('node:test');
const assert=require('node:assert/strict');
const {previewMeal}=require('./stock-event-core');
const stock=[{id:'a',unit:'kg',amount:2},{id:'b',unit:'l',amount:1}];
test('meal preview projects all ingredients without mutation',()=>{
 const meal={id:'m1'};
 const changes=[{stockId:'a',quantity:0.25},{stockId:'b',quantity:0.5}];
 const result=previewMeal(meal,stock,changes);
 assert.deepEqual(result.stock.map(x=>x.amount),[1.75,0.5]);
 assert.deepEqual(result,previewMeal(meal,stock,changes));
 assert.deepEqual(stock.map(x=>x.amount),[2,1]);
 assert.equal(meal.stockConsumption,undefined);
});
test('insufficient ingredient rejects entire meal',()=>{
 assert.throws(()=>previewMeal({id:'m1'},stock,[{stockId:'a',quantity:1},{stockId:'b',quantity:2}]),/Invalid combined balance/);
 assert.deepEqual(stock.map(x=>x.amount),[2,1]);
});
test('processed meal and unknown ingredient rejected',()=>{
 assert.throws(()=>previewMeal({id:'m1',stockConsumption:{}},stock,[{stockId:'a',quantity:1}]),/Invalid meal/);
 assert.throws(()=>previewMeal({id:'m1'},stock,[{stockId:'missing',quantity:1}]),/Invalid ingredient/);
});
