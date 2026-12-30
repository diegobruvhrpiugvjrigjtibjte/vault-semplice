// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Standard (password) .vault files: PBKDF2-SHA-256 + AES-GCM with authenticated metadata.
//
// This is the vault generation code of vaultsemplice.com with the user interface removed. It only uses
// Web Crypto, so the same file runs in browsers and in Node.js 20.19 or later, with no dependencies.
//
// One difference from the web app: this module reads the PBKDF2 iteration count stored in the vault when
// there is one (the CLI writes it). Vaults made by the web app do not store it and always use 250,000.

export const FORMAT = 'secure-vault-web';
export const LEGACY_TEXT_FORMAT = 'vault-semplice-text';
export const DEFAULT_ITERATIONS = 250000;
export const MAX_ITERATIONS = 10000000; // refuse files that would only be a way to freeze the reader
export const KEY_LENGTHS = Object.freeze([128, 192, 256]);
const MAX_FILE = 1024 ** 3;
const MAX_TEXT = 2 * MAX_FILE;
const count = (value) => {
  const n = value == null ? 0 : Number(value);
  if ((value != null && typeof value !== 'number' && !(typeof value === 'string' && /^\d+$/.test(value))) || !Number.isSafeInteger(n) || n < 0) throw new Error('Invalid opening count');
  return n;
};

// Fields bound to the ciphertext as AES-GCM associated data for version >= 2. Names and order are part of
// the format: web, CLI and apps must serialize exactly the same header or the tag will not verify.
// `openCount` is left out on purpose, because it changes after the vault has been created.
export const AAD_FIELDS = [
  'version', 'format', 'algorithm', 'keyLength', 'requestedKeyLength',
  'iterations', 'securityLevel', 'id', 'fileName', 'mimeType', 'size',
  'createdAt', 'expiresAt', 'maxOpens', 'ownerUid', 'salt', 'iv',
];
Object.freeze(AAD_FIELDS);

const toBase64 = (buffer) => {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
};
const fromBase64 = (text, max = MAX_FILE + 16) => {
  if (typeof text !== 'string' || text.length > 2 * max + 4096) throw new Error('Invalid data');
  const clean = text.replace(/\s+/g,'');
  if (clean.length > Math.ceil(max * 4 / 3) + 8 || !/^[A-Za-z0-9+/]*={0,2}$/.test(clean)) throw new Error('Invalid data');
  const decoded = atob(clean);
  if (decoded.length > max) throw new Error('Invalid data');
  return Uint8Array.from(decoded, (c) => c.charCodeAt(0));
};

export function buildAad(vault) {
  const header = {};
  for (const field of AAD_FIELDS) header[field] = vault[field];
  return new TextEncoder().encode(JSON.stringify(header));
}

export async function deriveKey(password, salt, keyLength = 256, iterations = DEFAULT_ITERATIONS) {
  if (!KEY_LENGTHS.includes(keyLength)) throw new Error('Unsupported key length');
  if (!Number.isSafeInteger(iterations) || iterations < 1 || iterations > MAX_ITERATIONS) throw new Error('Invalid iteration count');
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: keyLength },
    false,
    ['encrypt', 'decrypt'],
  );
}

/**
 * Encrypts bytes and returns the text of a .vault file.
 * @param {Uint8Array} bytes
 * @param {{name: string, type?: string}} file
 * @param {string} password
 * @param {{keyLength?: 128|192|256, iterations?: number, expiresAt?: string|null, maxOpens?: number, id?: string}} [options]
 * @returns {Promise<string>}
 */
export async function encryptVault(bytes, file, password, options = {}) {
  if (!(bytes instanceof Uint8Array) || bytes.length > MAX_FILE) throw new Error('File too large or invalid input');
  if (typeof password !== 'string' || password.normalize('NFC').length < 10) throw new Error('New password must be at least 10 characters');
  if (options.iterations !== undefined && (!Number.isSafeInteger(options.iterations) || options.iterations < DEFAULT_ITERATIONS || options.iterations > MAX_ITERATIONS)) throw new Error('Invalid iteration count for new vault');
  if (options.expiresAt != null && !Number.isFinite(new Date(options.expiresAt).getTime())) throw new Error('Invalid expiry date');
  const maxOpens = count(options.maxOpens);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const keyLength = options.keyLength ?? 256;
  const key = await deriveKey(password, salt, keyLength, options.iterations ?? DEFAULT_ITERATIONS);
  const vault = {
    version: 2,
    format: FORMAT,
    algorithm: 'AES-GCM',
    keyLength,
    requestedKeyLength: keyLength,
    iterations: options.iterations, // left out of the file when undefined, as the web app does
    id: options.id ?? crypto.randomUUID(),
    fileName: file.name,
    mimeType: file.type || 'application/octet-stream',
    size: bytes.length,
    createdAt: new Date().toISOString(),
    expiresAt: options.expiresAt ?? null,
    maxOpens,
    openCount: 0,
    ownerUid: null,
    salt: toBase64(salt),
    iv: toBase64(iv),
  };
  vault.ciphertext = toBase64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: buildAad(vault) }, key, bytes));
  return JSON.stringify(vault);
}

/**
 * Opens the text of a .vault file.
 * Throws if the password is wrong, the file was modified, the vault has expired or has no openings left.
 * @returns {Promise<{bytes: Uint8Array, vault: object}>}
 */
export async function decryptVault(vaultText, password) {
  let vault;
  try { if (typeof vaultText !== 'string' || vaultText.length > MAX_TEXT) throw new Error(); vault = JSON.parse(vaultText.replace(/^\uFEFF/,'')); } catch { throw new Error('Not a .vault file'); }
  const isText = vault?.format === LEGACY_TEXT_FORMAT;
  if (!isText && (vault?.format !== FORMAT || ![1,2].includes(Number(vault.version)))) throw new Error('Not a .vault file');
  const params = { name: 'AES-GCM', iv: fromBase64(vault.iv, 16) };
  // Version 1 files never had an authenticated header: opening them without one is how they were made.
  if (!isText && Number(vault.version) >= 2) params.additionalData = buildAad(vault);
  const key = await deriveKey(password, fromBase64(vault.salt, 64), isText ? 256 : vault.keyLength, vault.iterations ?? DEFAULT_ITERATIONS);
  let plain;
  try { plain = await crypto.subtle.decrypt(params, key, fromBase64(vault.ciphertext)); } catch { throw new Error('Wrong password or modified file'); }
  const bytes = new Uint8Array(plain);
  try {
    if (vault.expiresAt) {
      const expiresAt = new Date(vault.expiresAt);
      if (Number.isNaN(expiresAt.getTime())) throw new Error('Invalid expiry date');
      if (expiresAt <= new Date()) throw new Error('This vault has expired');
    }
    const maxOpens = count(vault.maxOpens), used = count(vault.openCount);
    if (maxOpens > 0 && used >= maxOpens) throw new Error('This vault has no openings left');
    if (!isText && Number(vault.version) === 2 && vault.size !== bytes.length) throw new Error('Invalid vault size');
    return { bytes, vault };
  } catch (error) { bytes.fill(0); throw error; }
}
