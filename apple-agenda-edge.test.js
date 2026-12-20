const test=require('node:test'),assert=require('node:assert/strict');
const path=require('node:path');
test('relay: scoped token, rate limit, stale snapshot, encrypted payload and rotation race',async()=>{
 const originalFetch=global.fetch, originalDeno=global.Deno;
 let handler, row, patched, failRace=false, lookupCount=0;
 const publishable='sb_publishable_test-project', secret='sb_secret_test-server-only';
 const runtime={SUPABASE_URL:'https://example.test',SUPABASE_PUBLISHABLE_KEYS:JSON.stringify({default:publishable}),SUPABASE_SECRET_KEYS:JSON.stringify({default:secret})};
 const token='a'.repeat(64), pairing='00000000-0000-4000-8000-000000000091';
 const hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))).toString('hex');
 const rsa=await crypto.subtle.generateKey({name:'RSA-OAEP',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['encrypt','decrypt']);
 const public_key=await crypto.subtle.exportKey('jwk',rsa.publicKey);
 row={pairing_id:pairing,public_key,captured_at:null,received_at:null};
 global.Deno={env:{get:k=>runtime[k]},serve:f=>{handler=f;}};
 global.fetch=async(url,options)=>{
   assert.equal(options.headers.apikey,secret);assert.equal(options.headers.Authorization,undefined);
   if(options.method==='POST'){
     assert.match(url,/\/rest\/v1\/rpc\/store_apple_agenda_snapshot$/);
     patched=JSON.parse(options.body);
     assert.equal(patched.p_token_hash,hash);
     assert.equal(patched.p_pairing,pairing);
     assert.equal(patched.p_previous_stamp,null);
     assert.ok(!Number.isNaN(Date.parse(patched.p_stamp)));
     return Response.json(!failRace);
   }
   assert.match(url,/\/rest\/v1\/apple_agenda_inbox\?/);
   lookupCount++;
   return Response.json(url.includes('token_hash=eq.'+hash)?[row]:[]);
 };
 try{
   await import(path.join(__dirname,'supabase/functions/apple-agenda/index.ts'));
   const stamp=new Date().toISOString();
   const body={version:1,calendars:'Samen',from:'2026-12-18',through:'2027-01-18',count:1,text:'Samen | 2026-12-18 | 09:00 | Test',capturedAt:stamp};
   const req=(t=token,b=body,headers={})=>new Request('https://example.test/functions/v1/apple-agenda',{method:'POST',headers:{'x-agenda-token':t,apikey:publishable,'content-type':'application/json',...headers},body:JSON.stringify(b)});
   assert.equal((await handler(req(''))).status,401);assert.equal(lookupCount,0);
   assert.equal((await handler(req(token,body,{apikey:''}))).status,401);
   assert.equal((await handler(req(token,body,{apikey:'sb_publishable_other-project'}))).status,401);
   assert.equal((await handler(req(token,body,{apikey:secret}))).status,401);
   assert.equal((await handler(req(token,body,{apikey:'legacy-anon-jwt'}))).status,401);
   assert.equal(lookupCount,0);
   const config=runtime.SUPABASE_SECRET_KEYS;
   runtime.SUPABASE_SECRET_KEY=secret;
   runtime.SUPABASE_SECRET_KEYS='not-json';
   assert.equal((await handler(req())).status,503);assert.equal(lookupCount,0);
   runtime.SUPABASE_SECRET_KEYS=config;
   delete runtime.SUPABASE_SECRET_KEY;
   const pubConfig=runtime.SUPABASE_PUBLISHABLE_KEYS;
   delete runtime.SUPABASE_PUBLISHABLE_KEYS;
   assert.equal((await handler(req())).status,503);assert.equal(lookupCount,0);
   runtime.SUPABASE_PUBLISHABLE_KEYS=pubConfig;
   // CLI single-key layout: modern keys only. Never accept legacy JWTs.
   delete runtime.SUPABASE_SECRET_KEYS;
   delete runtime.SUPABASE_PUBLISHABLE_KEYS;
   runtime.SUPABASE_SECRET_KEY='legacy-service-role-jwt';
   runtime.SUPABASE_PUBLISHABLE_KEY=publishable;
   assert.equal((await handler(req())).status,503);assert.equal(lookupCount,0);
   runtime.SUPABASE_SECRET_KEY=secret;
   runtime.SUPABASE_PUBLISHABLE_KEY='legacy-anon-jwt';
   assert.equal((await handler(req())).status,503);assert.equal(lookupCount,0);
   runtime.SUPABASE_PUBLISHABLE_KEY=publishable;
   assert.equal((await handler(req())).status,200);
   runtime.SUPABASE_PUBLISHABLE_KEYS=pubConfig;
   runtime.SUPABASE_SECRET_KEYS=config;
   delete runtime.SUPABASE_SECRET_KEY;
   delete runtime.SUPABASE_PUBLISHABLE_KEY;
   assert.equal((await handler(req('b'.repeat(64)))).status,401);
   assert.equal((await handler(req(token,body,{origin:'https://example.test'}))).status,403);
   assert.equal((await handler(req(token,{...body,count:'1'}))).status,400);
   row.received_at=stamp;assert.equal((await handler(req())).status,429);row.received_at=null;
   assert.equal((await handler(req(token,{...body,capturedAt:'2000-01-01T00:00:00Z'}))).status,409);
   assert.equal((await handler(req())).status,200);
   assert.ok(!JSON.stringify(patched).includes('Samen |'));
   const env=patched.p_envelope, decode=s=>Buffer.from(s,'base64');
   const raw=await crypto.subtle.decrypt({name:'RSA-OAEP'},rsa.privateKey,decode(env.key));
   const aes=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['decrypt']);
   const decrypted=await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(env.iv),additionalData:new TextEncoder().encode(pairing)},aes,decode(env.data));
   assert.deepEqual(JSON.parse(new TextDecoder().decode(decrypted)),body);
   failRace=true;assert.equal((await handler(req())).status,409);
 }finally{global.fetch=originalFetch;global.Deno=originalDeno;}
});
