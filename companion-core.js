(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CompanionCore = api;
})(globalThis, function () {
  'use strict';

  const encoder = new TextEncoder();
  const scopes = Object.freeze(['planning', 'groceries', 'chores', 'meals', 'stock']);

  function base64url(bytes) {
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  async function createCredential() {
    const credential = base64url(crypto.getRandomValues(new Uint8Array(32)));
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(credential)));
    const credentialHash = Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('');
    return { credential, credentialHash };
  }

  async function importPublicKey(key) {
    if (key?.kty !== 'RSA' || key.e !== 'AQAB' || !/^[A-Za-z0-9_-]{512}$/.test(key.n)) {
      throw new TypeError('Ongeldige Companion-sleutel');
    }
    const imported = await crypto.subtle.importKey('jwk', {
      kty: key.kty, n: key.n, e: key.e
    }, { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['wrapKey']);
    if (imported.algorithm.modulusLength !== 3072) throw new TypeError('Ongeldige sleutellengte');
    return imported;
  }

  function project(source, selection, dates, occursOn, isDone) {
    const planning = new Set(selection.planning);
    const stock = new Set(selection.stock);
    const included = new Set(dates);
    const text = value => typeof value === 'string' ? value : '';
    const rows = key => Array.isArray(source[key]) ? source[key].filter(Boolean) : [];
    return {
      planning: rows('planning').filter(row => planning.has(row.id) && included.has(row.date))
        .map(row => ({ id: text(row.id), title: text(row.title), date: row.date,
          time: text(row.time), endTime: text(row.endTime) })),
      groceries: rows('groceries').map(row => ({
        id: text(row.id), label: text(row.title), checked: row.done === true
      })),
      chores: dates.flatMap(date => rows('chores').filter(row => occursOn(row, date))
        .map(row => ({ id: text(row.id), date, status: isDone(row, date) ? 'done' : 'open' }))),
      meals: rows('meals').filter(row => included.has(row.date))
        .map(row => ({ date: row.date, title: text(row.title), type: text(row.type) })),
      stock: rows('stock').filter(row => stock.has(row.id) && Number.isFinite(Number(row.amount)))
        .map(row => ({ id: text(row.id), label: text(row.title),
          amount: Number(row.amount), unit: text(row.unit) }))
    };
  }

  async function encryptSnapshot(device, sections, generatedAt = new Date().toISOString()) {
    const revision = device.revision + 1;
    if (!Number.isSafeInteger(revision) || revision < 1 ||
        !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(device.id)) {
      throw new TypeError('Ongeldig apparaat of revisie');
    }
    const publicKey = await importPublicKey(device.public_key);
    const payload = {};
    for (const scope of scopes) {
      if (device.scopes.includes(scope) && Array.isArray(sections[scope])) {
        payload[scope] = sections[scope];
      }
    }
    const plaintext = encoder.encode(JSON.stringify({ generatedAt, sections: payload }));
    if (plaintext.byteLength > 390000) throw new RangeError('Companion-snapshot is te groot');

    const aes = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt']);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const additionalData = encoder.encode(`samen-thuis-companion:v1:${device.id}:${revision}`);
    const [key, ciphertext] = await Promise.all([
      crypto.subtle.wrapKey('raw', aes, publicKey, 'RSA-OAEP'),
      crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData }, aes, plaintext)
    ]);
    return { v: 1, iv: base64url(iv), key: base64url(new Uint8Array(key)),
      ciphertext: base64url(new Uint8Array(ciphertext)) };
  }

  return { scopes, createCredential, importPublicKey, project, encryptSnapshot };
});
