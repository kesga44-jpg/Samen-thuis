(function(root){
'use strict';
function shift(day,n,months=0){
 const d=new Date(day+'T12:00:00Z');
 if(!Number.isFinite(+d))return '';
 const original=d.getUTCDate();
 d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+months);
 const last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();
 d.setUTCDate(Math.min(original,last)+n);
 return d.toISOString().slice(0,10);
}
function events(data){
 const rows=[];
 function push(type,item,date,page,cost=''){
  if(date && shift(date,0)===date) rows.push({type,title:item.title||item.name||item.plate,date,page,cost});
 }
 for(const x of data.budgetV23?.fixed||[]){
  const c=x.contract||{};
  if(c.renew)push(+c.notice?'Opzeggrens':'Verlenging',x,shift(c.renew,-Number(c.notice||0)),'budget19/vaste-lasten');
  if(+c.notice)push('Verlenging',x,c.renew,'budget19/vaste-lasten');
  push('Betaling',x,c.payment,'budget19/vaste-lasten',x.amount);
 }
 for(const x of [...data.home||[],...data.cars||[]]){
  const m=x.service||{};
  const last=m.history?.at(-1)?.date;
  const due=last && +m.months?shift(last,0,+m.months):m.next||x.due;
  if(!x.service && !['Onderhoud','Klus'].includes(x.category))continue;
  if(!data.chores?.some(c=>c.homeItemId===x.id&&c.due===due)&&!data.planning?.some(p=>p.homeId===x.id&&p.date===due))push('Onderhoud',x,due,'home',m.cost);
  push('Garantie',x,m.warranty,'home');
  push('Vervanging',x,m.replace,'home');
 }
 for(const x of data.stock||[])if(+x.amount>0)push('Houdbaarheid',x,x.bestBefore,'stock');
 for(const x of data.budgetV23?.goals||[])push('Spaardoel',x,x.deadline,'budget19/spaardoelen');
 return rows.sort((a,b)=>a.date.localeCompare(b.date));
}
const key=s=>String(s||'').trim().toLowerCase().replace(/\s+/g,' ');
function shopping(data){
 const grams=x=>({g:1,gram:1,kg:1000,kilo:1000}[key(x.unit)]||0)*Number(x.amount||0);
 const totals=new Map();
 for(const meal of data.meals||[]){
  if(!meal.shopPeople)continue;
  const r=data.nutrition?.recipes?.find(r=>r.id===meal.recipeId);
  const portions=r?.servingsOverride||(r?.servingsKnown?r.servings:0);
  if(!portions)continue;
  for(const i of r.ingredients||[]){
   if(!i.name||!(i.grams>0)||i.gramsApprox)continue;
   const k=key(i.name),row=totals.get(k)||{title:i.name,amount:0,unit:'g',recipeKey:k,mealRefs:[],done:false};
   if(!row.mealRefs.includes(meal.id))row.mealRefs.push(meal.id);
   row.amount+=i.grams*meal.shopPeople/portions; totals.set(k,row);
  }
 }
 const keep=data.groceries.filter(x=>!x.recipeKey||x.done);
 for(const row of totals.values()){
  const same=x=>key(x.title)===row.recipeKey;
  if(keep.some(x=>!x.done&&same(x)&&!grams(x)))continue;
  const old=data.groceries.find(x=>x.recipeKey===row.recipeKey&&!x.done);
  for(const x of [...data.stock||[],...keep.filter(x=>!x.done||x.mealRefs?.some(id=>row.mealRefs.includes(id)))])if(same(x))row.amount-=Math.max(0,grams(x));
  row.amount=Math.ceil(row.amount);
  if(row.amount>0){
   const prefix='recipe-'+encodeURIComponent(row.recipeKey)+'-';
   let seq=0;
   while(keep.some(x=>x.id===prefix+seq))seq++;
   keep.push({...old,...row,id:old?.id||prefix+seq});
  }
 }
 return keep;
}
const api={events,shift,shopping};
if(typeof module==='object')module.exports=api;else root.HouseholdFlow=api;
})(globalThis);
