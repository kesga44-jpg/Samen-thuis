/* One receiver on the paired Samen Thuis browser. Imported records follow existing encrypted accountsync. */
(()=>{
  'use strict';
  const core=window.SamenThuisAppleAgenda, auth=window.SamenThuisAuth25, ident=window.SamenThuisIdentity;
  if(!core||!auth||!ident)return;
  const encoder=new TextEncoder(), bytes=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0));
  const live=()=>{const i=ident.current();return !ident.switching()&&i.mode==='account'&&i.accountId===auth.session()?.user?.id?i:null;};
  const key=i=>'samenThuisAppleAgendaV1:'+i.accountId+':'+i.householdId;
  const load=i=>{try{return JSON.parse(localStorage.getItem(key(i))||'null');}catch{return null;}};
  const assert=i=>{if(live()?.key!==i.key)throw new Error('Account gewijzigd');};
  const hex=a=>Array.from(new Uint8Array(a),b=>b.toString(16).padStart(2,'0')).join('');
  const hash=async s=>hex(await crypto.subtle.digest('SHA-256',encoder.encode(s)));
  let busy=false,displayToken='',message='',pendingDiscovery=null;
  async function rest(i,path,options={}){
    const session=await auth.ready();assert(i);
    if(!session?.access_token||session.user?.id!==i.accountId)throw new Error('Aanmelden vereist');
    const response=await fetch(DEFAULT_PROJECT_URL+'/rest/v1/'+path,{...options,cache:'no-store',headers:{apikey:DEFAULT_PUBLISHABLE_KEY,Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'}});
    assert(i);if(!response.ok)throw new Error('Apple Agenda-koppeling niet beschikbaar. Controleer installatie en accountsync.');
    const body=await response.text();return body?JSON.parse(body):null;
  }
  async function pair(selected,discover=false){
    const i=live();if(!i||busy)return;
    const allowed=data.calendars.filter(c=>selected.includes(c.id)&&validCalendarPerson(c.person)).map(c=>c.name);
    if((!allowed.length&&!discover)||allowed.length!==selected.length||new Set(allowed.map(core.nameKey)).size!==allowed.length){toast('Kies minstens één agenda met een ingestelde persoon.');return;}
    if(!confirm('De gekozen agenda’s worden gedeeld met je huishouden. '+(discover?'Ook nieuwe agenda’s uit de iPhone-opdracht worden ter bevestiging aangeboden. ':'')+' De oude koppelcode van dit account wordt ongeldig. Alleen afspraken die automatisch zijn geïmporteerd kunnen automatisch worden verwijderd. Doorgaan?'))return;
    busy=true;displayToken='';let previous=load(i),stored=false;
    try{
      const code=IDENTITY_STORE.readCode(localStorage,i);
      if(!code?.code||code.code.length<12)throw new Error('Vul de huishoudcode in en synchroniseer eerst.');
      const keys=await crypto.subtle.generateKey({name:'RSA-OAEP',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['encrypt','decrypt']);
      const publicKey=await crypto.subtle.exportKey('jwk',keys.publicKey);
      const privateKey=await encryptData(await crypto.subtle.exportKey('jwk',keys.privateKey),code.code);
      const token=hex(crypto.getRandomValues(new Uint8Array(32))),pairing=crypto.randomUUID();
      const pHash=await hash(token);assert(i);
      localStorage.setItem(key(i),JSON.stringify({pairing,privateKey,allowed,discover,last:null}));stored=true;
      await rest(i,'rpc/pair_apple_agenda',{method:'POST',body:JSON.stringify({p_household:i.householdId,p_pairing:pairing,p_hash:pHash,p_public_key:publicKey})});
      displayToken=token;message='Koppeling gemaakt. Kopieer de code nu; hij wordt niet opnieuw getoond.';
    }catch(error){
      if(stored&&live()?.key===i.key){try{if(previous)localStorage.setItem(key(i),JSON.stringify(previous));else localStorage.removeItem(key(i));}catch{}}
      message=error.message||'Koppelen mislukt';
    }finally{busy=false;if(live()?.key===i.key)render();}
  }
  async function revoke(){
    const i=live();if(!i||busy||!confirm('Koppeling intrekken? Bestaande afspraken blijven bewaard.'))return;
    busy=true;
    try{await rest(i,'rpc/revoke_apple_agenda',{method:'POST',body:JSON.stringify({p_household:i.householdId})});assert(i);localStorage.removeItem(key(i));displayToken='';message='Koppeling ingetrokken.';}
    catch(error){message=error.message;}
    finally{busy=false;if(live()?.key===i.key)render();}
  }
  // Called inside the existing account-sync lock, only after the household round succeeded.
  async function receive({identity,code,assertIdentity}){
    const i=live();if(!i||i.key!==identity.key||busy)return false;
    const cfg=load(i);if(!cfg)return false;
    try{
      const rows=await rest(i,'apple_agenda_inbox?select=pairing_id,envelope,captured_at,received_at&household_id=eq.'+i.householdId+'&user_id=eq.'+i.accountId);
      assertIdentity();const row=rows[0];
      if(!row||row.pairing_id!==cfg.pairing){message='Koppeling ingetrokken of op een ander apparaat opnieuw gemaakt.';if(current==='settings')render();return false;}
      if(!row.envelope||!row.captured_at){message='Nog geen momentopname ontvangen van je iPhone.';if(current==='settings')render();return false;}
      if(cfg.last&&Date.parse(row.captured_at)<=Date.parse(cfg.last)){message=cfg.lastReport||'Geen nieuwe momentopname; laatste import is al verwerkt.';if(current==='settings')render();return false;}
      const privateJwk=await decryptData(cfg.privateKey,code);
      const privateKey=await crypto.subtle.importKey('jwk',privateJwk,{name:'RSA-OAEP',hash:'SHA-256'},false,['decrypt']);
      const raw=await crypto.subtle.decrypt({name:'RSA-OAEP'},privateKey,bytes(row.envelope.key));
      const aes=await crypto.subtle.importKey('raw',raw,{name:'AES-GCM'},false,['decrypt']);
      const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(row.envelope.iv),additionalData:encoder.encode(cfg.pairing)},aes,bytes(row.envelope.data));
      const snapshot=core.parseSnapshot(JSON.parse(new TextDecoder().decode(plain)),cfg.allowed,{discover:!!cfg.discover});
      if(cfg.discover){
        const permitted=new Set([...cfg.allowed,...(cfg.ignored||[])].map(core.nameKey));
        const candidates=core.discoverCalendars(snapshot,data.calendars,data.excludedCalendars);
        const pending=snapshot.scope.filter(n=>!permitted.has(n)&&!data.excludedCalendars.some(c=>core.nameKey(c.name)===n));
        if(pending.length){
          pendingDiscovery={key:i.key,pairing:cfg.pairing,names:pending.map(n=>snapshot.calendarNames.find(v=>core.nameKey(v)===n)||n)};
          message='Nieuwe agenda’s wachten op toestemming: '+pending.map(n=>candidates.find(c=>c.key===n)?.name||snapshot.calendarNames.find(v=>core.nameKey(v)===n)||n).join(', ')+'. Er is niets gewijzigd.';
          if(current==='settings')render();return false;
        }
      }
      // Stable IDs across repeated runs and across paired housemates importing the same item.
      const ids=new Map();
      for(const event of snapshot.events){
        const calendar=data.calendars.find(c=>core.nameKey(c.name)===core.nameKey(event.calendar));
        if(calendar){const k=core.eventKey(calendar.id,event);ids.set(k,'apple-'+await hash(k));}
      }
      assertIdentity();
      if(busy||JSON.stringify(load(i))!==JSON.stringify(cfg))return false;
      const missing=snapshot.scope.filter(n=>!cfg.discover||cfg.allowed.some(v=>core.nameKey(v)===n)).some(n=>!data.calendars.some(c=>core.nameKey(c.name)===n&&validCalendarPerson(c.person))&&!data.excludedCalendars.some(c=>core.nameKey(c.name)===n));
      if(missing)throw new Error('Stel eerst de persoon in bij alle gekoppelde agenda’s.');
      const safeSnapshot=cfg.discover?{...snapshot,scope:snapshot.scope.filter(n=>cfg.allowed.some(v=>core.nameKey(v)===n))}:snapshot;
      // Use the same canonical importer as the handmatige agenda-import. The automatic path only
      // adds encrypted delivery, stable source IDs and source-scoped reconciliation around it.
      const previous=structuredClone(data);
      const result=applyCalendarEvents(safeSnapshot.events,{source:i.accountId,makeId:k=>{if(!ids.has(k))throw new Error('Agenda gewijzigd; probeer opnieuw.');return ids.get(k);},reconcileSource:!cfg.discover,scope:safeSnapshot.scope});
      const changed=!!(result.added||result.updated||result.removed||result.newCalendars||result.mappingChanged);
      if(changed&&save({sync:false})===false){data=previous;throw new Error('Opslaan mislukt; de import wordt opnieuw geprobeerd.');}
      const diagnostics=agendaImportDiagnostics(safeSnapshot.scope,i.accountId);
      const admitted=snapshot.events.filter(e=>safeSnapshot.scope.includes(core.nameKey(e.calendar))&&!data.excludedCalendars.some(c=>core.nameKey(c.name)===core.nameKey(e.calendar))).length;
      message='Apple Agenda ('+snapshot.from+' t/m '+snapshot.through+'): '+snapshot.events.length+' ontvangen, '+admitted+' binnen toegestane agenda’s; '+result.added+' toegevoegd, '+result.updated+' bijgewerkt, '+result.removed+' verwijderd, '+result.existing+' al bestaand.'+(snapshot.events.length===0?' De iPhone heeft geen afspraken meegestuurd. Controleer de zoekactie en datumperiode in Opdrachten.':'')+(changed?' Bevestigen in huishoudsync…':'');
      // Mark the snapshot processed only after a following clean household-sync round. Otherwise a
      // concurrent pull could overwrite the local import and prevent the retry that restores it.
      try{localStorage.setItem(key(i),JSON.stringify({...cfg,last:changed?null:row.captured_at,lastReport:message,lastDiagnostics:{...diagnostics,received:snapshot.events.length,admitted,existing:result.existing,existingVisible:result.existingVisible,existingAutomatic:result.existingAutomatic,added:result.added,updated:result.updated,removed:result.removed,at:new Date().toISOString()}}));}catch{}
      if(changed||current==='settings')render();
      return changed;
    }catch(error){message=error.message||'Apple Agenda-import mislukt';if(live()?.key===i.key&&current==='settings')render();return false;}
  }
  function approveDiscovery(form){
    const i=live(),cfg=i&&load(i),p=pendingDiscovery;
    if(!p||!cfg||p.key!==i.key||p.pairing!==cfg.pairing||busy)return;
    const values=new FormData(form),choices=p.names.map((name,index)=>({name,ignored:values.get('person-'+index)==='ignore',person:validCalendarPerson(values.get('person-'+index))}));
    if(choices.some(c=>!c.person&&!c.ignored)){toast('Kies voor iedere agenda een persoon.');return;}
    if(!confirm('Deze agenda’s en hun afspraken delen met je huishouden?'))return;
    const previous=data;let persisted=false;data={...data,calendars:data.calendars.map(c=>({...c}))};
    try{
      for(const choice of choices.filter(c=>!c.ignored)){const c=ensureCalendar(choice.name);if(!c)throw new Error('Agenda is uitgesloten.');if(!validCalendarPerson(c.person))c.person=choice.person;}
      if(save({sync:false})===false)throw new Error('Opslaan mislukt');persisted=true;
      localStorage.setItem(key(i),JSON.stringify({...cfg,allowed:[...new Set([...cfg.allowed,...choices.filter(c=>!c.ignored).map(c=>c.name)])],ignored:[...new Set([...(cfg.ignored||[]),...choices.filter(c=>c.ignored).map(c=>c.name)])]}));
      pendingDiscovery=null;message='Agenda’s bevestigd. Synchronisatie wordt gestart.';
    }catch(error){data=previous;if(persisted&&save({sync:false})===false)message='Herstel van lokale opslag mislukt; synchroniseer niet opnieuw voordat dit is opgelost.';else message=error.message;}
    render();
    if(!pendingDiscovery)void syncNow();
  }
  function enableDiscovery(){
    const i=live(),cfg=i&&load(i);if(!cfg||busy||cfg.discover)return;
    if(!confirm('Nieuwe agenda’s uit de bestaande iPhone-opdracht herkennen? Je bevestigt afzonderlijk welke agenda’s je deelt.'))return;
    try{localStorage.setItem(key(i),JSON.stringify({...cfg,discover:true,last:null}));message='Agendaherkenning ingeschakeld. De bestaande koppelcode blijft geldig.';render();void syncNow();}catch(error){message=error.message;render();}
  }
  async function syncNow(replay=false){
    const i=live();if(!i||busy||!window.SamenThuisAccountSync?.active())return;
    if(replay){const cfg=load(i);if(!cfg)return;try{localStorage.setItem(key(i),JSON.stringify({...cfg,last:null}));}catch(error){message=error.message;render();return;}}
    message='Synchronisatie gestart…';render();
    try{await window.SamenThuisAccountSync.sync({manual:true});}catch(error){if(live()?.key===i.key)message=error.message||'Synchronisatie mislukt';}
    if(live()?.key===i.key)render();
  }
  function diagnosticsMarkup(d){
    if(!d)return '';
    const range=d.firstDate&&d.lastDate?(d.firstDate===d.lastDate?d.firstDate:d.firstDate+' t/m '+d.lastDate):'geen lokale agendadatums';
    return '<details class="card" data-apple-agenda-diagnostics><summary>Diagnose laatste agenda-import</summary><p>Geen afspraakinhoud; alleen technische aantallen.</p><ul><li>Ontvangen: '+Number(d.received||0)+' · toegestaan: '+Number(d.admitted||0)+'</li><li>Toegevoegd: '+Number(d.added||0)+' · bijgewerkt: '+Number(d.updated||0)+' · verwijderd: '+Number(d.removed||0)+'</li><li>Al bestaand: '+Number(d.existing||0)+' · daarvan zichtbaar gekoppeld: '+Number(d.existingVisible||0)+' · automatisch gemarkeerd: '+Number(d.existingAutomatic||0)+'</li><li>Lokale planning: '+Number(d.planningTotal||0)+' totaal · '+Number(d.scopedItems||0)+' in gekoppelde agenda’s · '+Number(d.visibleItems||0)+' zichtbaar · '+Number(d.hiddenItems||0)+' verborgen</li><li>Lokale datumreeks gekoppelde agenda’s: '+esc(range)+'</li></ul></details>';
  }
  function restoreVisibleCalendars(){
    const i=live(),cfg=i&&load(i);
    if(!i||!cfg||busy)return;
    const allowed=new Set(cfg.allowed.map(core.nameKey));
    const hidden=data.calendars.filter(calendar=>allowed.has(core.nameKey(calendar.name))&&calendar.visible===false);
    if(!hidden.length){message='Alle gekoppelde agenda’s zijn al zichtbaar.';render();return;}
    const hiddenIds=new Set(hidden.map(calendar=>calendar.id)),previous=data;
    data={...data,calendars:data.calendars.map(calendar=>hiddenIds.has(calendar.id)?{...calendar,visible:true}:calendar)};
    if(save()===false){data=previous;message='De zichtbaarheid kon niet worden opgeslagen.';}
    else message=hidden.length+' gekoppelde agenda’s zichtbaar gemaakt. Je afspraken zijn niet gewijzigd.';
    render();
  }
  const baseRender=render;
  render=function(...args){
    const r=baseRender.apply(this,args);
    if(current!=='settings'||!live())return r;
    const i=live(),cfg=load(i),view=document.querySelector('#view');
    if(!view||view.querySelector('[data-apple-agenda-card]'))return r;
    const section=document.createElement('section');section.className='card settings-card';section.dataset.appleAgendaCard='';
    const choices=data.calendars.filter(c=>validCalendarPerson(c.person)).map(c=>'<label><input type="checkbox" name="agenda" value="'+esc(c.id)+'" '+(cfg?.allowed?.includes(c.name)?'checked':'')+'> '+esc(c.name)+'</label>').join('');
    section.innerHTML='<h2>Apple Agenda automatisch importeren</h2><p>Kies welke bestaande agenda’s je met je huishouden deelt. De afspraken worden verwerkt als dit gekoppelde apparaat online Samen Thuis opent.</p>'+
      '<form data-apple-agenda-form class="form-grid">'+(choices||'<p>Stel eerst een persoon in bij je agenda’s.</p>')+'<label><input type="checkbox" name="discover" '+(cfg?.discover?'checked':'')+'> Nieuwe agenda’s uit mijn iPhone-opdracht herkennen</label>'+
      '<button class="primary" type="submit" '+(busy?'disabled':'')+'>'+(cfg?'Opnieuw koppelen':'Koppelen')+'</button></form>'+
      (cfg&&!cfg.discover?'<button class="secondary" data-apple-enable>Agendaherkenning inschakelen zonder opnieuw koppelen</button>':'')+(cfg?'<button class="secondary" data-apple-sync '+(busy?'disabled':'')+'>Nu synchroniseren</button>':'')+(cfg&&Number(cfg.lastDiagnostics?.hiddenItems||0)>0?'<button class="secondary" data-apple-show-calendars>Toon gekoppelde agenda’s</button>':'')+'<button class="secondary" data-apple-revoke '+(busy?'disabled':'')+'>Koppeling intrekken</button>'+
      (cfg?'<p>Gekoppeld: '+esc(cfg.allowed.join(', '))+' · '+(cfg.last?'Laatst verwerkt: '+esc(new Date(cfg.last).toLocaleString('nl-NL')):'Nog geen import verwerkt')+'</p>':'')+
      (displayToken?'<label class="field">Koppelcode (eenmalig)<input readonly data-apple-token autocomplete="off"></label><button class="secondary" data-apple-copy>Kopieer code</button>':'')+
      (pendingDiscovery?.key===i.key&&pendingDiscovery.pairing===cfg?.pairing?'<form data-apple-discovery-form><h3>Nieuwe agenda’s bevestigen</h3>'+pendingDiscovery.names.map((name,index)=>'<label>'+esc(name)+'<select required name="person-'+index+'">'+calendarPersonOptions(data.calendars.find(c=>core.nameKey(c.name)===core.nameKey(name))?.person||inferCalendarPerson(name))+'<option value="ignore">Niet delen</option></select></label>').join('')+'<button type="submit" class="primary">Agenda’s bevestigen</button></form>':'')+'<p role="status">'+esc(message)+'</p>'+(cfg?diagnosticsMarkup(cfg.lastDiagnostics):'')+'<p class="muted">De handmatige agenda-import blijft beschikbaar. Aanpassingen gaan alleen van Apple naar Samen Thuis.</p>';
    if(displayToken)section.querySelector('[data-apple-token]').value=displayToken;
    view.append(section);return r;
  };
  document.addEventListener('submit',e=>{if(e.target.matches('[data-apple-discovery-form]')){e.preventDefault();approveDiscovery(e.target);return;}if(!e.target.matches('[data-apple-agenda-form]'))return;e.preventDefault();const form=new FormData(e.target);pair(form.getAll('agenda'),form.has('discover'));});
  document.addEventListener('click',e=>{
    if(e.target.closest('[data-apple-enable]'))enableDiscovery();
    if(e.target.closest('[data-apple-sync]'))syncNow(true);
    if(e.target.closest('[data-apple-show-calendars]'))restoreVisibleCalendars();
    if(e.target.closest('[data-apple-revoke]'))revoke();
    if(e.target.closest('[data-apple-copy]')&&displayToken)navigator.clipboard.writeText(displayToken).then(()=>toast('Code gekopieerd')).catch(()=>toast('Selecteer de code en kopieer handmatig.'));
  });
  window.SamenThuisAppleAgendaReceiver={receive};
})();
