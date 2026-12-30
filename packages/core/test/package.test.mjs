// Checks the package as it is published: exports, round trips, shared vectors and the license check.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as core from '../index.mjs';

const vectorsDir = new URL('../../../tests/vectors/', import.meta.url);

test('exports the engine, Vault QR, the license check and the package info', () => {
  for (const name of ['encryptPasswordVault', 'decryptPasswordVault', 'createKeyFiles', 'encryptForPublicKey', 'openPostQuantum', 'coreLockEncrypt', 'coreLockDecrypt', 'detect', 'openAny', 'verifyLicense']) {
    assert.equal(typeof core[name], 'function', name);
  }
  assert.equal(typeof core.VaultQr.seal, 'function');
  assert.equal(core.PACKAGE_INFO.name, '@vaultsemplice/core');
  assert.equal(core.PACKAGE_INFO.version, JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version);
  assert.equal(core.LICENSE_PUBLIC_KEYS[0].alg, 'Ed25519');
});

test('password vault round trip, wrong password refused', async () => {
  const data = new TextEncoder().encode('package test');
  const vault = await core.encryptPasswordVault(data, { name: 'a.txt', type: 'text/plain' }, 'a long test password');
  assert.deepEqual(core.detect(vault), { kind: 'password', version: 4 });
  const opened = await core.openAny(vault, { password: 'a long test password' });
  assert.equal(new TextDecoder().decode(opened.bytes), 'package test');
  assert.equal(opened.fileName, 'a.txt');
  await assert.rejects(core.decryptPasswordVault(vault, 'wrong password!!'), (e) => e.code === 'auth');
});

test('post-quantum round trip', async () => {
  const keys = await core.createKeyFiles('password of the private key');
  const vault = await core.encryptForPublicKey(new Uint8Array([1, 2, 3]), { fileName: 'b.bin' }, keys.publicKeyText);
  const opened = await core.openPostQuantum(vault, keys.privateKeyText, 'password of the private key');
  assert.deepEqual([...opened.bytes], [1, 2, 3]);
});

test('opens every shared password sample made by the apps (formats 1 to 4)', async () => {
  const manifest = JSON.parse(readFileSync(new URL('manifest.json', vectorsDir), 'utf8'));
  const expected = Buffer.from(manifest.plaintextBase64, 'base64');
  const samples = manifest.entries.filter((e) => e.kind === 'password' && e.password);
  assert.ok(samples.some((e) => e.version === 4));
  for (const e of samples) {
    const opened = await core.openAny(readFileSync(new URL(e.file, vectorsDir)), { password: e.password });
    assert.equal(Buffer.compare(Buffer.from(opened.bytes), expected), 0, e.file);
  }
});

test('Vault QR round trip', async () => {
  const code = await core.VaultQr.seal('https://example.com', 'password of the code');
  assert.equal(await core.VaultQr.open(core.VaultQr.link(code), 'password of the code'), 'https://example.com');
});

test('license check: a key signed with a test key, then altered, expired and unknown', async () => {
  const subtle = globalThis.crypto.subtle;
  const pair = await subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const x = (await subtle.exportKey('jwk', pair.publicKey)).x;
  const b64url = (b) => Buffer.from(b).toString('base64url');
  const payload = { v: 1, kid: 'test', id: 'VSL-2026-TESTTEST', licensee: 'Test S.r.l.', country: 'IT', plan: 'small', products: ['core'], start: '2026-01-01', end: '2026-12-31', issued: '2026-01-01' };
  const data = b64url(Buffer.from(JSON.stringify(payload)));
  const sig = b64url(new Uint8Array(await subtle.sign({ name: 'Ed25519' }, pair.privateKey, new TextEncoder().encode(`VSL1.${data}`))));
  const key = `VSL1.${data}.${sig}`;
  const publicKeys = [{ kid: 'test', x }];
  let r = await core.verifyLicense(key.replace(/(.{40})/g, '$1\n'), { publicKeys, today: '2026-06-01' });
  assert.equal(r.valid, true); assert.equal(r.license.licensee, 'Test S.r.l.');
  r = await core.verifyLicense(key, { publicKeys, today: '2027-01-01' });
  assert.equal(r.valid, false); assert.equal(r.reason, 'expired');
  const altered = `VSL1.${b64url(Buffer.from(JSON.stringify({ ...payload, plan: 'enterprise' })))}.${sig}`;
  r = await core.verifyLicense(altered, { publicKeys, today: '2026-06-01' });
  assert.equal(r.reason, 'signature');
  r = await core.verifyLicense(key); // with the real public keys: test key unknown
  assert.equal(r.reason, 'unknown_key');
  assert.equal((await core.verifyLicense('not a key')).reason, 'format');
});

test('package exports hardening bounds and applies policy through public APIs',async()=>{
 assert.equal(core.MIN_NEW_PASSWORD,10);
 assert.ok(core.MAX_SEALED_CONTAINER>core.MAX_FILE);
 assert.equal(core.VaultQr.MAX_CODE_BYTES,2063);
 await assert.rejects(core.encryptPasswordVault(new Uint8Array(1),{name:'a'},'x'),{code:'weakPassword'});
 const sealed=await core.encryptPasswordVault(new Uint8Array(1),{name:'a'},'test long passphrase',{expiresAt:'2030-01-01T00:00:00Z'});
 await assert.rejects(core.openAny(sealed,{password:'test long passphrase',now:new Date('2031-01-01')}),{code:'expired'});
});
