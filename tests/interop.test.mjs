// The same .vault file must open with the core library and with the CLI, in both directions.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { encryptVault, decryptVault, AAD_FIELDS } from '../core/vault.mjs';

const require = createRequire(import.meta.url);
const cli = require('../cli/src/crypto.js');
const password = 'Correct-Horse-Battery-2026!';
const bytes = new TextEncoder().encode('Contenuto Unicode: caffè, 東京\n');
const file = { name: 'prova.txt', type: 'text/plain' };

test('core to CLI, default level', async () => {
  const text = await encryptVault(bytes, file, password);
  assert.deepEqual(new Uint8Array(await cli.decryptVault(JSON.parse(text), password)), bytes);
});

for (const [level, iterations] of [['standard', 250000], ['high', 600000], ['maximum', 1200000]]) {
  test(`CLI to core, ${level} level (${iterations} iterations)`, async () => {
    const vault = await cli.encryptVault(bytes, file.name, file.type, password, { iterations, securityLevel: level });
    assert.deepEqual((await decryptVault(JSON.stringify(vault), password)).bytes, bytes);
  });
}

test('core to CLI, custom iterations', async () => {
  const text = await encryptVault(bytes, file, password, { iterations: 600000 });
  assert.deepEqual(new Uint8Array(await cli.decryptVault(JSON.parse(text), password)), bytes);
});

test('wrong password is refused', async () => {
  const text = await encryptVault(bytes, file, password);
  await assert.rejects(decryptVault(text, 'wrong'), /Wrong password or modified file/);
});

test('changing any authenticated field is refused', async () => {
  const vault = JSON.parse(await encryptVault(bytes, file, password, { iterations: 250000, maxOpens: 3 }));
  const changes = { fileName: 'x.exe', mimeType: 'application/x-msdownload', size: 1, maxOpens: 0, expiresAt: '2999-01-01T00:00:00.000Z', id: 'x', createdAt: 'x', ownerUid: 'x', keyLength: 128, requestedKeyLength: 128, iterations: 250001, securityLevel: 'x', algorithm: 'x', version: 3 };
  for (const [field, value] of Object.entries(changes)) {
    assert.ok(AAD_FIELDS.includes(field));
    await assert.rejects(decryptVault(JSON.stringify({ ...vault, [field]: value }), password), undefined, field);
  }
});

test('expiry and opening limit are checked', async () => {
  const past = await encryptVault(bytes, file, password, { expiresAt: '2000-01-01T00:00:00.000Z' });
  await assert.rejects(decryptVault(past, password), /expired/);
  const used = JSON.parse(await encryptVault(bytes, file, password, { maxOpens: 1 }));
  await assert.rejects(decryptVault(JSON.stringify({ ...used, openCount: 1 }), password), /no openings left/);
});

test('unreadable files and absurd iteration counts fail cleanly', async () => {
  for (const bad of ['', '{', 'null', '[]', '{"format":"other"}']) await assert.rejects(decryptVault(bad, password), /Not a \.vault file/);
  const vault = JSON.parse(await encryptVault(bytes, file, password));
  await assert.rejects(decryptVault(JSON.stringify({ ...vault, iterations: 1e12 }), password), /Invalid iteration count/);
});

test('empty file and 128/192/256 bit keys', async () => {
  for (const keyLength of [128, 192, 256]) {
    const text = await encryptVault(new Uint8Array(), { name: 'vuoto' }, password, { keyLength });
    assert.equal((await decryptVault(text, password)).bytes.length, 0);
  }
});
