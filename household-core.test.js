const {test}=require('node:test'),assert=require('node:assert/strict'),c=require('./household-core.js');
test('interval en opzegtermijn zonder agenda- of boekingsmutatie',()=>{
 const d={home:[{service:{months:1,history:[{date:'2028-01-31'}]}}],budgetV23:{fixed:[{contract:{renew:'2028-03-10',notice:10}}]}};
 const original=structuredClone(d);
 assert.deepEqual(c.events(d).map(e=>e.date),['2028-02-29','2028-02-29','2028-03-10']);
 assert.deepEqual(d,original);
});
test('receptregels vervangen met behoud van voorraad en handmatige boodschappen',()=>{
 const manual={title:'Rijst',amount:20,unit:'g'};
 const d={meals:[{recipeId:'r',shopPeople:2}],nutrition:{recipes:[{id:'r',servingsKnown:true,servings:1,ingredients:[{name:'rijst',grams:100}]}]},stock:[{title:'Rijst',amount:0.1,unit:'kg'}],groceries:[manual]};
 d.groceries=c.shopping(d);assert.equal(d.groceries[1].amount,80);assert.deepEqual(c.shopping(d),d.groceries);
 d.meals[0].shopPeople=3;d.groceries=c.shopping(d);assert.equal(d.groceries[1].amount,180);
 d.groceries[1].done=true;assert.deepEqual(c.shopping(d),d.groceries);
 d.groceries[1].done=false;d.meals=[];assert.deepEqual(c.shopping(d),[manual]);assert.equal(d.stock[0].amount,0.1)
});
test('opnieuw berekenen bij gewijzigde voorraad behoudt handmatige en gekochte regels',()=>{
 const manual={id:'a',title:'Rijst',amount:30,unit:'g'};
 const bought={id:'b',title:'Rijst',amount:10,unit:'g',recipeKey:'rijst',mealRefs:['m'],done:true};
 const d={meals:[{id:'m',recipeId:'r',shopPeople:1}],nutrition:{recipes:[{id:'r',servingsKnown:true,servings:1,ingredients:[{name:'rijst',grams:100}]}]},stock:[],groceries:[manual,bought]};
 d.groceries=c.shopping(d);
 assert.equal(d.groceries[2].amount,60);
 d.stock.push({title:'Rijst',amount:60,unit:'g'});
 assert.deepEqual(c.shopping(d),[manual,bought]);
});
