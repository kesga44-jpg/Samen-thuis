(function(root,factory){
  if(typeof module==='object' && module.exports) module.exports=factory();
  else root.SamenThuisStockEvents=factory();
})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
// Pure prototype; not connected to production persistence.
// Prototype precision: at most six decimal places, integer arithmetic.
const SCALE=1000000;
function ticks(value) {
  const scaled=Math.round(value*SCALE);
  if (!Number.isFinite(value)||!Number.isSafeInteger(scaled)||scaled/SCALE!==value) throw new Error('Unsupported quantity precision');
  return BigInt(scaled);
}
function project(baseline, events) {
  const amounts = new Map();
  for (const item of baseline) {
    if (!item.id || amounts.has(item.id) || !Number.isFinite(item.amount) || item.amount < 0 || !item.unit) throw new Error('Invalid baseline');
    amounts.set(item.id,{...item,amount:ticks(item.amount)});
  }
  const seen = new Map();
  for (const event of events) {
    if (!event.id || !Array.isArray(event.changes) || !event.changes.length) throw new Error('Invalid event');
    const changes = event.changes.map(c=>{
      if (!amounts.has(c.stockId) || amounts.get(c.stockId).unit !== c.unit || !Number.isFinite(c.delta) || c.delta === 0) throw new Error('Invalid change');
      return {stockId:c.stockId,unit:c.unit,delta:c.delta};
    }).sort((a,b)=>a.stockId.localeCompare(b.stockId)||a.delta-b.delta);
    const signature=JSON.stringify(changes);
    if(seen.has(event.id)){
      if(seen.get(event.id)!==signature) throw new Error('Event conflict');
      continue;
    }
    seen.set(event.id,signature);
    for(const c of changes) amounts.get(c.stockId).amount+=ticks(c.delta);
  }
  for(const item of amounts.values()) if(item.amount<0n||item.amount>BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('Invalid combined balance');
  return [...amounts.values()].map(item=>({...item,amount:Number(item.amount)/SCALE}));
}
// Source identity is independent of device and retry.
function buildEvent(kind, sourceId, changes, occurredAt) {
  if (!['receipt','meal','manual'].includes(kind) || typeof sourceId !== 'string' || !sourceId.trim() || !Array.isArray(changes) || !changes.length) throw new Error('Invalid event source');
  const normalized=changes.map(({stockId,unit,delta})=>{
    if(typeof stockId!=='string'||!stockId.trim()||typeof unit!=='string'||!unit.trim()||!Number.isFinite(delta)||delta===0) throw new Error('Invalid change');
    ticks(delta);
    if((kind==='receipt'&&delta<0)||(kind==='meal'&&delta>0)) throw new Error('Invalid direction');
    return {stockId,unit,delta};
  });
  if(occurredAt!==undefined && (typeof occurredAt!=='string'||!Number.isFinite(Date.parse(occurredAt))||new Date(occurredAt).toISOString()!==occurredAt)) throw new Error('Invalid event timestamp');
  return {id:kind+':'+encodeURIComponent(sourceId),kind,sourceId,changes:normalized,...(occurredAt===undefined?{}:{occurredAt})};
}
// Validate a complete persisted snapshot before accepting it.
function restoreState(raw) {
  if (!raw || raw.version!==1 || typeof raw.baselineId!=='string' || !raw.baselineId.trim() || !Array.isArray(raw.baseline) || !Array.isArray(raw.events)) throw new Error('Invalid stock state');
  const state=JSON.parse(JSON.stringify(raw));
  project(state.baseline,state.events);
  return state;
}
function appendEvent(raw,event) {
  const state=restoreState(raw);
  state.events.push(event);
  return restoreState(state);
}
function canonical(value) {
  if(Array.isArray(value)) return value.map(canonical);
  if(value && typeof value==='object') return Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])]));
  return value;
}
function mergeStates(left,right) {
  const a=restoreState(left), b=restoreState(right);
  const signature=v=>JSON.stringify(canonical(v));
  if(a.baselineId!==b.baselineId || signature(a.baseline)!==signature(b.baseline)) throw new Error('Baseline conflict');
  const events=new Map();
  for(const event of [...a.events,...b.events]){
    const normalized={...event,changes:[...event.changes].sort((x,y)=>signature(x).localeCompare(signature(y)))};
    if(events.has(event.id)&&signature(events.get(event.id))!==signature(normalized)) throw new Error('Event conflict');
    events.set(event.id,normalized);
  }
  return restoreState({...a,events:[...events.values()].sort((x,y)=>x.id.localeCompare(y.id))});
}
function previewReceipt(grocery, stock, quantity) {
  if (!grocery || !grocery.done || grocery.stockReceipt || !stock || !Number.isFinite(quantity) || quantity<=0) throw new Error('Invalid receipt');
  const baseline=[{id:stock.id,unit:stock.unit,amount:Number(stock.amount)}];
  const event=buildEvent('receipt',grocery.id,[{stockId:stock.id,unit:stock.unit,delta:quantity}]);
  return {event,amount:project(baseline,[event])[0].amount};
}
function previewMeal(meal, stock, changes) {
  if(!meal || meal.stockConsumption || !Array.isArray(stock) || !Array.isArray(changes) || !changes.length) throw new Error('Invalid meal');
  const baseline=stock.map(item=>({id:item.id,unit:item.unit,amount:Number(item.amount)}));
  const deltas=changes.map(({stockId,quantity})=>{
    const matches=baseline.filter(item=>item.id===stockId);
    if(matches.length!==1 || !Number.isFinite(quantity) || quantity<=0) throw new Error('Invalid ingredient');
    return {stockId,unit:matches[0].unit,delta:-quantity};
  });
  const event=buildEvent('meal',meal.id,deltas);
  return {event,stock:project(baseline,[event])};
}
function previewManual(operationId,stock,targetAmount) {
  if(!stock || !Number.isFinite(stock.amount) || !Number.isFinite(targetAmount) || targetAmount<0) throw new Error('Invalid correction');
  const before=ticks(stock.amount), after=ticks(targetAmount);
  if(before<0n) throw new Error('Invalid correction');
  if(before===after) return {event:null,amount:stock.amount};
  const event=buildEvent('manual',operationId,[{stockId:stock.id,unit:stock.unit,delta:Number(after-before)/SCALE}]);
  return {event,amount:project([stock],[event])[0].amount};
}
// Read-only history: event order is not a chronological guarantee.
function productHistory(raw,stockId) {
  const state=restoreState(raw);
  if(!state.baseline.some(item=>item.id===stockId)) throw new Error('Unknown stock item');
  const seen=new Set(), rows=[];
  for(const event of state.events){
    if(seen.has(event.id)) continue;
    seen.add(event.id);
    const changes=event.changes.filter(c=>c.stockId===stockId);
    if(!changes.length) continue;
    const delta=changes.reduce((sum,c)=>sum+ticks(c.delta),0n);
    if(delta>BigInt(Number.MAX_SAFE_INTEGER)||delta< -BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('Unsupported history quantity');
    rows.push({eventId:event.id,kind:event.kind||'unknown',sourceId:event.sourceId||null,unit:changes[0].unit,delta:Number(delta)/SCALE,occurredAt:event.occurredAt||null});
  }
  return rows.sort((a,b)=>(b.occurredAt||'').localeCompare(a.occurredAt||'')||a.eventId.localeCompare(b.eventId));
}
function prepareBaseline(stock,baselineId,existing) {
  if(existing!==undefined && existing!==null) return restoreState(existing);
  if(!Array.isArray(stock)) throw new Error('Invalid stock baseline');
  const baseline=stock.map(item=>{
    if(typeof item.id!=='string'||!item.id.trim()||typeof item.unit!=='string'||!item.unit.trim()||item.amount===null||item.amount===''||!['string','number'].includes(typeof item.amount)) throw new Error('Invalid stock baseline');
    return {id:item.id,unit:item.unit,amount:Number(item.amount)};
  });
  return restoreState({version:1,baselineId,baseline,events:[]});
}
return {project,buildEvent,restoreState,appendEvent,mergeStates,previewReceipt,previewMeal,previewManual,productHistory,prepareBaseline};
});
