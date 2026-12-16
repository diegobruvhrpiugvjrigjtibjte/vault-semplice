// File format 3 (core/vault-engine.mjs): every sample in tests/vectors opens, and new vaults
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
  });
}

test('password vault v3 (still written by the compat path): round trip, wrong password refused, metadata tied to the content', async () => {
  const plain = new TextEncoder().encode('Only for you.');
  const text = await E.encryptPasswordVaultV3(plain, { name: 'note.txt', type: 'text/plain' }, 'a long password of yours', { level: 'standard' });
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
