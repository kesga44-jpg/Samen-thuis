(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports) module.exports=api;
  root.SamenThuisAppleAgenda=api;
})(globalThis,function(){
  'use strict';
  const nameKey=v=>String(v||'').normalize('NFKC').replace(/\s+/g,' ').trim().toLowerCase();
  const eventKey=(calendarId,event)=>JSON.stringify([calendarId,event.date,event.time||'',String(event.title||'').trim().toLowerCase()]);
  const dateOK=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
  const normalizeDate=v=>{const m=String(v||'').trim().match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);return m?m[3]+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0'):v;};
  const timeOK=v=>v===''||/^([01]\d|2[0-3]):[0-5]\d$/.test(v);
  function parseSnapshot(body,allowed,{discover=false}={}){
    const fail=()=>{throw new Error('Onvolledige of ongeldige agenda-momentopname. Er is niets gewijzigd.');};
    if(!body||body.version!==1||!dateOK(body.from)||!dateOK(body.through)||body.through<body.from||
      Date.parse(body.through)-Date.parse(body.from)>120*86400000||typeof body.text!=='string'||typeof body.calendars!=='string') fail();
    const scope=body.calendars.split(/\r?\n/).map(nameKey).filter(Boolean);
    const permitted=allowed.map(nameKey);
    if(!scope.length||new Set(scope).size!==scope.length||(!discover&&(scope.length!==permitted.length||scope.some(n=>!permitted.includes(n))))) fail();
    const lines=body.text.split(/\r?\n/).filter(l=>l.trim());
    if(!Number.isInteger(body.count)||body.count<0||body.count>1500||lines.length!==body.count) fail();
    const events=lines.map(line=>{
      const parts=line.split(line.includes('|')?'|':line.includes('\t')?'\t':';').map(v=>v.trim());
      const [calendar,inputDate,time,title,inputPerson='',endTime='']=parts;
      const date=normalizeDate(inputDate),person=['Kees','Daphne','Samen'].find(p=>p.toLowerCase()===inputPerson.toLowerCase())||inputPerson;
      if(parts.length<4||parts.length>6||!scope.includes(nameKey(calendar))||!dateOK(date)||date<body.from||date>body.through||
        !timeOK(time)||!timeOK(endTime)||!title||title.length>300||person&&!['Kees','Daphne','Samen'].includes(person)) fail();
      return {calendar,date,time,title,endTime}; // person always follows the household's existing mapping
    });
    return {from:body.from,through:body.through,scope,events,...(discover?{discovered:scope.filter(n=>!permitted.includes(n)),calendarNames:body.calendars.split(/\r?\n/).map(n=>n.trim()).filter(Boolean)}:{})};
  }
  function discoverCalendars(snapshot,calendars,excluded){
    const known=new Set([...calendars,...excluded].map(c=>nameKey(c.name)));
    return snapshot.scope.filter(n=>!known.has(n)).map(n=>({key:n,name:snapshot.calendarNames?.find(v=>nameKey(v)===n)||snapshot.events.find(e=>nameKey(e.calendar)===n)?.calendar||n}));
  }
  function reconcile(planning,calendars,excluded,snapshot,source,makeId,{preserveMissing=false}={}){
    const mappings=new Map(calendars.filter(c=>snapshot.scope.includes(nameKey(c.name))&&!excluded.some(x=>nameKey(x.name)===nameKey(c.name))&&['Kees','Daphne','Samen'].includes(c.person)).map(c=>[nameKey(c.name),c]));
    const activeIds=new Set([...mappings.values()].map(c=>c.id)), incoming=new Map();
    for(const event of snapshot.events){
      const calendar=mappings.get(nameKey(event.calendar));
      if(calendar) incoming.set(eventKey(calendar.id,event),{event,calendar});
    }
    const result=[], seen=new Set();let added=0,updated=0,removed=0;
    for(const item of planning){
      const key=eventKey(item.calendarId,item), match=incoming.get(key);
      const managed=item.appleAgendaSource===source&&item.personSource==='calendar';
      const within=item.date>=snapshot.from&&item.date<=snapshot.through&&activeIds.has(item.calendarId);
      if(managed&&within&&!match&&!preserveMissing){removed++;continue;}
      if(managed&&within&&match){
        const next={...item,endTime:match.event.endTime,person:match.calendar.person};
        if(next.endTime!==item.endTime||next.person!==item.person) updated++;
        result.push(next);
      }else result.push(item);
      if(match) seen.add(key);
    }
    for(const [key,{event,calendar}] of incoming){
      if(seen.has(key)) continue;
      result.push({id:makeId(key),title:event.title,date:event.date,time:event.time,endTime:event.endTime,calendarId:calendar.id,person:calendar.person,personSource:'calendar',appleAgendaSource:source});
      added++;
    }
    return {planning:result,added,updated,removed};
  }
  return {nameKey,eventKey,parseSnapshot,discoverCalendars,reconcile};
});
