const test=require('node:test'),assert=require('node:assert/strict');
const C=require('./apple-agenda-core.js');
const allowed=['Vitestro','Samen'], calendars=[{id:'work',name:'Vitestro',person:'Kees'},{id:'both',name:'Samen',person:'Samen'}];
const snapshot=(text,count,extra={})=>C.parseSnapshot({version:1,calendars:'Vitestro\nSamen',from:'2026-12-18',through:'2027-01-18',text,count,...extra},allowed);
const run=(items,snap,excluded=[])=>C.reconcile(items,calendars,excluded,snap,'user',key=>'id:'+key);
test('same snapshot idempotent and existing manual/legacy duplicates untouched',()=>{
 const manual={id:'manual',calendarId:'work',date:'2026-12-18',time:'09:00',title:'Overleg',personSource:'manual'};
 const legacy={id:'legacy',calendarId:'both',date:'2026-12-19',time:'',title:'Vrij'};
 const s=snapshot('Vitestro | 2026-12-18 | 09:00 | Overleg\nSamen | 2026-12-19 | | Vrij\nVitestro | 2026-12-20 | 10:00 | Nieuwe',3);
 const first=run([manual,legacy],s);assert.equal(first.added,1);
 assert.deepEqual(first.planning.slice(0,2),[manual,legacy]);
 const second=run(first.planning,s);assert.equal(second.added+second.updated+second.removed,0);
 assert.deepEqual(second.planning,first.planning);
});
test('move and delete source items only within selected snapshot, keep other account and historical events',()=>{
 const initial=run([],snapshot('Vitestro | 2026-12-18 | 09:00 | Overleg\nSamen | 2026-12-19 | | Vrij',2)).planning;
 const other={...initial[1],id:'other',appleAgendaSource:'different'};
 const old={...initial[0],id:'past',date:'2026-12-17'};
 const changed=run([...initial,other,old],snapshot('Vitestro | 2026-12-20 | 09:00 | Overleg',1));
 assert.equal(changed.removed,2);assert.equal(changed.added,1);assert.ok(changed.planning.includes(other));assert.ok(changed.planning.includes(old));
 assert.equal(run(changed.planning,snapshot('',0)).removed,1);
});
test('end-time update maintains identity, calendar assignment overrides supplied person',()=>{
 const a=run([],snapshot('Vitestro | 2026-12-18 | 09:00 | Overleg | Daphne | 10:00',1));
 const b=run(a.planning,snapshot('Vitestro | 2026-12-18 | 09:00 | Overleg | | 11:00',1));
 assert.equal(b.updated,1);assert.equal(b.planning[0].id,a.planning[0].id);assert.equal(b.planning[0].person,'Kees');
 assert.equal(b.planning[0].endTime,'11:00');
});
test('invalid count, date, scope, row or range fails closed',()=>{
 for(const [text,count,extra] of [
 ['Vitestro | 2026-12-18 | 09:00 | Overleg',0,{}],
 ['Vitestro | 2026-12-32 | 09:00 | Overleg',1,{}],
 ['Privé | 2026-12-18 | 09:00 | Overleg',1,{}],
 ['',0,{calendars:'Vitestro'}],['',0,{through:'2028-01-18'}],
 ['Vitestro | 2026-12-18 | 99:00 | Overleg',1,{}],['bad',1,{}]
 ])assert.throws(()=>snapshot(text,count,extra),/ongeldige/);
});
test('excluded calendar leaves previously retained records alone',()=>{
 const a=run([],snapshot('Vitestro | 2026-12-18 | 09:00 | Overleg',1)).planning;
 const b=run(a,snapshot('',0),[{name:'Vitestro'}]);assert.deepEqual(a,b.planning);
});

test('existing iPhone text with trailing separator and 30 calendar days is accepted',()=>{
 const extra={through:'2027-01-16'};
 const text='Vitestro | 2026-12-18 | 09:00 | Overleg |\nSamen | 2027-01-16 | 19:30 | Afspraak |';
 const s=snapshot(text,2,extra);
 assert.equal(s.events[0].endTime,'');
 assert.equal(s.events[1].date,'2027-01-16');
 const a=run([],s);assert.equal(a.added,2);
 assert.equal(run(a.planning,s).added,0);
 assert.throws(()=>snapshot('Samen | 2027-01-17 | 09:00 | Buiten bereik |',1,extra),/ongeldige/);
});

test('discovery is explicit and retains validation of every event',()=>{
 const body={version:1,calendars:'Vitestro\nNieuw',from:'2026-12-18',through:'2027-01-18',text:'Nieuw | 2026-12-20 | 09:00 | Test',count:1};
 assert.throws(()=>C.parseSnapshot(body,allowed),/ongeldige/);
 const result=C.parseSnapshot(body,allowed,{discover:true});
 assert.deepEqual(result.discovered,['nieuw']);
 assert.equal(result.events.length,1);
 assert.throws(()=>C.parseSnapshot({...body,count:2},allowed,{discover:true}),/ongeldige/);
 assert.throws(()=>C.parseSnapshot({...body,text:'Privé | 2026-12-20 | 09:00 | Test'},allowed,{discover:true}),/ongeldige/);
 assert.throws(()=>C.parseSnapshot({...body,calendars:'Nieuw\nNieuw'},allowed,{discover:true}),/ongeldige/);
});

test('discovery ignores existing and excluded calendars and preserves display names',()=>{
 const body={version:1,calendars:'Vitestro\nPrivé\nNieuwe Agenda',from:'2026-12-18',through:'2027-01-18',text:'Nieuwe Agenda | 2026-12-20 | 09:00 | Test',count:1};
 const snap=C.parseSnapshot(body,allowed,{discover:true});
 assert.deepEqual(C.discoverCalendars(snap,calendars,[{name:' PRIVÉ '}]),[{key:'nieuwe agenda',name:'Nieuwe Agenda'}]);
});

test('discovery reconciliation preserves missing appointments',()=>{
 const old={id:'old',calendarId:'work',date:'2026-12-20',time:'09:00',title:'Old',person:'Kees',personSource:'calendar',appleAgendaSource:'user'};
 const result=C.reconcile([old],calendars,[],snapshot('',0),'user',key=>'id:'+key,{preserveMissing:true});
 assert.deepEqual(result.planning,[old]);assert.equal(result.removed,0);
});
test('empty discovered calendar retains original spelling',()=>{
 const snap=C.parseSnapshot({version:1,calendars:'Nieuwe Agenda',from:'2026-12-18',through:'2027-01-18',text:'',count:0},allowed,{discover:true});
 assert.deepEqual(C.discoverCalendars(snap,[],[]),[{key:'nieuwe agenda',name:'Nieuwe Agenda'}]);
});

test('manual text formats normalize to identical automatic records',()=>{
 const a=snapshot('Vitestro | 2026-12-21 | 09:00 | Overleg | Kees',1);
 for(const line of ['Vitestro;21-12-2026;09:00;Overleg;kees','Vitestro\t21/12/2026\t09:00\tOverleg\tKEES','Vitestro | 21.12.2026 | 09:00 | Overleg | Kees']){
   const b=snapshot(line,1);
   assert.deepEqual(b.events,a.events);
   assert.equal(run(run([],a).planning,b).added,0);
 }
 assert.throws(()=>snapshot('Vitestro;31-12-2025;09:00;Overleg',1),/ongeldige/);
 assert.throws(()=>snapshot('Vitestro;32-12-2026;09:00;Overleg',1),/ongeldige/);
});


test('validation identifies the structural cause without exposing appointment content',()=>{
 const body={version:1,calendars:'Vitestro\nSamen',from:'2026-12-18',through:'2027-01-18',text:'Vitestro | 2026-12-20 | 09:00 | Vertrouwelijke afspraak',count:2};
 let error;
 try{C.parseSnapshot(body,allowed);}catch(caught){error=caught;}
 assert.ok(error);
 assert.match(error.message,/count 2 verschilt van 1/);
 assert.doesNotMatch(error.message,/Vertrouwelijke afspraak/);
});


test('optional Apple template metadata never overrides the linked calendar person',()=>{
 const s=snapshot('Vitestro | 2026-12-21 | 09:00 | Overleg | Herhaal onderdeel | 10:00 | extra',1);
 assert.equal(s.events[0].endTime,'10:00');
 const result=run([],s);
 assert.equal(result.added,1);
 assert.equal(result.planning[0].person,'Kees');
});
