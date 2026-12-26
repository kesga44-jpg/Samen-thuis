const { test } = require('node:test');
const assert = require('node:assert/strict');
const { webcrypto, createHash } = require('node:crypto');
const core = require('./companion-core');

test('exports only explicitly chosen agenda and stock items and removes private fields', () => {
  const date = '2026-12-26';
  const event = { id: 'public', title: 'Samen koken', date, notes: 'Privé' };
  const stock = { id: 'share', title: 'Rijst', amount: '2', unit: 'pakken', location: 'Privé' };
  const output = core.project({
    planning: [event, { ...event, id: 'private' }],
    stock: [stock, { ...stock, id: 'private' }],
    chores: [{ id: 'chore', notes: 'Privé' }],
    groceries: [{ id: 'g', title: 'Appels', done: true, price: 99 }],
    meals: [{ title: 'Soep', date, type: 'Avondeten', note: 'Privé' }],
    budget: [{ amount: 123 }]
  }, { planning: ['public'], stock: ['share'] }, [date], () => true, () => false);
  assert.deepEqual(output, {
    planning: [{ id: 'public', title: 'Samen koken', date, time: '', endTime: '' }],
    stock: [{ id: 'share', label: 'Rijst', amount: 2, unit: 'pakken' }],
    chores: [{ id: 'chore', date, status: 'open' }],
    groceries: [{ id: 'g', label: 'Appels', checked: true }],
    meals: [{ date, title: 'Soep', type: 'Avondeten' }]
  });
});

test('device credential is random and its hash matches what the database checks', async () => {
  const { credential, credentialHash } = await core.createCredential();
  assert.match(credential, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(credentialHash, createHash('sha256').update(credential).digest('hex'));
  assert.notEqual(credential, (await core.createCredential()).credential);
});

test('snapshot decrypts only with the intended device context and includes only granted scopes', async () => {
  const id = '00000000-0000-4000-8000-000000000001';
  const pair = await webcrypto.subtle.generateKey({
    name: 'RSA-OAEP', modulusLength: 3072, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256'
  }, true, ['wrapKey', 'decrypt']);
  const public_key = await webcrypto.subtle.exportKey('jwk', pair.publicKey);
  const device = { id, revision: 3, public_key, scopes: ['groceries'] };
  const generatedAt = '2026-12-26T14:00:00.000Z';
  const groceries = [{ id: 'g', label: 'Appels', checked: false }];
  const envelope = await core.encryptSnapshot(device, { groceries, stock: [{ label: 'Privé' }] }, generatedAt);
  const decode = value => Buffer.from(value, 'base64url');
  const raw = await webcrypto.subtle.decrypt('RSA-OAEP', pair.privateKey, decode(envelope.key));
  const aes = await webcrypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
  const decrypt = (deviceId, revision) => webcrypto.subtle.decrypt({
    name: 'AES-GCM', iv: decode(envelope.iv),
    additionalData: Buffer.from(`samen-thuis-companion:v1:${deviceId}:${revision}`)
  }, aes, decode(envelope.ciphertext));
  assert.deepEqual(JSON.parse(Buffer.from(await decrypt(id, 4))), { generatedAt, sections: { groceries } });
  await assert.rejects(decrypt(id, 3));
  await assert.rejects(decrypt('00000000-0000-4000-8000-000000000002', 4));
});
