'use strict';
// Cifratura dei file .vault: usa lo stesso motore del sito (src/engine/vault-engine.mjs,
// impacchettato in engine.cjs con `npm run build:cli-engine` dalla cartella del sito),
// quindi i file sono identici byte per byte nel formato a quelli creati dal sito e
// dalle app. Il motore crea il formato 3 (Argon2id + AES-256-GCM, header autenticato)
// e apre tutti i formati precedenti: secure-vault-web v1 e v2 (PBKDF2 con le
// iterazioni scritte nel file), i vecchi vault di testo, i vault post-quantum
// VSVLT2PQ/VSVLT3PQ e i Core Lock 1 e 2.
const engine = require('./engine.cjs');
const { t } = require('./i18n');

const FORMAT = engine.PASSWORD_FORMAT_V3;

const ERROR_KEYS = {
  auth: 'crypto.wrongPassword',
  expired: 'crypto.expired',
  maxOpens: 'crypto.maxOpensReached',
  invalid: 'crypto.invalidVault',
  unsupported: 'crypto.unsupportedVault',
  expiry: 'action.invalidDate',
  tooLarge: 'crypto.tooLarge',
  weakPassword: 'crypto.weakPassword',
  badPublicKey: 'crypto.badPublicKey',
  badPrivateKey: 'crypto.badPrivateKey',
  unlock: 'crypto.unlockFailed',
  keyMismatch: 'crypto.keyMismatch',
  recapPassword: 'crypto.recapPasswordWrong',
  recapMismatch: 'crypto.recapMismatch',
  selfTest: 'crypto.selfTest',
};

/** Traduce un errore del motore in un messaggio localizzato, mantenendo il codice. */
function localize(error) {
  if (error && error.name === 'VaultError' && ERROR_KEYS[error.code]) {
    const out = new Error(t(ERROR_KEYS[error.code]));
    out.code = error.code;
    return out;
  }
  return error;
}

async function guard(promise) {
  try { return await promise; } catch (error) { throw localize(error); }
}

function asText(vault) {
  return typeof vault === 'string' ? vault : JSON.stringify(vault);
}

/**
 * Cifra un buffer e restituisce l'oggetto .vault da salvare con JSON.stringify.
 * Di base crea il formato 3. Con options.compat crea il formato 2 (PBKDF2 250.000
 * iterazioni), che si apre anche con le app installate prima del formato 3.
 * @param {{securityLevel?: string, expiresAt?: string|null, maxOpens?: number, compat?: boolean}} [options]
 */
async function encryptVault(fileBytes, fileName, mimeType, password, options = {}) {
  const file = { name: fileName, type: mimeType || 'application/octet-stream' };
  const common = { expiresAt: options.expiresAt || null, maxOpens: Number(options.maxOpens) || 0 };
  const text = options.compat
    ? await guard(engine.encryptPasswordVaultV2(fileBytes, file, password, { ...common, iterations: 250000, securityLevel: 'standard' }))
    : await guard(engine.encryptPasswordVault(fileBytes, file, password, { ...common, securityLevel: options.securityLevel }));
  return JSON.parse(text);
}

/**
 * Metadati in chiaro di un vault con password (qualsiasi versione), in forma piatta:
 * fileName, mimeType, size, createdAt, expiresAt, maxOpens, openCount, securityLevel,
 * più formatVersion e, a seconda della versione, argon2 oppure iterations/keyLength.
 */
function vaultMeta(vault) {
  try {
    const info = engine.inspectPasswordVault(asText(vault));
    return { ...info.meta, openCount: Number(info.vault.openCount || 0), formatVersion: info.version, kind: info.kind };
  } catch (error) { throw localize(error); }
}

/**
 * Decifra un vault con password (oggetto o testo del file).
 * @returns {Promise<Buffer>} contenuto originale del file
 */
async function decryptVault(vault, password) {
  const text = asText(vault);
  const usedOpens = Number(JSON.parse(text).openCount || 0);
  const result = await guard(engine.decryptPasswordVault(text, password, { usedOpens }));
  return Buffer.from(result.bytes);
}

/** Riconosce qualsiasi file di Vault Semplice dai suoi byte. */
function detect(bytes) {
  return engine.detect(bytes);
}

async function createKeyFiles(password) {
  return guard(engine.createKeyFiles(password));
}

function describePublicKey(text) {
  return guard(engine.importPublicKey(text).then((key) => ({ algorithm: key.algorithm, keyId: key.keyId })));
}

function inspectPrivateKey(text) {
  try { return engine.inspectPrivateKey(text); } catch (error) { throw localize(error); }
}

async function encryptForPublicKey(bytes, fileName, mimeType, publicKeyText) {
  return Buffer.from(await guard(engine.encryptForPublicKey(bytes, { fileName, mimeType }, publicKeyText)));
}

function inspectPostQuantum(bytes) {
  try { return engine.inspectPostQuantum(bytes); } catch (error) { throw localize(error); }
}

async function openPostQuantum(bytes, privateKeyText, password) {
  const r = await guard(engine.openPostQuantum(bytes, privateKeyText, password));
  return { bytes: Buffer.from(r.bytes), meta: r.meta, version: r.version };
}

async function coreLockEncrypt(bytes, fileName, mimeType, recapPassword, options = {}) {
  const r = await guard(engine.coreLockEncrypt(bytes, { fileName, mimeType }, recapPassword, options));
  return { container: Buffer.from(r.container), recap: r.recap, layerCount: r.layerCount, containerId: r.containerId };
}

function inspectCoreLock(bytes) {
  try {
    const { version, header } = engine.inspectCoreLock(bytes);
    return { version, ...header };
  } catch (error) { throw localize(error); }
}

function recapNeedsPassword(text) {
  return engine.recapNeedsPassword(text);
}

async function coreLockDecrypt(bytes, recapText, recapPassword, options = {}) {
  const r = await guard(engine.coreLockDecrypt(bytes, recapText, recapPassword, options));
  return { bytes: Buffer.from(r.bytes), fileName: r.fileName, mimeType: r.mimeType, version: r.version };
}

module.exports = {
  FORMAT,
  ENGINE_VERSION: engine.ENGINE_VERSION,
  SECURITY_LEVELS: engine.SECURITY_LEVELS,
  encryptVault,
  decryptVault,
  vaultMeta,
  detect,
  createKeyFiles,
  describePublicKey,
  inspectPrivateKey,
  encryptForPublicKey,
  inspectPostQuantum,
  openPostQuantum,
  coreLockEncrypt,
  inspectCoreLock,
  recapNeedsPassword,
  coreLockDecrypt,
  localize,
};
