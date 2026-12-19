// Device capability only permits submitting a snapshot to its paired encrypted inbox.
// Gateway JWT verification stays on. Modern publishable API key + independent pairing token.
// Docs: https://supabase.com/docs/guides/functions/auth-headers
const limit=192*1024;
const encoder=new TextEncoder();
const reply=(status:number,body:Record<string,unknown>)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
const b64=(buffer:ArrayBuffer|Uint8Array)=>{const a=new Uint8Array(buffer);let s='';for(let i=0;i<a.length;i+=8192)s+=String.fromCharCode(...a.subarray(i,i+8192));return btoa(s);};
// Hosted Supabase supplies named keys; local CLI also supports singular modern keys.
// An invalid named configuration never falls back to another credential.
function runtimeKey(variable:string,singular:string,prefix:string):string|null{
  try {
    const named=Deno.env.get(variable);
    const value=named===undefined?Deno.env.get(singular):JSON.parse(named)?.default;
    return typeof value==='string'&&value.startsWith(prefix)&&value.length>prefix.length?value:null;
  }catch{return null;}
}
async function readBounded(req:Request){
  if(Number(req.headers.get('content-length')||0)>limit||!req.body) throw new Error('size');
  const reader=req.body.getReader();const parts:Uint8Array[]=[];let length=0;
  while(true){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>limit){await reader.cancel();throw new Error('size');}parts.push(value);}
  const bytes=new Uint8Array(length);let offset=0;for(const part of parts){bytes.set(part,offset);offset+=part.length;}
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
}
Deno.serve(async(req:Request)=>{
  if(req.method!=='POST')return reply(405,{error:'POST required'});
  if(req.headers.has('origin'))return reply(403,{error:'Shortcuts only'});
  const token=req.headers.get('x-agenda-token')||'';
  if(!/^[a-f0-9]{64}$/.test(token))return reply(401,{error:'Invalid pairing'});
  try{
    const publishable=runtimeKey('SUPABASE_PUBLISHABLE_KEYS','SUPABASE_PUBLISHABLE_KEY','sb_publishable_');
    const key=runtimeKey('SUPABASE_SECRET_KEYS','SUPABASE_SECRET_KEY','sb_secret_');
    const base=Deno.env.get('SUPABASE_URL');
    if(!base||!publishable||!key)return reply(503,{error:'Unavailable'});
    // The public project key alone never authorizes an inbox write.
    if(req.headers.get('apikey')!==publishable)return reply(401,{error:'Invalid API key'});
    const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(token))),b=>b.toString(16).padStart(2,'0')).join('');
    const headers={apikey:key,'Content-Type':'application/json'};
    const url=base+'/rest/v1/apple_agenda_inbox?token_hash=eq.'+hash;
    const lookup=await fetch(url+'&select=pairing_id,public_key,captured_at,received_at',{headers});
    if(!lookup.ok)return reply(503,{error:'Unavailable'});
    const [row]=await lookup.json();
    if(!row)return reply(401,{error:'Invalid pairing'});
    if(row.received_at&&Date.now()-Date.parse(row.received_at)<60000)return reply(429,{error:'Retry after 60 seconds'});
    let body;
    try{body=await readBounded(req);}catch{return reply(400,{error:'Invalid or oversized snapshot'});}
    if(!body||body.version!==1||typeof body.from!=='string'||typeof body.through!=='string'||typeof body.text!=='string'||typeof body.calendars!=='string'||!Number.isInteger(body.count)||body.count<0||body.count>1500||typeof body.capturedAt!=='string')
      return reply(400,{error:'Invalid snapshot'});
    const stamp=Date.parse(body.capturedAt);
    if(!Number.isFinite(stamp)||Math.abs(Date.now()-stamp)>15*60000||(row.captured_at&&stamp<=Date.parse(row.captured_at))) return reply(409,{error:'Stale snapshot'});
    const captured=new Date(stamp).toISOString();
    const publicKey=await crypto.subtle.importKey('jwk',row.public_key,{name:'RSA-OAEP',hash:'SHA-256'},false,['encrypt']);
    const aes=await crypto.subtle.generateKey({name:'AES-GCM',length:256},true,['encrypt']);
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const plaintext=encoder.encode(JSON.stringify({version:1,from:body.from,through:body.through,calendars:body.calendars,count:body.count,text:body.text,capturedAt:captured}));
    const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encoder.encode(row.pairing_id)},aes,plaintext);
    const wrapped=await crypto.subtle.encrypt({name:'RSA-OAEP'},publicKey,await crypto.subtle.exportKey('raw',aes));
    const condition='&pairing_id=eq.'+row.pairing_id+'&captured_at='+ (row.captured_at?'eq.'+encodeURIComponent(row.captured_at):'is.null');
    const saved=await fetch(url+condition+'&select=pairing_id',{method:'PATCH',headers:{...headers,Prefer:'return=representation'},body:JSON.stringify({envelope:{iv:b64(iv),key:b64(wrapped),data:b64(encrypted)},captured_at:captured,received_at:new Date().toISOString()})});
    // PATCH cannot read envelope with the relay's column grants. Use explicit returned pairing_id.
    if(!saved.ok)return reply(503,{error:'Unavailable'});
    const rows=await saved.json();
    if(rows.length!==1)return reply(409,{error:'Pairing changed; retry'});
    return reply(200,{accepted:true});
  }catch{return reply(503,{error:'Unavailable'});}
});
