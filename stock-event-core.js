'use strict';
// Pure prototype; not connected to production persistence.
function project(baseline, events) {
  const amounts = new Map();
  for (const item of baseline) {
    if (!item.id || amounts.has(item.id) || !Number.isFinite(item.amount) || item.amount < 0 || !item.unit) throw new Error('Invalid baseline');
    amounts.set(item.id,{...item});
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
    for(const c of changes) amounts.get(c.stockId).amount+=c.delta;
  }
  for(const item of amounts.values()) if(!Number.isFinite(item.amount)||item.amount<0) throw new Error('Invalid combined balance');
  return [...amounts.values()];
}
module.exports={project};
