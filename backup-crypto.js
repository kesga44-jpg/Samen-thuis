(function(root){
'use strict';
const enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true});
const rounds=600000;
const b64=a=>{let s='';for(let i=0;i<a.length;i+=8192)s+=String.fromCharCode(...a.subarray(i,i+8192));return btoa(s);};
const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function key(password,salt,usage){
 if(typeof password!=='string'||password.length<12)throw Error('Gebruik minimaal 12 tekens.');
 const material=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:rounds},material,{name:'AES-GCM',length:256},false,[usage]);
}
async function encrypt(text,password){
 const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
 const k=await key(password,salt,'encrypt');
 const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode('SamenThuisBackup:1')},k,enc.encode(text));
 return JSON.stringify({format:'SamenThuisBackup',version:1,kdf:'PBKDF2-SHA256',iterations:rounds,salt:b64(salt),iv:b64(iv),ciphertext:b64(new Uint8Array(ciphertext))});
}
async function decrypt(text,password){
 if(typeof text!=='string'||text.length>30*1024*1024)throw Error('Ongeldig bestand.');
 const o=JSON.parse(text);
 if(o?.format!=='SamenThuisBackup'||o.version!==1||o.kdf!=='PBKDF2-SHA256'||o.iterations!==rounds||typeof o.salt!=='string'||typeof o.iv!=='string'||typeof o.ciphertext!=='string')throw Error('Onbekend formaat.');
 const salt=bytes(o.salt),iv=bytes(o.iv),ciphertext=bytes(o.ciphertext);
 if(salt.length!==16||iv.length!==12||ciphertext.length<16)throw Error('Ongeldig bestand.');
 const k=await key(password,salt,'decrypt');
 return dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:enc.encode('SamenThuisBackup:1')},k,ciphertext));
}
const api={encrypt,decrypt};
root.SamenThuisBackupCrypto=api;
if(typeof module==='object'&&module.exports)module.exports=api;
})(globalThis);
