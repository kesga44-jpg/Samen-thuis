(() => {
'use strict';
const core=HouseholdFlow;
const steps=[['Agenda','planning'],['Weekplanning','planning'],['Weekmenu','meals'],['Voorraad','stock'],['Boodschappen','groceries'],['Taken','tasks'],['Verdeling','chores'],['Betalingen','budget19/vaste-lasten'],['Onderhoud','home'],['Afspraken maken','planning'],['Aankopen','budget19/dashboard'],['Besluiten','attention']];
const presets={'Dagstart':[0,2,5],'Sunday Set-Up':steps.map((_,i)=>i),'Maandstart':[7,8,10,11],'Jaaroverzicht':[6,7,8,11],'Afwezigheid':[0,3,6,7,8]};
const labels=['dag','week','maand','jaar'];
const flow=()=>data.householdFlow||{};
const panel=(title,body)=>`<details class="card hh"><summary>${esc(title)}</summary>${body}</details>`;
const input=(name,label,value='',type='text')=>`<label>${esc(label)}<input name="${name}" type="${type}" value="${esc(value??'')}" ${type==='number'?'min="0" step="any"':''}></label>`;
const btn=(action,text)=>`<button type="button" class="secondary" data-hh="${action}">${esc(text)}</button>`;
const submit='<button class="primary">Bewaren</button>';
function routines(day){
 const week=startOfWeek(day),keys=[day,week,day.slice(0,7),day.slice(0,4)];
 return Object.entries(presets).map(([title,list],i)=>{
 const f=flow(),cfg=f.config?.[i],freq=cfg?.freq??[0,1,2,3,1][i],active=cfg?.steps||list;
 const k=i+'-'+freq+'-'+keys[freq],done=f.done?.[k]||[],n=active.filter(j=>done.includes(j)).length;
 return panel(title+' · '+n+'/'+active.length,`<p>Per ${labels[freq]} vanaf ${keys[freq]}</p><progress max="${active.length}" value="${n}"></progress>
 ${active.map(j=>`<div><label><input type="checkbox" data-hstep="${k}" value="${j}" ${done.includes(j)?'checked':''}> ${steps[j][0]}</label> <a href="#/${steps[j][1]}">Open</a></div>`).join('')}
 <details><summary>Aanpassen</summary><form data-flow="config" data-i="${i}"><select name="freq">${labels.map((v,j)=>`<option value="${j}" ${j==freq?'selected':''}>${v}</option>`).join('')}</select>${steps.map(([v],j)=>`<label><input name="steps" type="checkbox" value="${j}" ${active.includes(j)?'checked':''}>${v}</label>`).join('')}${submit}</form></details>`);
 }).join('');
}
const sources=()=>['home','cars','planning','trips','chores','meals'].flatMap(k=>(data[k]||[]).filter(x=>x.id).map(x=>[k+':'+x.id,x.title||x.name||x.plate,k==='cars'?'auto24':k]));
function decisions(){
 const all=sources(),items=flow().decisions||[];
 return panel('Samen beslissen · '+items.filter(x=>!x.result).length+' open',`<form data-flow="proposal"><label>Voorstel<input required name="title"></label>${input('people','Betrokkenen','Samen')}<select name="link"><option value="">Zonder koppeling</option>${all.map(([v,t])=>`<option value="${esc(v)}">${esc(t)}</option>`).join('')}</select>${submit}</form>`+items.map(x=>{
 const link=all.find(a=>a[0]===x.link);
 return `<article><strong>${esc(x.title)}</strong> · ${esc(x.people)} · ${esc(x.date)}
 ${link?`<a href="#/${link[2]}">${esc(link[1])}</a>`:''}
 ${x.notes.map(n=>`<p>${esc(n)}</p>`).join('')}
 ${x.result?`<p>Besloten ${esc(x.closed)} · ${esc(x.result)}</p>`:`<form data-flow="reply" data-i="${esc(x.id)}">${input('note','Opmerking')}${input('result','Definitief besluit (leeg laten bij overleg)')}${submit}</form>`}</article>`;
 }).join(''));
}
const rows=events=>events.map(e=>`<p><a href="#/${e.page}">${esc(e.date+' · '+e.type+' · '+e.title)}${e.cost!==''&&Number.isFinite(+e.cost)?' · € '+Number(e.cost).toFixed(2):''}</a></p>`).join('')||'<p>Geen datums geregistreerd.</p>';
function editor(kind,list,fields){
 return list.map((x,i)=>{
 const v=x[kind]||{};
 return panel(x.title||x.name||x.plate||'Object',`<form data-flow="${kind}" data-i="${i}">${fields.map(s=>input(s[0],s[1],v[s[0]],s[2])).join('')}
 ${kind==='service'?`${input('done','Uitgevoerd op','','date')}${input('paid','Werkelijke kosten','','number')}${input('km','Kilometerstand','','number')}${(v.history||[]).map(h=>`<p>${esc([h.date,h.paid&&'€ '+h.paid,h.km&&h.km+' km'].filter(Boolean).join(' · '))}</p>`).join('')}`:''}${submit}</form>`);
 }).join('');
}
const assets=()=>[...data.home,...data.cars||[]];
function manual(){
 return panel('Onderhoud en overdracht',`<p>Gebruik alleen documentverwijzingen. Vul geen codes of wachtwoorden in.</p>${editor('service',assets(),[['room','Ruimte'],['owner','Verantwoordelijke'],['contact','Contact'],['manual','Handleiding of document'],['purchase','Aankoopdatum','date'],['price','Aankoopprijs','number'],['warranty','Garantie tot','date'],['replace','Vervanging','date'],['next','Eerste onderhoud','date'],['months','Interval in maanden','number'],['rule','Fabrikant of seizoen'],['cost','Verwachte kosten','number']])}
 <h3>Overdracht</h3><p>Selecteer wat je wilt afdrukken. Controleer de tekst vooraf.</p>${assets().map((x,i)=>`<label><input type="checkbox" data-share="${i}">${esc([x.title||x.name||x.plate,x.service?.owner,x.service?.contact,x.service?.manual].filter(Boolean).join(' · '))}</label>`).join('')}${btn('print','Selectie afdrukken') }`);
}
function meals(day){
 return panel('Recepten naar boodschappen',`<p>Alleen bekende gramgewichten met een bekend aantal porties. Voorraad en open handmatige regels in gram of kilo tellen mee bij gelijke namen. Sla opnieuw op om de lijst met de huidige voorraad te berekenen. Vul 0 in om te ontkoppelen.</p><form data-flow="basket">${data.meals.map((m,i)=>{
 const r=data.nutrition?.recipes?.find(r=>r.id===m.recipeId);
 return m.shopPeople||r&&(r.servingsKnown||r.servingsOverride)&&m.date>=day?input('m'+i,m.date+' · '+m.title+' · personen',m.shopPeople,'number'):'';
 }).join('')}${submit}</form><a href="#/voeding/weekmenu">Recept koppelen</a> · <a href="#/groceries">Boodschappen</a>`);
}
function timeline(){
 const log=[];
 for(const a of assets()){
  const title=a.title||a.name||a.plate;
  if(a.service?.purchase)log.push({type:'Aankoop',date:a.service.purchase,title,page:'home',cost:a.service.price});
  for(const h of a.service?.history||[])log.push({type:'Uitgevoerd',title,date:h.date,cost:h.paid,page:'home'});
 }
 for(const x of flow().decisions||[])if(x.closed)log.push({type:'Besluit',title:x.title+' · '+x.result,date:x.closed,page:'attention',cost:''});
 return panel('Tijdlijn',rows(log.sort((a,b)=>b.date.localeCompare(a.date))));
}
const categories=new Set();
function block(day,events){
 const soon=events.filter(e=>e.date<=core.shift(day,30));
 if(current==='attention')return decisions()+timeline()+panel('Verplichtingen en houdbaarheid',rows(events));
 if(current==='home')return manual()+panel('Volgende momenten',rows(events.filter(e=>e.page==='home')));
 if(current==='chores')return panel('Wie regelt wat?',editor('roles',data.chores,[['owner','Verantwoordelijke'],['organise','Organisatie'],['execute','Uitvoering'],['check','Opvolging']]));
 if(current==='meals')return meals(day)+panel('Eerst gebruiken',rows(soon.filter(e=>e.type==='Houdbaarheid')));
 if(current==='budget19')return panel('Vooruitblik · gepland, geen boekingen',rows(soon)+editor('contract',data.budgetV23?.fixed||[],[['supplier','Leverancier'],['start','Start','date'],['renew','Verlenging','date'],['notice','Opzegtermijn in dagen','number'],['payment','Volgende betaling','date'],['doc','Documentverwijzing']]));
 if(current==='planning'){
 const week=weekDates(agendaWeekStart),list=events.filter(e=>week.includes(e.date));
 for(const date of week)for(const {chore} of occurrencesForDate(date)){
  if(!isChoreDone(chore,date))list.push({date,type:'Huishouden',title:chore.title,page:'chores',cost:''});
 }
 list.sort((a,b)=>a.date.localeCompare(b.date));
 return panel('Deze week · gekoppelde datums ('+list.length+')',[...new Set(list.map(e=>e.type))].map(t=>`<label><input type="checkbox" data-filter-hh="${t}" ${categories.has(t)?'':'checked'}>${t}</label>`).join('')+rows(list.filter(e=>!categories.has(e.type))));
 }
 if(current!=='today')return '';
 const sunday=parseDate(day).getDay()===0,month=day.slice(8)<='03'||day.slice(8)>='26';
 const missing=!data.meals.some(m=>m.date===day&&m.type==='Avondeten');
 const open=(flow().decisions||[]).filter(d=>!d.result);
 const top=soon.find(e=>e.date<=core.shift(day,3)&&flow().later?.[JSON.stringify([e.type,e.date,e.title])]!==day);
 const [what,where]=top?[top.type+' · '+top.title+' · '+top.date,top.page]:sunday?['Zondag · bereid samen de week voor','']:month?['Maandwisseling · controleer de begroting','budget19']:open.length?['Bespreek '+open[0].title,'attention']:missing?['Nog geen avondeten gepland','meals']:['Bekijk de dagplanning','planning'];
 return `<section class="card hh"><p class="eyebrow">Eerst samen</p><h2>${esc(what)}</h2>${where?`<a href="#/${where}">Openen →</a>`:''}${top?btn('later','Morgen herinneren'):''}${panel('Voorbereiden en verdelen',routines(day))}${decisions()}${panel('Tot en met '+core.shift(day,30),rows(soon))}</section>`;
}
const base=render;
render=function(...args){
 const result=base.apply(this,args);
 const view=document.querySelector('#view');
 if(!view||view.querySelector('[data-household-panel]'))return result;
 const html=block(todayISO(),core.events(data));
 if(html){
 const anchor=view.querySelector(':scope > .st-module-nav');
 const container=current==='budget19'?view.querySelector('.budget23'):view;
 if(container)(anchor||container).insertAdjacentHTML(anchor?'afterend':'afterbegin',`<div data-household-panel>${html}</div>`);
 }
 return result;
};
function commit(fn,options){
 const before=structuredClone(data);
 data.householdFlow||={};fn(data.householdFlow);
 if(!save(options)){data=before;render();return}
 const open=[...document.querySelectorAll('details.hh')].map(x=>x.open);
 render();
 document.querySelectorAll('details.hh').forEach((x,i)=>{x.open=!!open[i]});
}
document.addEventListener('change',e=>{
 const el=e.target,k=el.dataset.hstep;
 if(el.dataset.filterHh){const t=el.dataset.filterHh;el.checked?categories.delete(t):categories.add(t);const box=el.closest('details');box.innerHTML=block(todayISO(),core.events(data)).replace(/^<details[^>]*>|<\/details>$/g,'');return}
 if(k)commit(f=>{f.done||={};const set=new Set(f.done[k]);el.checked?set.add(+el.value):set.delete(+el.value);f.done[k]=[...set]});
});
document.addEventListener('submit',e=>{
 const form=e.target,k=form.dataset.flow;if(!k)return;
 e.preventDefault();const fd=new FormData(form),v=Object.fromEntries(fd),i=form.dataset.i;
 if(k==='config'&&!fd.has('steps'))return toast('Kies minstens één stap');
 if(k==='service'&&v.done>todayISO())return toast('Kies een uitvoerdatum tot en met vandaag');
 commit(f=>{
 if(k==='config'){f.config||={};f.config[i]={freq:+v.freq,steps:fd.getAll('steps').map(Number)}}
 if(k==='proposal'){f.decisions||=[];f.decisions.unshift({...v,id:id(),date:todayISO(),notes:[]})}
 if(k==='reply'){const d=f.decisions.find(x=>x.id===i);if(v.note)d.notes.push(todayISO()+' · '+v.note);if(v.result){d.result=v.result;d.closed=todayISO()}}
 if(k==='basket')data.meals.forEach((m,j)=>{if(fd.has('m'+j))m.shopPeople=Number(v['m'+j])});
 if(k==='contract')data.budgetV23.fixed[i].contract=v;
 if(k==='roles')data.chores[i].roles=v;
 if(k==='service'){
 const x=assets()[i],history=x.service?.history||[],{done,km,paid,...service}=v;
 if(done)history.push({date:done,km,paid});
 x.service={...service,history:history.sort((a,b)=>a.date.localeCompare(b.date))};
 }
 },{refreshBasket:k==='basket'});
},true);
document.addEventListener('click',e=>{
 if(e.target.closest('[data-hh="later"]')){
  const day=todayISO();
  commit(f=>{
   f.later||={};
   const key=core.events(data).map(e=>JSON.stringify([e.type,e.date,e.title])).find(k=>f.later[k]!==day);
   if(key)f.later[key]=day;
  });return;
 }
 if(!e.target.closest('[data-hh="print"]'))return;
 const labels=[...document.querySelectorAll('[data-share]:checked')];if(!labels.length)return toast('Selecteer eerst informatie');
 const frame=document.createElement('iframe');document.body.append(frame);
 const doc=frame.contentDocument;doc.body.textContent=labels.map(el=>el.parentElement.textContent).join('\n\n');doc.body.style.whiteSpace='pre-wrap';
 frame.contentWindow.print();frame.remove();
});
})();
