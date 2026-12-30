// Shared historical vectors (core/vault-engine.mjs): every sample in tests/vectors opens, and new vaults
// round-trip. The same samples are opened by the website, the CLI, the Windows, macOS/Linux
// and Android apps, so a change that breaks this test breaks compatibility between apps.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import * as E from '../core/vault-engine.mjs';

const dir = new URL('./vectors/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('manifest.json', dir), 'utf8'));
const read = (name) => readFileSync(new URL(name, dir));
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');

for (const entry of manifest.entries) {
  test(`opens ${entry.file} (${entry.kind} v${entry.version})`, async () => {
    const bytes = read(entry.file);
    const secrets = { password: entry.password };
    if (entry.privateKey) secrets.privateKeyText = read(entry.privateKey).toString('utf8');
    if (entry.recap) secrets.recapText = read(entry.recap).toString('utf8');
    const result = await E.openAny(bytes, secrets);
    assert.equal(sha(result.bytes), manifest.plaintextSha256);
    assert.equal(result.fileName, entry.fileName);
    assert.equal(result.kind, entry.kind);
    assert.equal(result.version, entry.version);
    if (entry.headerAuthenticated !== undefined) assert.equal(result.headerAuthenticated,entry.headerAuthenticated);
  });
}

test('password vault v3 (still written by the compat path): round trip, wrong password refused, metadata tied to the content', async () => {
  const plain = new TextEncoder().encode('Only for you.');
  const text = await E.encryptPasswordVaultV3(plain, { name: 'note.txt', type: 'text/plain' }, 'a long password of yours', { securityLevel: 'standard' });
  const opened = await E.decryptPasswordVault(text, 'a long password of yours');
  assert.equal(new TextDecoder().decode(opened.bytes), 'Only for you.');
  await assert.rejects(E.decryptPasswordVault(text, 'wrong password'), (e) => e.code === 'auth');
  const edited = JSON.parse(text);
  edited.header = edited.header.replace('note.txt', 'evil.txt');
  await assert.rejects(E.decryptPasswordVault(JSON.stringify(edited), 'a long password of yours'), (e) => e.code === 'auth');
});

test('hybrid post-quantum: key files, round trip, wrong key password refused', async () => {
  const keys = await E.createKeyFiles('password of the private key');
  const vault = await E.encryptForPublicKey(new TextEncoder().encode('quantum'), { fileName: 'q.txt', mimeType: 'text/plain' }, keys.publicKeyText);
  assert.equal(E.inspectPostQuantum(vault).algorithm, E.ALG_HYBRID);
  const opened = await E.openPostQuantum(vault, keys.privateKeyText, 'password of the private key');
  assert.equal(new TextDecoder().decode(opened.bytes), 'quantum');
  await assert.rejects(E.openPostQuantum(vault, keys.privateKeyText, 'wrong password!'));
});

test('manifest entries are unique, synthetic and match plaintext checksum', () => {
  assert.equal(new Set(manifest.entries.map(e => e.file)).size, manifest.entries.length);
  assert.equal(sha(Buffer.from(manifest.plaintextBase64, 'base64')), manifest.plaintextSha256);
  assert.ok(manifest.entries.every(e => /^[a-z0-9.-]+$/.test(e.file)));
  assert.match(manifest.purpose, /Synthetic/);
});

test('legacy new writes reject weak passwords and unsafe PBKDF2 cost, but old writes still open', async () => {
  const b = new Uint8Array([0,1,2]), name = {name:'fixture.bin'};
  await assert.rejects(E.encryptPasswordVaultV2(b,name,'x'),{code:'weakPassword'});
  await assert.rejects(E.encryptPasswordVaultV2(b,name,'correct long password',{iterations:1}),{code:'invalid'});
  await assert.rejects(E.encryptPasswordVaultV3(b,name,'x'),{code:'weakPassword'});
  // Independent historical fixture: one PBKDF2 iteration and short password were accepted by old writers.
  const salt = new Uint8Array(16).fill(3), iv = new Uint8Array(12).fill(4);
  const old = {version:2,format:'secure-vault-web',algorithm:'AES-GCM',keyLength:256,requestedKeyLength:256,
    iterations:1,id:'historical-test',fileName:'fixture.bin',mimeType:'application/octet-stream',
    size:b.length,createdAt:'2026-01-01T00:00:00.000Z',expiresAt:null,maxOpens:0,openCount:0,ownerUid:null,salt:E.b64(salt),iv:E.b64(iv)};
  const material = await crypto.subtle.importKey('raw',new TextEncoder().encode('x'),'PBKDF2',false,['deriveKey']);
  const key = await crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:1,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,['encrypt']);
  old.ciphertext=E.b64(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:E.buildV2Aad(old)},key,b));
  assert.deepEqual((await E.decryptPasswordVault(JSON.stringify(old),'x')).bytes,b);
});

test('legacy counter API rejects invalid count and non-vault JSON',()=>{
  assert.throws(()=>E.withOpenCount('{"format":"unrelated"}',2),{code:'invalid'});
  assert.throws(()=>E.withOpenCount(read('pw-v2-web.vault'),-1),{code:'invalid'});
});
