// Format 4 (sealed files): nothing readable without the secret, everything still opens.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as E from '../core/vault-engine.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const te = new TextEncoder();
const PLAIN = te.encode('Contenuto segreto del file di prova: caffè, 東京, 🔐\n');
const NAME = 'bilancio-riservato-2026.pdf';
const PW = 'Una-password-lunga-2026!';
const meta = { name: NAME, type: 'application/pdf' };

/** Every human-readable trace that must not appear in a sealed file. */
function assertNothingReadable(bytes, extra = []) {
  const latin = Buffer.from(bytes).toString('latin1');
  for (const needle of [NAME, 'bilancio', 'application/pdf', '{"file', 'fileName', 'mimeType', 'createdAt', 'expiresAt', 'maxOpens', 'ownerUid', 'vault-semplice', ...extra]) {
    assert.ok(!latin.includes(needle), `found "${needle}" in the file`);
  }
}

test('padme: never smaller, at most +12%, a fixed point', () => {
  for (const n of [0, 1, 2, 3, 7, 8, 9, 100, 255, 256, 4097, 65537, 1e6, 123456789, 1073741824]) {
    const p = E.padme(n);
    assert.ok(p >= n && p <= Math.max(n + 1, n * 1.12 + 1), `${n} -> ${p}`);
    assert.equal(E.padme(p), p);
  }
});

test('password vault format 4: opens, shows nothing, hides the exact size', async () => {
  const { vault, meta: m } = await E.encryptPasswordVaultWithMeta(PLAIN, meta, PW, { securityLevel: 'standard', maxOpens: 3, ownerUid: 'utente-123', id: 'id-visibile-no' });
  assert.ok(vault instanceof Uint8Array);
  assert.equal(new TextDecoder().decode(vault.subarray(0, 8)), 'VSVLT4PW');
  assertNothingReadable(vault, ['utente-123', 'id-visibile-no', 'standard']);
  assert.equal(m.fileName, NAME);
  const info = E.inspectPasswordVault(vault);
  assert.equal(info.version, 4); assert.equal(info.meta, null);
  assert.deepEqual(E.detect(vault), { kind: 'password', version: 4 });
  const r = await E.decryptPasswordVault(vault, PW);
  assert.deepEqual(r.bytes, PLAIN);
  assert.equal(r.meta.fileName, NAME); assert.equal(r.meta.maxOpens, 3); assert.equal(r.meta.ownerUid, 'utente-123'); assert.equal(r.version, 4);
  // ciphertext length = padme(4 + metadata + content) + 16, not the content length
  const sizes = new Set();
  for (const n of [100, 101, 102, 103]) sizes.add((await E.encryptPasswordVault(new Uint8Array(n), meta, PW, { id: 'x' })).length);
  assert.ok(sizes.size < 4, 'different sizes give the same file length');
});

test('password vault format 4: wrong password, any changed byte, limits', async () => {
  const vault = await E.encryptPasswordVault(PLAIN, meta, PW, { maxOpens: 2, id: 'conta-1' });
  await assert.rejects(E.decryptPasswordVault(vault, 'sbagliata'), { code: 'auth' });
  for (const i of [0 + 8, 12, 20, 35, 50, vault.length - 1]) {
    const bad = vault.slice(); bad[i] ^= 1;
    await assert.rejects(E.decryptPasswordVault(bad, PW), (e) => ['auth', 'invalid'].includes(e.code), `byte ${i}`);
  }
  await assert.rejects(E.decryptPasswordVault(vault, PW, { usedOpensById: { 'conta-1': 2 } }), { code: 'maxOpens' });
  await E.decryptPasswordVault(vault, PW, { usedOpensById: { 'conta-1': 1 } });
  const expiring = await E.encryptPasswordVault(PLAIN, meta, PW, { expiresAt: new Date(Date.now() + 60000).toISOString() });
  await assert.rejects(E.decryptPasswordVault(expiring, PW, { now: new Date(Date.now() + 120000) }), { code: 'expired' });
  // a format 4 file has no counter to rewrite
  assert.deepEqual(E.withOpenCount(vault, 5), vault);
});

test('text armor: a format 4 vault pasted as base64 still opens', async () => {
  const vault = await E.encryptPasswordVault(PLAIN, meta, PW);
  const armored = E.b64(vault).replace(/.{1,76}/g, '$&\n');
  assert.deepEqual(E.dearmor(armored), vault);
  assert.deepEqual((await E.openAny(armored, { password: PW })).bytes, PLAIN);
  assert.deepEqual((await E.openAny(te.encode(armored), { password: PW })).bytes, PLAIN);
  assert.equal(E.dearmor('{"format":"vault-semplice"}'), null);
});

test('post-quantum format 4: no recipient id, name or size; wrong key is told apart from wrong password', async () => {
  const keys = await E.createKeyFiles(PW);
  const other = await E.createKeyFiles(PW);
  const vault = await E.encryptForPublicKey(PLAIN, { fileName: NAME, mimeType: 'application/pdf' }, keys.publicKeyText);
  assert.equal(new TextDecoder().decode(vault.subarray(0, 8)), 'VSVLT4PQ');
  assertNothingReadable(vault, [keys.keyId, JSON.parse(keys.publicKeyText).keyId]);
  assert.deepEqual(E.detect(vault), { kind: 'post-quantum', version: 4 });
  const info = E.inspectPostQuantum(vault);
  assert.equal(info.version, 4); assert.equal(info.fileName, null); assert.equal(info.recipientKeyId, null);
  const r = await E.openPostQuantum(vault, keys.privateKeyText, PW);
  assert.deepEqual(r.bytes, PLAIN); assert.equal(r.meta.fileName, NAME);
  await assert.rejects(E.openPostQuantum(vault, keys.privateKeyText, 'password-sbagliata'), { code: 'unlock' });
  await assert.rejects(E.openPostQuantum(vault, other.privateKeyText, PW), { code: 'keyMismatch' });
  for (const i of [3, 100, 1600, 1650, 1700, vault.length - 1]) {
    const bad = vault.slice(); bad[i] ^= 1;
    await assert.rejects(E.openPostQuantum(bad, keys.privateKeyText, PW), (e) => ['unlock', 'keyMismatch', 'invalid', 'unsupported'].includes(e.code), `byte ${i}`);
  }
  // an old ML-KEM-768 public key still gets a file its owner's old apps can open
  const old = fs.readFileSync(path.join(ROOT, 'tests/vectors/k768.vspub'), 'utf8');
  const v2 = await E.encryptForPublicKey(PLAIN, { fileName: 'a.txt' }, old);
  assert.equal(new TextDecoder().decode(v2.subarray(0, 8)), 'VSVLT2PQ');
});

test('Core Lock 3: only magic and random id visible, opaque recovery document', async () => {
  const cl = await E.coreLockEncrypt(PLAIN, { fileName: NAME, mimeType: 'application/pdf' }, PW, { layerCount: 6 });
  assert.equal(new TextDecoder().decode(cl.container.subarray(0, 9)), 'VSCORELK3');
  assertNothingReadable(cl.container);
  for (const needle of [NAME, 'layerCount', 'fileName', 'createdAt', '{', 'LAYER']) assert.ok(!cl.recap.includes(needle), `recap shows "${needle}"`);
  assert.ok(cl.recap.includes(E.RECAP3_BEGIN));
  assert.equal(E.recapNeedsPassword(cl.recap), true);
  assert.deepEqual(E.detect(cl.container), { kind: 'core-lock', version: 3 });
  assert.deepEqual(E.detect(te.encode(cl.recap)), { kind: 'core-recap', version: 3 });
  const r = await E.coreLockDecrypt(cl.container, cl.recap, PW);
  assert.deepEqual(r.bytes, PLAIN); assert.equal(r.fileName, NAME); assert.equal(r.meta.layerCount, 6);
  await assert.rejects(E.coreLockDecrypt(cl.container, cl.recap, 'password-sbagliata'), { code: 'recapPassword' });
  const other = await E.coreLockEncrypt(PLAIN, meta, PW, { layerCount: 2 });
  await assert.rejects(E.coreLockDecrypt(cl.container, other.recap, PW), { code: 'recapMismatch' });
  const bad = cl.container.slice(); bad[bad.length - 5] ^= 1;
  await assert.rejects(E.coreLockDecrypt(bad, cl.recap, PW), { code: 'unlock' });
  // the old Core Lock 2 document does not fit a Core Lock 3 vault, and the other way round
  const cl2 = fs.readFileSync(path.join(ROOT, 'tests/vectors/cl2.vsrecap'), 'utf8');
  await assert.rejects(E.coreLockDecrypt(cl.container, cl2, PW), { code: 'recapMismatch' });
  await assert.rejects(E.coreLockDecrypt(fs.readFileSync(path.join(ROOT, 'tests/vectors/cl2.vault')), cl.recap, PW), { code: 'recapMismatch' });
});

test('every older sample still opens with the format 4 engine', async () => {
  const dir = path.join(ROOT, 'tests/vectors');
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
  for (const e of manifest.entries) {
    const bytes = new Uint8Array(fs.readFileSync(path.join(dir, e.file)));
    const secrets = { password: e.password, keyPassword: e.password, recapPassword: e.password };
    if (e.privateKey) secrets.privateKeyText = fs.readFileSync(path.join(dir, e.privateKey), 'utf8');
    if (e.recap) secrets.recapText = fs.readFileSync(path.join(dir, e.recap), 'utf8');
    const r = await E.openAny(bytes, secrets);
    assert.equal(Buffer.from(r.bytes).toString('base64'), manifest.plaintextBase64, e.file);
  }
});

test('new writer policy rejects short/non-string password, invalid levels, counts and input types',async()=>{
  for(const pw of ['x',null,123456789012])await assert.rejects(E.encryptPasswordVault(PLAIN,meta,pw),{code:'weakPassword'});
  for(const level of ['foo','__proto__',''])await assert.rejects(E.encryptPasswordVault(PLAIN,meta,PW,{securityLevel:level}),{code:'invalid'});
  await assert.rejects(E.encryptPasswordVault(PLAIN,meta,PW,{securityLevel:'standard',level:'alta'}),{code:'invalid'});
  for(const n of [-1,1.2,NaN,Number.MAX_SAFE_INTEGER+1,'abc'])await assert.rejects(E.encryptPasswordVault(PLAIN,meta,PW,{maxOpens:n}),{code:'invalid'});
  await assert.rejects(E.encryptPasswordVault(1e12,meta,PW),{code:'invalid'});
  const selected = await E.encryptPasswordVault(PLAIN,meta,PW,{level:'alta'});
  assert.equal(E.inspectPasswordVault(selected).argon2.iterations,6);
});

test('V4 id counters ignore inherited values and reject invalid time or count',async()=>{
  const v=await E.encryptPasswordVault(PLAIN,meta,PW,{maxOpens:1,id:'test-id'});
  const inherited=Object.create({'test-id':100});
  assert.deepEqual((await E.decryptPasswordVault(v,PW,{usedOpensById:inherited})).bytes,PLAIN);
  await assert.rejects(E.decryptPasswordVault(v,PW,{usedOpensById:{'test-id':1}}),{code:'maxOpens'});
  await assert.rejects(E.decryptPasswordVault(v,PW,{usedOpens:-1}),{code:'invalid'});
  const expired=await E.encryptPasswordVault(PLAIN,meta,PW,{expiresAt:'2030-01-01T00:00:00Z'});
  await assert.rejects(E.openAny(expired,{password:PW,now:new Date('2031-01-01')}),{code:'expired'});
  await assert.rejects(E.openAny(expired,{password:PW,now:new Date(NaN)}),{code:'invalid'});
});

test('armor byte representation and derived max limits are consistent',async()=>{
  const v=await E.encryptPasswordVault(PLAIN,meta,PW);
  const armored=te.encode(E.b64(v));
  assert.deepEqual(E.withOpenCount(armored,1),armored);
  assert.deepEqual((await E.decryptPasswordVault(armored,PW)).bytes,PLAIN);
  assert.ok(E.MAX_SEALED_PAYLOAD>=E.MAX_FILE+16384+4);
  assert.ok(E.MAX_SEALED_CONTAINER>E.MAX_SEALED_PAYLOAD);
  assert.throws(()=>E.padme(Number.MAX_SAFE_INTEGER),RangeError);
});

test('low-level private-key writers reject weak password and mismatched pair',async()=>{
  for(const alg of [E.ALG_HYBRID,E.ALG_MLKEM768]){
    const pair=await E.generateKeyPair(alg);
    try {
      await assert.rejects(E.protectPrivateKey(pair,'x'),{code:'weakPassword'});
      await assert.rejects(E.protectPrivateKey({...pair,keyId:'wrong'},PW),{code:'badPrivateKey'});
    } finally { E.wipe(pair.secretKey,pair.x25519SecretKey); }
  }
});

test('Core Lock explicit invalid layer count is rejected rather than randomizing',async()=>{
 for(const layerCount of [0,1001,1.5,'1']){
   await assert.rejects(E.coreLockEncrypt(PLAIN,meta,PW,{layerCount}),{code:'invalid'});
   await assert.rejects(E.coreLockEncryptV2(PLAIN,meta,PW,{layerCount}),{code:'invalid'});
 }
 assert.throws(()=>E.parseRecapLines('LAYER 0 (MASTER) | AES-256-GCM | key=abc | key=def'),{code:'invalid'});
 assert.throws(()=>E.parseRecapLines('LAYER 0 (MASTER) | AES-256-GCM | index=1'),{code:'invalid'});
});

test('NFC hybrid key unlock accepts equivalent Unicode and intentional outer-space tolerance',async()=>{
 const pw='café-long-test-password';
 const k=await E.createKeyFiles(pw.normalize('NFD'));
 const v=await E.encryptForPublicKey(PLAIN,meta,k.publicKeyText);
 const unlocked=await E.unlockPrivateKey(k.privateKeyText,'  '+pw.normalize('NFD')+'  ');
 try {
  assert.deepEqual((await E.decryptPostQuantum(v,unlocked)).bytes,PLAIN);
  assert.deepEqual((await E.decryptPostQuantum(v,unlocked)).bytes,PLAIN);
 } finally {E.wipe(unlocked.secretKey,unlocked.x25519SecretKey);}
});
