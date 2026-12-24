'use strict';
// Cifratura dei file .vault: usa lo stesso motore del sito (src/engine/vault-engine.mjs,
// impacchettato in engine.cjs con `npm run build:cli-engine` dalla cartella del sito),
// quindi i file sono identici byte per byte nel formato a quelli creati dal sito e
// dalle app. Il motore crea il formato 4 (Argon2id + AES-256-GCM, nome, tipo, data,
// scadenza e limiti CIFRATI dentro il file: fuori si vede solo il costo di Argon2)
// e apre tutti i formati precedenti: formato 3, secure-vault-web v1 e v2, i vecchi
// vault di testo, i vault post-quantum VSVLT2PQ/VSVLT3PQ/VSVLT4PQ e i Core Lock 1, 2 e 3.
const engine = require('./engine.cjs');
const { t } = require('./i18n');

const FORMAT = 'VSVLT4PW';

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

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { writeFileSafe } = require('./safe');

/**
 * Aperture contate su questo computer per i vault del formato 4 con un numero massimo di
 * aperture (il file non ha più un contatore leggibile). Solo l'id casuale del vault e il numero.
 * La cartella si cambia con VAULT_SEMPLICE_HOME.
 */
function countsFile() {
  const base = process.env.VAULT_SEMPLICE_HOME || path.join(os.homedir(), '.vault-semplice');
  return path.join(base, 'open-counts.json');
}
function readOpenCounts() {
  try {
    const x = JSON.parse(fs.readFileSync(countsFile(), 'utf8'));
    return x && typeof x === 'object' && !Array.isArray(x) ? x : {};
  } catch { return {}; }
}
function addOpen(id) {
  if (!id) return;
  const counts = readOpenCounts();
  Object.defineProperty(counts, id, { value: Number((Object.hasOwn(counts, id) && counts[id]) || 0) + 1, enumerable: true, configurable: true, writable: true });
  fs.mkdirSync(path.dirname(countsFile()), { recursive: true });
  writeFileSafe(countsFile(), JSON.stringify(counts), { mode: 0o600 });
}

function asInput(vault) {
  if (Buffer.isBuffer(vault) || vault instanceof Uint8Array) return vault;
  return typeof vault === 'string' ? vault : JSON.stringify(vault);
}

/** true se il file (byte o testo) è un vault con password del formato 4. */
function isSealed(vault) {
  try { return engine.detect(typeof vault === 'string' ? Buffer.from(vault, 'utf8') : vault).version === 4; } catch { return false; }
}

/**
 * Cifra un buffer. Di base crea il formato 4 (byte). Con options.compat crea il formato 2
 * (testo JSON, PBKDF2 250.000 iterazioni), che si apre anche con le app vecchie.
 * @param {{securityLevel?: string, expiresAt?: string|null, maxOpens?: number, compat?: boolean}} [options]
 * @returns {Promise<{data: Buffer|string, meta: object}>} data = contenuto del file da salvare
 */
async function encryptVault(fileBytes, fileName, mimeType, password, options = {}) {
  const file = { name: fileName, type: mimeType || 'application/octet-stream' };
  const common = { expiresAt: options.expiresAt || null, maxOpens: Number(options.maxOpens) || 0 };
  if (options.compat) {
    const text = await guard(engine.encryptPasswordVaultV2(fileBytes, file, password, { ...common, iterations: 250000, securityLevel: 'standard' }));
    return { data: text, meta: vaultMeta(text) };
  }
  const level = options.securityLevel;
  const r = await guard(engine.encryptPasswordVaultWithMeta(fileBytes, file, password, { ...common, securityLevel: level }));
  const p = engine.SECURITY_LEVELS[r.meta.securityLevel];
  return { data: Buffer.from(r.vault), meta: { ...r.meta, openCount: 0, formatVersion: 4, argon2: p, kind: 'password' } };
}

/**
 * Metadati di un vault con password, in forma piatta. Per il formato 4 senza password si sa
 * solo il costo di Argon2 (sealed: true); per i formati 1-3: fileName, mimeType, size,
 * createdAt, expiresAt, maxOpens, openCount, securityLevel, formatVersion, argon2 o iterations.
 */
function vaultMeta(vault) {
  try {
    const info = engine.inspectPasswordVault(asInput(vault));
    if (info.version === 4) return { sealed: true, formatVersion: 4, kind: info.kind, argon2: info.argon2 };
    return { ...info.meta, openCount: Number(info.vault.openCount || 0), formatVersion: info.version, kind: info.kind };
  } catch (error) { throw localize(error); }
}

/**
 * Decifra un vault con password (byte, testo o oggetto) e controlla scadenza e aperture.
 * Formato 4: le aperture si contano su questo computer (vedi addOpen).
 * @returns {Promise<{bytes: Buffer, meta: object, version: number, kind: string}>}
 */
async function decryptVault(vault, password) {
  const input = asInput(vault);
  if (isSealed(input)) {
    const r = await guard(withPastedForms(password, (pw) => engine.decryptPasswordVault(input, pw, { usedOpensById: readOpenCounts() })));
    if (Number(r.meta.maxOpens) > 0) addOpen(r.meta.id);
    return { bytes: Buffer.from(r.bytes), meta: { ...r.meta, formatVersion: 4 }, version: 4, kind: r.kind };
  }
  const text = Buffer.isBuffer(input) || input instanceof Uint8Array ? Buffer.from(input).toString('utf8') : input;
  let usedOpens = 0;
  try { usedOpens = Number(JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text)?.openCount || 0); } catch { /* lo segnala il motore */ }
  const r = await guard(withPastedForms(password, (pw) => engine.decryptPasswordVault(text, pw, { usedOpens })));
  return { bytes: Buffer.from(r.bytes), meta: { ...r.meta, formatVersion: r.version }, version: r.version, kind: r.kind };
}

/**
 * Fino alla versione 4.2.2 una password INCOLLATA insieme all'invio veniva salvata con l'invio dentro.
 * Se la password data non apre, si prova anche quella forma: nessuno deve perdere i file di allora.
 */
async function withPastedForms(password, open) {
  try { return await open(password); } catch (error) {
    if (!['auth', 'unlock', 'recapPassword'].includes(error?.code) || !password || /[\r\n]$/.test(password)) throw error;
    for (const end of ['\r', '\n', '\r\n']) {
      try { return await open(password + end); } catch (other) { if (other?.code !== error.code) throw other; }
    }
    throw error;
  }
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
  const r = await guard(withPastedForms(password, (pw) => engine.openPostQuantum(bytes, privateKeyText, pw)));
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
  isSealed,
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
