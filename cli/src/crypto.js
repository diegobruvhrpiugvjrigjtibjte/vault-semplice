'use strict';
// Stesso identico formato/algoritmo usato dal sito web (index.html):
// PBKDF2 250.000 iterazioni SHA-256 -> chiave AES-GCM 256 bit.
// Usiamo il WebCrypto integrato in Node (>=18) cosi' il codice e' identico
// concettualmente a quello del browser e i file .vault sono intercambiabili.
const { webcrypto } = require('node:crypto');
const { t } = require('./i18n');
const { subtle } = webcrypto;

const FORMAT = 'secure-vault-web';
// Iterazioni di default (usate solo se non viene passato un livello di
// sicurezza esplicito). Ogni vault salva le proprie iterazioni nel campo
// "iterations", quindi cambiare questo default non rompe i vault esistenti.
const DEFAULT_ITERATIONS = 250000;

function toBase64(buf) {
  return Buffer.from(buf).toString('base64');
}
function fromBase64(b64) {
  return new Uint8Array(Buffer.from(b64, 'base64'));
}

// Fields bound as AES-GCM associated data (AAD) for version>=2 vaults, so
// tampering with expiresAt/maxOpens/fileName/etc. in the plaintext JSON
// invalidates the GCM tag instead of silently surviving decryption.
// `openCount` is deliberately excluded: the web app rewrites it in-place on
// a cached shared copy after each open without re-encrypting.
//
// This exact field list (names + order) is duplicated in the website's
// app.js and in the Android app's VaultCrypto.java so .vault files stay
// interchangeable across web, CLI, desktop and mobile: a missing field just
// serializes as absent on both sides (JSON.stringify drops `undefined`),
// but the field names/order must match or AAD verification would fail
// across platforms even for untampered files.
const VAULT_AAD_FIELDS = [
  'version', 'format', 'algorithm', 'keyLength', 'requestedKeyLength',
  'iterations', 'securityLevel', 'id', 'fileName', 'mimeType', 'size',
  'createdAt', 'expiresAt', 'maxOpens', 'ownerUid', 'salt', 'iv',
];

function buildVaultAad(vault) {
  const header = {};
  for (const field of VAULT_AAD_FIELDS) header[field] = vault[field];
  return new TextEncoder().encode(JSON.stringify(header));
}

async function deriveKey(password, salt, keyLength = 256, iterations = DEFAULT_ITERATIONS) {
  const encoder = new TextEncoder();
  const baseKey = await subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: keyLength },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Cifra un buffer e produce l'oggetto .vault (stesso schema del sito web).
 * @param {Buffer|Uint8Array} fileBytes
 * @param {string} fileName
 * @param {string} mimeType
 * @param {string} password
 * @param {{expiresAt?: string|null, maxOpens?: number, keyLength?: number}} [options]
 */
async function encryptVault(fileBytes, fileName, mimeType, password, options = {}) {
  const salt = webcrypto.getRandomValues(new Uint8Array(16));
  const iv = webcrypto.getRandomValues(new Uint8Array(12));
  const keyLength = options.keyLength || 256;
  const iterations = options.iterations || DEFAULT_ITERATIONS;
  const key = await deriveKey(password, salt, keyLength, iterations);
  const vault = {
    version: 2,
    format: FORMAT,
    algorithm: 'AES-GCM',
    keyLength,
    iterations,
    securityLevel: options.securityLevel || null,
    id: webcrypto.randomUUID(),
    fileName,
    mimeType: mimeType || 'application/octet-stream',
    size: fileBytes.length,
    createdAt: new Date().toISOString(),
    expiresAt: options.expiresAt || null,
    maxOpens: options.maxOpens || 0,
    openCount: 0,
    salt: toBase64(salt),
    iv: toBase64(iv),
  };
  const additionalData = buildVaultAad(vault);
  const ciphertext = await subtle.encrypt({ name: 'AES-GCM', iv, additionalData }, key, fileBytes);
  vault.ciphertext = toBase64(ciphertext);
  return vault;
}

/**
 * Decifra un oggetto .vault (identico a quello prodotto dal sito web).
 * @returns {Promise<Buffer>} contenuto originale del file
 */
async function decryptVault(vault, password) {
  if (vault.format !== FORMAT) throw new Error(t('crypto.invalidVault'));
  const now = new Date();
  if (vault.expiresAt && new Date(vault.expiresAt) <= now) throw new Error(t('crypto.expired'));
  const maxOpens = Number(vault.maxOpens || 0);
  const openCount = Number(vault.openCount || 0);
  if (maxOpens > 0 && openCount >= maxOpens) throw new Error(t('crypto.maxOpensReached'));

  const salt = fromBase64(vault.salt);
  const iv = fromBase64(vault.iv);
  // I vault creati prima dell'introduzione dei livelli di sicurezza non hanno
  // il campo "iterations": in quel caso si usa il vecchio default fisso.
  const iterations = vault.iterations || DEFAULT_ITERATIONS;
  const key = await deriveKey(password, salt, vault.keyLength, iterations);
  // I vault version>=2 (sito, CLI, app desktop, app Android) autenticano il
  // proprio header di metadati con l'AAD di AES-GCM; i vault version 1
  // (precedenti a questa modifica) non hanno mai avuto un AAD, quindi
  // decifrarli senza e' l'unico modo in cui sono sempre stati validi.
  const decryptParams = { name: 'AES-GCM', iv };
  if (Number(vault.version) >= 2) decryptParams.additionalData = buildVaultAad(vault);
  let plaintext;
  try {
    plaintext = await subtle.decrypt(decryptParams, key, fromBase64(vault.ciphertext));
  } catch {
    throw new Error(t('crypto.wrongPassword'));
  }
  return Buffer.from(plaintext);
}

module.exports = { encryptVault, decryptVault, FORMAT };
