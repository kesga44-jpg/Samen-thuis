const test=require('node:test'),assert=require('node:assert/strict');
if(!globalThis.crypto)globalThis.crypto=require('node:crypto').webcrypto;
const B=require('./backup-crypto.js');
test('encrypted backup roundtrip and random salt/IV',async()=>{
 const p='test-password-long',plain=JSON.stringify({planning:[{title:'Privé afspraak'}]});
 const a=await B.encrypt(plain,p),b=await B.encrypt(plain,p);
 assert.notEqual(a,b);assert.ok(!a.includes('Privé afspraak'));
 assert.equal(await B.decrypt(a,p),plain);
 await assert.rejects(B.decrypt(a,'wrong-password-long'));
 const tampered=JSON.parse(a);const raw=Buffer.from(tampered.ciphertext,'base64');raw[0]^=1;tampered.ciphertext=raw.toString('base64');
 await assert.rejects(B.decrypt(JSON.stringify(tampered),p));
});
test('reject unsupported format and weak password',async()=>{
 await assert.rejects(B.encrypt('{}','short'));
 await assert.rejects(B.decrypt('{}','test-password-long'));
});
