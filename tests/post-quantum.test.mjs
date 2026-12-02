import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPair, exportPublicKey, importPublicKey, protectPrivateKey, unlockPrivateKey, encryptPostQuantum, decryptPostQuantum, parseContainer, inspectPostQuantumVault, inspectPrivateKeyFile } from '../core/post-quantum.mjs';

let pair, publicFile, privateFile, vault;
const password = 'Password-di-test-robusta-2026!';
const original = new TextEncoder().encode('Contenuto Unicode: caffè, 東京, 🔐\n');

before(async () => {
  pair = await generateKeyPair();
  publicFile = exportPublicKey(pair.publicKey, pair.keyId);
  privateFile = await protectPrivateKey(pair.secretKey, pair.publicKey, pair.keyId, password);
  vault = await encryptPostQuantum(original, { fileName: 'presentazione-è-東京.pptx', mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' }, pair.publicKey, pair.keyId);
});

test('genera, esporta e importa una coppia ML-KEM-768', async () => {
  const imported = await importPublicKey(publicFile);
  assert.deepEqual(imported.publicKey, pair.publicKey);
  assert.equal(imported.keyId, pair.keyId);
});

test('protegge e sblocca la chiave privata con Argon2id e AES-256-GCM', async () => {
  const exported = JSON.parse(privateFile);
  assert.equal(exported.version, 2);
  assert.equal(exported.keyType, 'private-only');
  assert.equal('publicKey' in exported, false);
  assert.equal(typeof exported.encryptedPrivateKey, 'string');
  const unlocked = await unlockPrivateKey(privateFile, password);
  assert.deepEqual(unlocked.secretKey, pair.secretKey);
});

test('diagnostica localmente file validi e corrispondenza degli identificatori', () => {
  const vaultInfo = inspectPostQuantumVault(vault);
  const privateInfo = inspectPrivateKeyFile(privateFile);
  assert.equal(vaultInfo.recipientKeyId, privateInfo.keyId);
  assert.equal(vaultInfo.version, 2);
  assert.equal(privateInfo.keyType, 'private-only');
  assert.throws(() => inspectPrivateKeyFile('{"broken":true}'), /Invalid private key file/);
});

test('rifiuta password privata errata con errore generico', async () => {
  await assert.rejects(unlockPrivateKey(privateFile, 'password-errata'), /Unable to unlock key or file/);
});

test('recupera la password se il browser aggiunge spazi esterni', async () => {
  const unlocked = await unlockPrivateKey(privateFile, `  ${password}  `);
  assert.deepEqual(unlocked.secretKey, pair.secretKey);
});

test('accetta forme Unicode visivamente equivalenti della password', async () => {
  const unicodePassword = 'Caff\u00e8-password-2026!';
  const unicodePrivateFile = await protectPrivateKey(pair.secretKey, pair.publicKey, pair.keyId, unicodePassword.normalize('NFD'));
  const unlocked = await unlockPrivateKey(unicodePrivateFile, unicodePassword.normalize('NFC'));
  assert.deepEqual(unlocked.secretKey, pair.secretKey);
});

test('round-trip ricostruisce esattamente i byte e conserva nome Unicode', async () => {
  const unlocked = await unlockPrivateKey(privateFile, password);
  const result = await decryptPostQuantum(vault, unlocked.secretKey, unlocked.keyId);
  assert.deepEqual(result.bytes, original);
  assert.equal(result.metadata.fileName, 'presentazione-è-東京.pptx');
  assert.equal(result.metadata.version, 2);
  assert.equal(result.metadata.mode, 'post-quantum');
  assert.equal(result.metadata.algorithms.kem, 'ML-KEM-768');
});

test('supporta file vuoto', async () => {
  const emptyVault = await encryptPostQuantum(new Uint8Array(), { fileName: 'vuoto.txt', mimeType: 'text/plain' }, pair.publicKey, pair.keyId);
  const unlocked = await unlockPrivateKey(privateFile, password);
  assert.equal((await decryptPostQuantum(emptyVault, unlocked.secretKey, unlocked.keyId)).bytes.length, 0);
});

test('apre anche i primi contenitori post-quantistici version 2 senza AAD', async () => {
  const legacy = await encryptPostQuantum(original, { fileName: 'primo-v2.txt', mimeType: 'text/plain', __legacyV2: true }, pair.publicKey, pair.keyId);
  const unlocked = await unlockPrivateKey(privateFile, password);
  assert.deepEqual((await decryptPostQuantum(legacy, unlocked.secretKey, unlocked.keyId)).bytes, original);
});

test('apre i contenitori v2 intermedi con AAD ma senza campo identificativo', async () => {
  const intermediate = await encryptPostQuantum(original, { fileName: 'v2-intermedio.txt', mimeType: 'text/plain', __markerlessAadV2: true }, pair.publicKey, pair.keyId);
  const unlocked = await unlockPrivateKey(privateFile, password);
  assert.deepEqual((await decryptPostQuantum(intermediate, unlocked.secretKey, unlocked.keyId)).bytes, original);
});

test('rifiuta chiave privata appartenente a un’altra coppia', async () => {
  const other = await generateKeyPair();
  await assert.rejects(decryptPostQuantum(vault, other.secretKey, pair.keyId), /Unable to unlock key or file/);
});

test('rifiuta file, KEM ciphertext, nonce o tag modificati', async () => {
  const parsed = parseContainer(vault);
  for (const offset of [vault.length - 1, vault.indexOf(parsed.kemCiphertext[0], 12), vault.length - parsed.ciphertext.length - 1]) {
    const changed = vault.slice(); changed[Math.max(12, offset)] ^= 1;
    const unlocked = await unlockPrivateKey(privateFile, password);
    await assert.rejects(decryptPostQuantum(changed, unlocked.secretKey, unlocked.keyId));
  }
});

test('rifiuta header troncato e lunghezze false prima delle allocazioni', () => {
  assert.throws(() => parseContainer(vault.slice(0, 15)), /Invalid vault/);
  const changed = vault.slice(); new DataView(changed.buffer).setUint32(8, 0x7fffffff, false);
  assert.throws(() => parseContainer(changed), /Invalid vault/);
});

test('autentica anche ogni byte dell’header', async () => {
  const changed = vault.slice();
  const headerLength = new DataView(changed.buffer).getUint32(8, false);
  const headerText = new TextDecoder().decode(changed.subarray(12, 12 + headerLength));
  const pos = headerText.indexOf('presentazione');
  changed[12 + pos] ^= 1;
  const unlocked = await unlockPrivateKey(privateFile, password);
  await assert.rejects(decryptPostQuantum(changed, unlocked.secretKey, unlocked.keyId), /Unable to unlock key or file/);
});

test('il contenitore resta leggibile dopo una nuova importazione del modulo', async () => {
  const fresh = await import(`../core/post-quantum.mjs?reload=${Date.now()}`);
  const unlocked = await fresh.unlockPrivateKey(privateFile, password);
  assert.deepEqual((await fresh.decryptPostQuantum(vault, unlocked.secretKey, unlocked.keyId)).bytes, original);
});
