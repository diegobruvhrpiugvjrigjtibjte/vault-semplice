// SPDX-License-Identifier: AGPL-3.0-only
// Vault Semplice: common engine of every .vault format (format 3).
//
// ONE implementation, used by the website (bundled into vendor/pq-crypto-v14.js and run inside the
// Web Worker), by the CLI (bundled to CommonJS) and by the macOS/Linux desktop app. The Windows app
// (C#) and the Android app (Java) implement the same bytes; FORMAT-3.md describes them and
// tests/vault-engine.test.mjs plus the interop matrix check that every platform opens every file.
//
// It only uses Web Crypto, @noble/post-quantum, @noble/curves and hash-wasm, so it runs unchanged in
// browsers, Web Workers and Node.js 18+ (the CLI bundle installs globalThis.crypto on Node 18).
//
// What it reads (all of them, on every platform):
//   password vaults   secure-vault-web v1/v2 (PBKDF2, iterations honoured), vault-semplice-text,
//                     vault-semplice v3 (Argon2id)
//   post-quantum      VSVLT2PQ (ML-KEM-768, with and without authenticated header),
//                     VSVLT3PQ (hybrid ML-KEM-1024 + X25519)
//   Core Lock         VSCORELK1 (plain recovery document), VSCORELK2 (password-protected document)
//   keys              public key v1 (ML-KEM-768) and v2 (hybrid), private key v1/v2/v3
// What it writes by default: password v3, VSVLT3PQ (VSVLT2PQ when the recipient still has an old
// ML-KEM-768 key), VSCORELK2, hybrid key pairs.

import { ml_kem768, ml_kem1024 } from '@noble/post-quantum/ml-kem.js';
import { x25519 } from '@noble/curves/ed25519.js';
import { argon2id } from 'hash-wasm';

export const ENGINE_VERSION = '3.0.0';

const te = new TextEncoder();
const td = new TextDecoder('utf-8', { fatal: true });
const wc = () => globalThis.crypto;
const subtle = () => globalThis.crypto.subtle;

export const MAX_FILE = 1024 * 1024 * 1024;
const MAX_HEADER = 64 * 1024;

// ------------------------------------------------------------------------------------------------ errors

export class VaultError extends Error {
  constructor(code, message) { super(message); this.name = 'VaultError'; this.code = code; }
}
const fail = (code, message) => { throw new VaultError(code, message); };
const UNLOCK = 'Unable to unlock key or file';

// ------------------------------------------------------------------------------------------------ bytes

export function b64(bytes) {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  return btoa(s);
}

export function unb64(text, max = MAX_FILE + 64) {
  if (typeof text !== 'string') fail('invalid', 'Invalid data');
  const clean = text.replace(/\s+/g, '');
  if (clean.length > Math.ceil(max * 4 / 3) + 8 || !/^[A-Za-z0-9+/]*={0,2}$/.test(clean)) fail('invalid', 'Invalid data');
  const bin = atob(clean);
  if (bin.length > max) fail('invalid', 'Invalid data');
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

export function random(n) {
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i += 65536) wc().getRandomValues(out.subarray(i, Math.min(n, i + 65536)));
  return out;
}

/** Uniform integer in [0, n) from the system CSPRNG (no Math.random anywhere in the engine). */
export function randomInt(n) {
  if (!Number.isSafeInteger(n) || n < 1 || n > 0x100000000) throw new RangeError('randomInt');
  const limit = Math.floor(0x100000000 / n) * n;
  const buf = new Uint32Array(1);
  for (;;) { wc().getRandomValues(buf); if (buf[0] < limit) return buf[0] % n; }
}

export const wipe = (...arrays) => { for (const a of arrays) if (a && typeof a.fill === 'function') a.fill(0); };
const concat = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
};
const equalBytes = (a, b) => {
  if (!a || !b || a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i += 1) d |= a[i] ^ b[i];
  return d === 0;
};
const startsWith = (bytes, ascii) => bytes.length >= ascii.length && [...ascii].every((c, i) => bytes[i] === c.charCodeAt(0));
const sha256 = async (u) => new Uint8Array(await subtle().digest('SHA-256', u));
const uuid = () => (typeof wc().randomUUID === 'function' ? wc().randomUUID() : [...random(16)].map((b) => b.toString(16).padStart(2, '0')).join(''));
const toBytes = (x) => (x instanceof Uint8Array ? x : new Uint8Array(x));

function parseJson(textOrBytes) {
  let text = typeof textOrBytes === 'string' ? textOrBytes : td.decode(toBytes(textOrBytes));
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  return JSON.parse(text);
}

// ------------------------------------------------------------------------------------------------ AES-GCM

const aesKey = (raw, usages = ['encrypt', 'decrypt']) => subtle().importKey('raw', raw, 'AES-GCM', false, usages);
async function gcmEncrypt(key, iv, data, aad) {
  const params = { name: 'AES-GCM', iv };
  if (aad) params.additionalData = aad;
  return new Uint8Array(await subtle().encrypt(params, key, data));
}
async function gcmDecrypt(key, iv, data, aad) {
  const params = { name: 'AES-GCM', iv };
  if (aad) params.additionalData = aad;
  return new Uint8Array(await subtle().decrypt(params, key, data));
}

// ------------------------------------------------------------------------------------------------ passwords and KDFs

/** Format 3 always hashes the NFC form of the password, so macOS (NFD input) and Windows agree. */
export const normalizePassword = (password) => String(password ?? '').normalize('NFC');

/** Forms tried when opening files written before format 3, which hashed the raw input. */
function legacyPasswordCandidates(password) {
  const raw = String(password ?? '');
  return [...new Set([raw, raw.normalize('NFC'), raw.normalize('NFD')])];
}
/** Forms tried for key files and Core Lock documents (same tolerance the site always had). */
function tolerantPasswordCandidates(password) {
  const raw = String(password ?? '');
  return [...new Set([raw.normalize('NFC'), raw, raw.normalize('NFD'), raw.trim().normalize('NFC'), raw.trim(), raw.trim().normalize('NFD')])];
}

export const DEFAULT_PBKDF2_ITERATIONS = 250000;
export const MAX_PBKDF2_ITERATIONS = 10000000;

async function pbkdf2Key(password, salt, keyLength, iterations) {
  if (![128, 192, 256].includes(keyLength)) fail('unsupported', 'Unsupported key length');
  if (!Number.isSafeInteger(iterations) || iterations < 1 || iterations > MAX_PBKDF2_ITERATIONS) fail('invalid', 'Invalid iteration count');
  const base = await subtle().importKey('raw', te.encode(password), 'PBKDF2', false, ['deriveKey']);
  return subtle().deriveKey({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: keyLength }, false, ['encrypt', 'decrypt']);
}

/** Argon2id cost presets. Memory stays at 64 MiB on every level so phones can always open the file. */
export const SECURITY_LEVELS = Object.freeze({
  standard: Object.freeze({ memorySize: 65536, iterations: 3, parallelism: 1 }),
  alta: Object.freeze({ memorySize: 65536, iterations: 6, parallelism: 1 }),
  massima: Object.freeze({ memorySize: 65536, iterations: 10, parallelism: 1 }),
});
export const DEFAULT_LEVEL = 'standard';
export const normalizeLevel = (level) => {
  const key = String(level ?? '').trim().toLowerCase();
  const alias = { high: 'alta', maximum: 'massima', max: 'massima' }[key] || key;
  return Object.prototype.hasOwnProperty.call(SECURITY_LEVELS, alias) ? alias : DEFAULT_LEVEL;
};

function checkArgon2(p) {
  if (!p || typeof p !== 'object') fail('invalid', 'Invalid key derivation parameters');
  const { memorySize, iterations, parallelism } = p;
  const ok = Number.isSafeInteger(memorySize) && memorySize >= 8192 && memorySize <= 262144
    && Number.isSafeInteger(iterations) && iterations >= 1 && iterations <= 10
    && Number.isSafeInteger(parallelism) && parallelism >= 1 && parallelism <= 4
    && (p.hashLength === undefined || p.hashLength === 32);
  if (!ok) fail('invalid', 'Invalid key derivation parameters');
  return { memorySize, iterations, parallelism };
}

async function argon2Raw(passwordBytes, salt, p) {
  const q = checkArgon2(p);
  return argon2id({ password: passwordBytes, salt, parallelism: q.parallelism, iterations: q.iterations, memorySize: q.memorySize, hashLength: 32, outputType: 'binary' });
}
async function argon2AesKey(password, salt, p) {
  const pass = te.encode(password);
  let raw;
  try { raw = await argon2Raw(pass, salt, p); return await aesKey(raw); } finally { wipe(pass, raw); }
}

// ------------------------------------------------------------------------------------------------ password vaults

export const PASSWORD_FORMAT_V2 = 'secure-vault-web';
export const PASSWORD_FORMAT_V3 = 'vault-semplice';
export const LEGACY_TEXT_FORMAT = 'vault-semplice-text';

// Version 2 authenticated header: names and order are part of the format (see FORMAT.md).
export const V2_AAD_FIELDS = Object.freeze([
  'version', 'format', 'algorithm', 'keyLength', 'requestedKeyLength',
  'iterations', 'securityLevel', 'id', 'fileName', 'mimeType', 'size',
  'createdAt', 'expiresAt', 'maxOpens', 'ownerUid', 'salt', 'iv',
]);
export function buildV2Aad(vault) {
  const header = {};
  for (const field of V2_AAD_FIELDS) header[field] = vault[field];
  return te.encode(JSON.stringify(header));
}

function checkOpenLimits(meta, usedOpens = 0, now = new Date()) {
  if (meta.expiresAt) {
    const expiresAt = new Date(meta.expiresAt);
    if (Number.isNaN(expiresAt.getTime())) fail('expiry', 'Invalid expiry date');
    if (expiresAt <= now) fail('expired', 'This vault has expired');
  }
  const maxOpens = Number(meta.maxOpens || 0);
  if (maxOpens > 0 && Math.max(Number(usedOpens) || 0, Number(meta.openCount || 0)) >= maxOpens) fail('maxOpens', 'This vault has no openings left');
}

function normalizeExpiry(value) {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) fail('expiry', 'Invalid expiry date');
  return d.toISOString();
}

/**
 * Creates a format 3 password vault (Argon2id + AES-256-GCM, header bound as associated data).
 * @returns {Promise<string>} the text of the .vault file
 */
export async function encryptPasswordVault(bytes, file, password, options = {}) {
  bytes = toBytes(bytes);
  if (bytes.length > MAX_FILE) fail('tooLarge', 'File too large');
  const pw = normalizePassword(password);
  if (!pw) fail('weakPassword', 'Missing password');
  const securityLevel = normalizeLevel(options.securityLevel);
  const argon2 = { ...SECURITY_LEVELS[securityLevel] };
  const salt = random(16);
  const iv = random(12);
  const header = {
    format: PASSWORD_FORMAT_V3,
    version: 3,
    algorithm: 'AES-256-GCM',
    kdf: 'Argon2id',
    argon2,
    securityLevel,
    id: options.id || uuid(),
    fileName: String(file?.name ?? file?.fileName ?? 'file'),
    mimeType: String(file?.type || file?.mimeType || 'application/octet-stream'),
    size: bytes.length,
    createdAt: new Date().toISOString(),
    expiresAt: normalizeExpiry(options.expiresAt),
    maxOpens: Math.max(0, Number.parseInt(options.maxOpens || 0, 10) || 0),
    ownerUid: options.ownerUid ?? null,
    salt: b64(salt),
    iv: b64(iv),
  };
  const headerText = JSON.stringify(header);
  const key = await argon2AesKey(pw, salt, argon2);
  const ciphertext = await gcmEncrypt(key, iv, bytes, te.encode(headerText));
  return JSON.stringify({ format: PASSWORD_FORMAT_V3, version: 3, header: headerText, openCount: 0, ciphertext: b64(ciphertext) });
}

/**
 * Creates a version 2 password vault, readable by apps older than format 3.
 * Only used for compatibility tests and the explicit "old apps" option.
 */
export async function encryptPasswordVaultV2(bytes, file, password, options = {}) {
  bytes = toBytes(bytes);
  const keyLength = [128, 192, 256].includes(options.keyLength) ? options.keyLength : 256;
  const salt = random(16);
  const iv = random(12);
  const iterations = options.iterations;
  const key = await pbkdf2Key(String(password ?? ''), salt, keyLength, iterations ?? DEFAULT_PBKDF2_ITERATIONS);
  const vault = {
    version: 2, format: PASSWORD_FORMAT_V2, algorithm: 'AES-GCM', keyLength, requestedKeyLength: keyLength,
    iterations, securityLevel: options.securityLevel,
    id: options.id || uuid(), fileName: String(file?.name ?? 'file'), mimeType: String(file?.type || 'application/octet-stream'),
    size: bytes.length, createdAt: new Date().toISOString(), expiresAt: normalizeExpiry(options.expiresAt),
    maxOpens: options.maxOpens || 0, openCount: 0, ownerUid: options.ownerUid ?? null, salt: b64(salt), iv: b64(iv),
  };
  vault.ciphertext = b64(await gcmEncrypt(key, iv, bytes, buildV2Aad(vault)));
  return JSON.stringify(vault);
}

/** Reads the outer JSON of a password vault and returns its kind and a flat metadata view, without the password. */
export function inspectPasswordVault(textOrBytes) {
  let vault;
  try { vault = parseJson(textOrBytes); } catch { fail('invalid', 'Not a .vault file'); }
  if (!vault || typeof vault !== 'object') fail('invalid', 'Not a .vault file');
  if (vault.format === PASSWORD_FORMAT_V3) {
    if (vault.version !== 3 || typeof vault.header !== 'string' || vault.header.length > MAX_HEADER) fail('unsupported', 'Unsupported vault version');
    let header;
    try { header = JSON.parse(vault.header); } catch { fail('invalid', 'Invalid vault header'); }
    if (header?.format !== PASSWORD_FORMAT_V3 || header.version !== 3 || header.kdf !== 'Argon2id' || header.algorithm !== 'AES-256-GCM') fail('unsupported', 'Unsupported vault version');
    return { kind: 'password', version: 3, vault, header, meta: { ...header, openCount: Number(vault.openCount || 0) } };
  }
  if (vault.format === PASSWORD_FORMAT_V2) {
    const { ciphertext: _c, ...meta } = vault;
    return { kind: 'password', version: Number(vault.version) >= 2 ? 2 : 1, vault, header: null, meta };
  }
  if (vault.format === LEGACY_TEXT_FORMAT) {
    const { ciphertext: _c, ...meta } = vault;
    return { kind: 'legacy-text', version: 1, vault, header: null, meta: { ...meta, mimeType: 'text/plain' } };
  }
  fail('unsupported', 'Unsupported vault format');
}

/**
 * Opens any password vault (v1, v2, v3, old text vaults).
 * @param {{usedOpens?: number, now?: Date}} [options] usedOpens = opens already counted on this device
 * @returns {Promise<{bytes: Uint8Array, meta: object, version: number, kind: string}>}
 */
export async function decryptPasswordVault(textOrBytes, password, options = {}) {
  const info = inspectPasswordVault(textOrBytes);
  const { vault, meta } = info;
  if (info.kind === 'password') checkOpenLimits(meta, options.usedOpens, options.now);

  if (info.version === 3) {
    const h = info.header;
    const salt = unb64(h.salt, 64);
    const iv = unb64(h.iv, 16);
    const ciphertext = unb64(vault.ciphertext);
    const aad = te.encode(vault.header);
    const key = await argon2AesKey(normalizePassword(password), salt, h.argon2);
    try {
      const bytes = await gcmDecrypt(key, iv, ciphertext, aad);
      return { bytes, meta, version: 3, kind: 'password' };
    } catch { fail('auth', 'Wrong password or modified file'); }
  }

  const isText = info.kind === 'legacy-text';
  const salt = unb64(vault.salt, 64);
  const iv = unb64(vault.iv, 16);
  const ciphertext = unb64(vault.ciphertext);
  const keyLength = isText ? 256 : Number(vault.keyLength || 256);
  const iterations = vault.iterations === undefined || vault.iterations === null ? DEFAULT_PBKDF2_ITERATIONS : Number(vault.iterations);
  const aad = !isText && Number(vault.version) >= 2 ? buildV2Aad(vault) : undefined;
  for (const candidate of legacyPasswordCandidates(password)) {
    const key = await pbkdf2Key(candidate, salt, keyLength, iterations);
    try {
      const bytes = await gcmDecrypt(key, iv, ciphertext, aad);
      const outMeta = isText ? { ...meta, fileName: meta.fileName || `text-${Date.now()}.txt`, size: bytes.length } : meta;
      return { bytes, meta: outMeta, version: info.version, kind: info.kind };
    } catch { /* try the next equivalent form of the password */ }
  }
  fail('auth', 'Wrong password or modified file');
}

/** Returns the file text with a new openCount (the only field that may change after creation). */
export function withOpenCount(textOrBytes, openCount) {
  const vault = parseJson(textOrBytes);
  vault.openCount = Math.max(0, Number(openCount) || 0);
  return JSON.stringify(vault);
}

// ------------------------------------------------------------------------------------------------ key files

export const ALG_MLKEM768 = 'ML-KEM-768';
export const ALG_HYBRID = 'ML-KEM-1024+X25519';
const PUBLIC_FORMAT = 'vault-semplice-public-key';
const PRIVATE_FORMAT = 'vault-semplice-private-key';
const PRIVATE_PROTECTION = 'Argon2id+AES-256-GCM';
const KEY_ARGON2 = Object.freeze({ memorySize: 65536, iterations: 3, parallelism: 1, hashLength: 32 });
const privateKeyAad = (algorithm, keyId) => te.encode(`${PRIVATE_FORMAT}|3|${algorithm}|${keyId}`);

async function hybridKeyId(kemPublicKey, x25519PublicKey) { return b64(await sha256(concat(kemPublicKey, x25519PublicKey))); }

/** Fresh key pair kept in memory. Callers must wipe() the secrets when done. */
export async function generateKeyPair(algorithm = ALG_HYBRID) {
  if (algorithm === ALG_MLKEM768) {
    const seed = random(64);
    const { publicKey, secretKey } = ml_kem768.keygen(seed); wipe(seed);
    return { algorithm, publicKey, secretKey, keyId: b64(await sha256(publicKey)) };
  }
  if (algorithm !== ALG_HYBRID) fail('unsupported', 'Unsupported key algorithm');
  const seed = random(64);
  const { publicKey, secretKey } = ml_kem1024.keygen(seed); wipe(seed);
  const xSecret = x25519.utils.randomSecretKey();
  const xPublic = x25519.getPublicKey(xSecret);
  return { algorithm, publicKey, secretKey, x25519PublicKey: xPublic, x25519SecretKey: xSecret, keyId: await hybridKeyId(publicKey, xPublic) };
}

export function exportPublicKey(pair) {
  if (pair.algorithm === ALG_MLKEM768) return JSON.stringify({ format: PUBLIC_FORMAT, version: 1, algorithm: ALG_MLKEM768, keyId: pair.keyId, publicKey: b64(pair.publicKey) });
  return JSON.stringify({ format: PUBLIC_FORMAT, version: 2, algorithm: ALG_HYBRID, keyId: pair.keyId, publicKey: b64(pair.publicKey), x25519PublicKey: b64(pair.x25519PublicKey) });
}

export async function importPublicKey(text) {
  let x;
  try { x = parseJson(text); } catch { fail('badPublicKey', 'Invalid public key'); }
  if (x?.format !== PUBLIC_FORMAT) fail('badPublicKey', 'Invalid public key');
  if (x.version === 1 && x.algorithm === ALG_MLKEM768) {
    const publicKey = unb64(x.publicKey, 4096);
    if (publicKey.length !== ml_kem768.lengths.publicKey) fail('badPublicKey', 'Invalid public key');
    const keyId = b64(await sha256(publicKey));
    if (x.keyId !== keyId) fail('badPublicKey', 'Invalid public key');
    return { algorithm: ALG_MLKEM768, publicKey, keyId };
  }
  if (x.version === 2 && x.algorithm === ALG_HYBRID) {
    const publicKey = unb64(x.publicKey, 4096);
    const x25519PublicKey = unb64(x.x25519PublicKey, 64);
    if (publicKey.length !== ml_kem1024.lengths.publicKey || x25519PublicKey.length !== 32) fail('badPublicKey', 'Invalid public key');
    const keyId = await hybridKeyId(publicKey, x25519PublicKey);
    if (x.keyId !== keyId) fail('badPublicKey', 'Invalid public key');
    return { algorithm: ALG_HYBRID, publicKey, x25519PublicKey, keyId };
  }
  fail('badPublicKey', 'Invalid public key');
}

/** Encrypts the secret half of a key pair with a password (Argon2id + AES-256-GCM). */
export async function protectPrivateKey(pair, password) {
  const salt = random(16);
  const nonce = random(12);
  if (pair.algorithm === ALG_MLKEM768) {
    // Version 2 file, byte-compatible with the keys made before format 3.
    const key = await argon2AesKey(String(password ?? ''), salt, KEY_ARGON2);
    const encrypted = await gcmEncrypt(key, nonce, pair.secretKey);
    return JSON.stringify({ format: PRIVATE_FORMAT, version: 2, keyType: 'private-only', algorithm: ALG_MLKEM768, protection: PRIVATE_PROTECTION, keyId: pair.keyId, argon2: KEY_ARGON2, salt: b64(salt), nonce: b64(nonce), encryptedPrivateKey: b64(encrypted) });
  }
  const secret = concat(pair.secretKey, pair.x25519SecretKey);
  try {
    const key = await argon2AesKey(normalizePassword(password), salt, KEY_ARGON2);
    const encrypted = await gcmEncrypt(key, nonce, secret, privateKeyAad(ALG_HYBRID, pair.keyId));
    return JSON.stringify({ format: PRIVATE_FORMAT, version: 3, keyType: 'private-only', algorithm: ALG_HYBRID, protection: PRIVATE_PROTECTION, keyId: pair.keyId, argon2: KEY_ARGON2, salt: b64(salt), nonce: b64(nonce), encryptedPrivateKey: b64(encrypted) });
  } finally { wipe(secret); }
}

/** Metadata of a private key file, without the password. */
export function inspectPrivateKey(text) {
  let x;
  try { x = parseJson(extractJsonObject(text)); } catch { fail('badPrivateKey', 'Invalid private key file'); }
  const okV12 = [1, 2].includes(x?.version) && x.algorithm === ALG_MLKEM768;
  const okV3 = x?.version === 3 && x.algorithm === ALG_HYBRID;
  if (x?.format !== PRIVATE_FORMAT || !(okV12 || okV3) || typeof x.keyId !== 'string' || !(x.encryptedPrivateKey || x.ciphertext)) fail('badPrivateKey', 'Invalid private key file');
  return { version: x.version, algorithm: x.algorithm, keyId: x.keyId, keyType: x.keyType || 'legacy-private-key' };
}

/** Pulls the first {...} JSON object out of pasted text (e-mail quoting, PDF copies, extra lines). */
export function extractJsonObject(text) {
  const s = String(text ?? '');
  const start = s.indexOf('{');
  const end = s.lastIndexOf('}');
  return start >= 0 && end > start ? s.slice(start, end + 1) : s;
}

/**
 * Unlocks a private key file. The returned object holds secret keys: wipe(k.secretKey, k.x25519SecretKey) after use.
 */
export async function unlockPrivateKey(text, password) {
  let x;
  try { x = parseJson(extractJsonObject(text)); } catch { fail('unlock', UNLOCK); }
  const info = inspectPrivateKey(JSON.stringify(x));
  if (x.protection !== PRIVATE_PROTECTION) fail('unlock', UNLOCK);
  const p = checkArgon2(x.argon2);
  const salt = unb64(x.salt, 64);
  const nonce = unb64(x.nonce, 16);
  const encrypted = unb64(x.encryptedPrivateKey || x.ciphertext, 8192);
  const isHybrid = info.algorithm === ALG_HYBRID;
  const aad = isHybrid ? privateKeyAad(ALG_HYBRID, x.keyId) : undefined;
  for (const candidate of tolerantPasswordCandidates(password)) {
    const pass = te.encode(candidate);
    let raw; let secret;
    try {
      raw = await argon2Raw(pass, salt, p);
      secret = await gcmDecrypt(await aesKey(raw), nonce, encrypted, aad);
      if (isHybrid) {
        if (secret.length !== ml_kem1024.lengths.secretKey + 32) throw new Error();
        const secretKey = secret.slice(0, ml_kem1024.lengths.secretKey);
        const x25519SecretKey = secret.slice(ml_kem1024.lengths.secretKey);
        const publicKey = ml_kem1024.getPublicKey(secretKey);
        const x25519PublicKey = x25519.getPublicKey(x25519SecretKey);
        if (await hybridKeyId(publicKey, x25519PublicKey) !== x.keyId) { wipe(secretKey, x25519SecretKey); throw new Error(); }
        return { algorithm: ALG_HYBRID, keyId: x.keyId, publicKey, secretKey, x25519PublicKey, x25519SecretKey };
      }
      if (secret.length !== ml_kem768.lengths.secretKey) throw new Error();
      const publicKey = ml_kem768.getPublicKey(secret);
      if (x.publicKey && !equalBytes(publicKey, unb64(x.publicKey, 4096))) throw new Error();
      if (b64(await sha256(publicKey)) !== x.keyId) throw new Error();
      const secretKey = secret; secret = null;
      return { algorithm: ALG_MLKEM768, keyId: x.keyId, publicKey, secretKey };
    } catch {
      // wrong password form: try the next one
    } finally { wipe(pass, raw, secret); }
  }
  fail('unlock', UNLOCK);
}

/**
 * Generates a key pair, writes both key files and checks that the private file unlocks, without ever
 * returning the secret keys to the caller.
 * @returns {Promise<{publicKeyText: string, privateKeyText: string, keyId: string, algorithm: string}>}
 */
export async function createKeyFiles(password, algorithm = ALG_HYBRID) {
  if (normalizePassword(password).length < 10) fail('weakPassword', 'The key password must be at least 10 characters');
  const pair = await generateKeyPair(algorithm);
  try {
    const publicKeyText = exportPublicKey(pair);
    const privateKeyText = await protectPrivateKey(pair, password);
    const check = await unlockPrivateKey(privateKeyText, password);
    const same = check.keyId === pair.keyId;
    wipe(check.secretKey, check.x25519SecretKey);
    if (!same) fail('selfTest', 'Private key self-test failed');
    return { publicKeyText, privateKeyText, keyId: pair.keyId, algorithm: pair.algorithm };
  } finally { wipe(pair.secretKey, pair.x25519SecretKey); }
}

// ------------------------------------------------------------------------------------------------ post-quantum vaults

const PQ2_MAGIC = 'VSVLT2PQ';
const PQ3_MAGIC = 'VSVLT3PQ';
const HKDF_INFO_V2 = te.encode('Vault Semplice v2 ML-KEM-768 wrapping key');
const HKDF_INFO_V3 = te.encode('Vault Semplice v3 ML-KEM-1024+X25519 wrapping key');

async function hkdfAesKey(ikm, salt, info, hash) {
  const base = await subtle().importKey('raw', ikm, 'HKDF', false, ['deriveKey']);
  return subtle().deriveKey({ name: 'HKDF', hash, salt, info }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

/** X-Wing style combiner: both shared secrets, the ephemeral and the recipient X25519 keys, and the ML-KEM ciphertext. */
const hybridIkm = (kemSecret, ecdhSecret, ephemeralPublic, recipientX25519, kemCiphertext) => concat(kemSecret, ecdhSecret, ephemeralPublic, recipientX25519, kemCiphertext);

function writeContainer(magic, headerBytes, parts) {
  const out = new Uint8Array(12 + headerBytes.length + parts.reduce((n, p) => n + p.length, 0));
  out.set(te.encode(magic));
  new DataView(out.buffer).setUint32(8, headerBytes.length, false);
  let o = 12; out.set(headerBytes, o); o += headerBytes.length;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

/**
 * Encrypts bytes for a recipient public key (the object from importPublicKey or generateKeyPair).
 * Hybrid keys give a VSVLT3PQ container; old ML-KEM-768 keys a VSVLT2PQ one, so old apps can still open it.
 */
export async function encryptPostQuantum(bytes, metadata, recipient) {
  bytes = toBytes(bytes);
  if (bytes.length > MAX_FILE) fail('tooLarge', 'File too large');
  const fileName = String(metadata?.fileName ?? '');
  const mimeType = String(metadata?.mimeType || 'application/octet-stream');
  const fileKey = random(32);
  const fileNonce = random(12);
  const wrapNonce = random(12);
  const hkdfSalt = random(32);
  let kemSecret; let ecdhSecret; let ephemeral; let ikm;
  try {
    if (recipient.algorithm === ALG_MLKEM768) {
      const kem = ml_kem768.encapsulate(recipient.publicKey); kemSecret = kem.sharedSecret;
      const legacyV2 = metadata?.__legacyV2 === true;
      const header = { version: 2, mode: 'post-quantum', ...(legacyV2 ? {} : { headerAuthentication: 'AES-GCM-AAD' }), algorithms: { kem: ALG_MLKEM768, kdf: 'HKDF-SHA-256', content: 'AES-256-GCM', wrap: 'AES-256-GCM' }, recipientKeyId: recipient.keyId, fileName, mimeType, createdAt: new Date().toISOString(), originalSize: bytes.length, lengths: { kemCiphertext: kem.cipherText.length, hkdfSalt: 32, wrapNonce: 12, wrappedKey: 48, fileNonce: 12, ciphertext: bytes.length + 16 } };
      const hb = te.encode(JSON.stringify(header));
      if (hb.length > MAX_HEADER) fail('invalid', 'Header too large');
      const aad = legacyV2 ? undefined : hb;
      const encryptedFile = await gcmEncrypt(await aesKey(fileKey), fileNonce, bytes, aad);
      const wrappedKey = await gcmEncrypt(await hkdfAesKey(kemSecret, hkdfSalt, HKDF_INFO_V2, 'SHA-256'), wrapNonce, fileKey, aad);
      return writeContainer(PQ2_MAGIC, hb, [kem.cipherText, hkdfSalt, wrapNonce, wrappedKey, fileNonce, encryptedFile]);
    }
    if (recipient.algorithm !== ALG_HYBRID) fail('badPublicKey', 'Invalid public key');
    const kem = ml_kem1024.encapsulate(recipient.publicKey); kemSecret = kem.sharedSecret;
    ephemeral = x25519.utils.randomSecretKey();
    const ephemeralPublic = x25519.getPublicKey(ephemeral);
    ecdhSecret = x25519.getSharedSecret(ephemeral, recipient.x25519PublicKey);
    if (ecdhSecret.every((b) => b === 0)) fail('badPublicKey', 'Invalid public key');
    const header = { version: 3, mode: 'post-quantum', headerAuthentication: 'AES-GCM-AAD', algorithms: { kem: ALG_HYBRID, kdf: 'HKDF-SHA-512', content: 'AES-256-GCM', wrap: 'AES-256-GCM' }, recipientKeyId: recipient.keyId, fileName, mimeType, createdAt: new Date().toISOString(), originalSize: bytes.length, lengths: { kemCiphertext: kem.cipherText.length, ephemeralPublicKey: 32, hkdfSalt: 32, wrapNonce: 12, wrappedKey: 48, fileNonce: 12, ciphertext: bytes.length + 16 } };
    const hb = te.encode(JSON.stringify(header));
    if (hb.length > MAX_HEADER) fail('invalid', 'Header too large');
    ikm = hybridIkm(kemSecret, ecdhSecret, ephemeralPublic, recipient.x25519PublicKey, kem.cipherText);
    const encryptedFile = await gcmEncrypt(await aesKey(fileKey), fileNonce, bytes, hb);
    const wrappedKey = await gcmEncrypt(await hkdfAesKey(ikm, hkdfSalt, HKDF_INFO_V3, 'SHA-512'), wrapNonce, fileKey, hb);
    return writeContainer(PQ3_MAGIC, hb, [kem.cipherText, ephemeralPublic, hkdfSalt, wrapNonce, wrappedKey, fileNonce, encryptedFile]);
  } finally { wipe(fileKey, kemSecret, ecdhSecret, ephemeral, ikm); }
}

export const isPostQuantumVault = (bytes) => { const u = toBytes(bytes); return u.length >= 12 && (startsWith(u, PQ2_MAGIC) || startsWith(u, PQ3_MAGIC)); };

export function parsePostQuantum(bytes) {
  const u = toBytes(bytes);
  const v3 = startsWith(u, PQ3_MAGIC);
  if (u.length < 12 || !(v3 || startsWith(u, PQ2_MAGIC))) fail('unsupported', 'Unsupported vault');
  const n = new DataView(u.buffer, u.byteOffset, u.byteLength).getUint32(8, false);
  if (!n || n > MAX_HEADER || 12 + n > u.length) fail('invalid', 'Invalid vault');
  let h;
  try { h = JSON.parse(td.decode(u.subarray(12, 12 + n))); } catch { fail('invalid', 'Invalid vault'); }
  const a = h?.algorithms;
  const expected = v3
    ? { kemCiphertext: ml_kem1024.lengths.cipherText, ephemeralPublicKey: 32, hkdfSalt: 32, wrapNonce: 12, wrappedKey: 48, fileNonce: 12 }
    : { kemCiphertext: ml_kem768.lengths.cipherText, hkdfSalt: 32, wrapNonce: 12, wrappedKey: 48, fileNonce: 12 };
  const goodAlgs = v3
    ? h?.version === 3 && a?.kem === ALG_HYBRID && a?.kdf === 'HKDF-SHA-512'
    : h?.version === 2 && a?.kem === ALG_MLKEM768 && a?.kdf === 'HKDF-SHA-256';
  if (!goodAlgs || h.mode !== 'post-quantum' || a?.content !== 'AES-256-GCM') fail('unsupported', 'Unsupported vault');
  const l = h.lengths;
  for (const [k, v] of Object.entries(expected)) if (!Number.isSafeInteger(l?.[k]) || l[k] !== v) fail('invalid', 'Invalid vault');
  if (!Number.isSafeInteger(l.ciphertext) || l.ciphertext < 16 || l.ciphertext > MAX_FILE + 16 || h.originalSize !== l.ciphertext - 16) fail('invalid', 'Invalid vault');
  const order = [...Object.keys(expected), 'ciphertext'];
  if (Object.keys(l).length !== order.length) fail('invalid', 'Invalid vault');
  const total = 12 + n + order.reduce((s, k) => s + l[k], 0);
  if (total !== u.length) fail('invalid', 'Invalid vault');
  let o = 12 + n;
  const parts = {};
  for (const k of order) { parts[k] = u.subarray(o, o + l[k]); o += l[k]; }
  return { version: v3 ? 3 : 2, header: h, headerBytes: u.subarray(12, 12 + n), ...parts };
}

export function inspectPostQuantum(bytes) {
  const { header, version } = parsePostQuantum(bytes);
  return { version, mode: header.mode, algorithm: header.algorithms.kem, recipientKeyId: header.recipientKeyId, headerAuthentication: header.headerAuthentication || 'legacy-v2', fileName: header.fileName, mimeType: header.mimeType, originalSize: header.originalSize, createdAt: header.createdAt };
}

/** Decrypts a post-quantum container with an unlocked key (from unlockPrivateKey). Does not wipe the key. */
export async function decryptPostQuantum(bytes, key) {
  const p = parsePostQuantum(bytes);
  if (key.keyId && p.header.recipientKeyId !== key.keyId) fail('unlock', UNLOCK);
  let kemSecret; let ecdhSecret; let ikm; let fileKey;
  try {
    let wrapKey;
    if (p.version === 3) {
      if (key.algorithm !== ALG_HYBRID) fail('unlock', UNLOCK);
      kemSecret = ml_kem1024.decapsulate(p.kemCiphertext, key.secretKey);
      ecdhSecret = x25519.getSharedSecret(key.x25519SecretKey, p.ephemeralPublicKey);
      const x25519PublicKey = key.x25519PublicKey || x25519.getPublicKey(key.x25519SecretKey);
      ikm = hybridIkm(kemSecret, ecdhSecret, p.ephemeralPublicKey, x25519PublicKey, p.kemCiphertext);
      wrapKey = await hkdfAesKey(ikm, p.hkdfSalt, HKDF_INFO_V3, 'SHA-512');
      fileKey = await gcmDecrypt(wrapKey, p.wrapNonce, p.wrappedKey, p.headerBytes);
      const bytesOut = await gcmDecrypt(await aesKey(fileKey), p.fileNonce, p.ciphertext, p.headerBytes);
      return { bytes: bytesOut, meta: p.header, version: 3 };
    }
    if (key.algorithm !== ALG_MLKEM768) fail('unlock', UNLOCK);
    kemSecret = ml_kem768.decapsulate(p.kemCiphertext, key.secretKey);
    wrapKey = await hkdfAesKey(kemSecret, p.hkdfSalt, HKDF_INFO_V2, 'SHA-256');
    let aad = p.headerBytes;
    try { fileKey = await gcmDecrypt(wrapKey, p.wrapNonce, p.wrappedKey, aad); } catch {
      aad = undefined; // the first version 2 containers had no associated data
      fileKey = await gcmDecrypt(wrapKey, p.wrapNonce, p.wrappedKey);
    }
    const bytesOut = await gcmDecrypt(await aesKey(fileKey), p.fileNonce, p.ciphertext, aad);
    return { bytes: bytesOut, meta: p.header, version: 2 };
  } catch (error) {
    if (error instanceof VaultError) throw error;
    fail('unlock', UNLOCK);
  } finally { wipe(kemSecret, ecdhSecret, ikm, fileKey); }
}

/**
 * Unlock + decrypt in one call: the secret key exists only inside this function and is wiped before it returns.
 * This is what the site's worker and the apps call, so the private key never reaches the user interface.
 */
export async function openPostQuantum(bytes, privateKeyText, password) {
  const vaultInfo = inspectPostQuantum(bytes);
  const keyInfo = inspectPrivateKey(privateKeyText);
  if (vaultInfo.recipientKeyId !== keyInfo.keyId) fail('keyMismatch', 'This private key is not the one the vault was made for');
  const key = await unlockPrivateKey(privateKeyText, password);
  try { return await decryptPostQuantum(bytes, key); } finally { wipe(key.secretKey, key.x25519SecretKey); }
}

/** Encrypts for the public key file text. */
export async function encryptForPublicKey(bytes, metadata, publicKeyText) {
  return encryptPostQuantum(bytes, metadata, await importPublicKey(publicKeyText));
}

// ------------------------------------------------------------------------------------------------ Core Lock

const CL1_MAGIC = 'VSCORELK1';
const CL2_MAGIC = 'VSCORELK2';
const RECAP_FORMAT = 'vault-semplice-core-recap';
const recapAad = (containerId) => te.encode(`${RECAP_FORMAT}|2|${containerId}`);

const RECAP_INTRO = [
  'ATTENZIONE (IT): questo documento contiene TUTTE le chiavi necessarie per decifrare',
  "il file .vault collegato. Conservalo in un posto DIVERSO dal file .vault. Chiunque",
  "abbia sia questo documento sia il file .vault puo' decifrare il contenuto. Non",
  'modificare, rinominare o riordinare le righe: la decifratura richiede la sequenza',
  'esatta e originale.',
  '',
  'WARNING (EN): this document contains ALL the keys required to decrypt the linked',
  '.vault file. Keep it in a place DIFFERENT from the .vault file. Anyone holding both',
  'this document and the .vault file can decrypt the content. Do not edit, rename or',
  'reorder the lines below: decryption needs the exact original sequence.',
];
const RECAP_OUTRO = [
  '--- FINE DOCUMENTO / END OF DOCUMENT ---',
  '',
  'Vault Semplice riconosce automaticamente il file .vault Core Lock: nella sezione',
  '"Apri un vault" carica il file .vault e questo documento per recuperare il',
  'contenuto originale. / Vault Semplice automatically recognizes the Core Lock',
  '.vault file: in the "Open a vault" section upload the .vault file and this',
  'document to recover the original content.',
];

function recapLine(r) {
  const tag = `LAYER ${r.index}${r.index === 0 ? ' (MASTER)' : ''}`;
  if (r.algo === ALG_HYBRID) return `${tag} | ${ALG_HYBRID} | secretKey=${r.secretKey} | x25519SecretKey=${r.x25519SecretKey} | keyId=${r.keyId}`;
  if (r.algo === ALG_MLKEM768) return `${tag} | ${ALG_MLKEM768} | secretKey=${r.secretKey} | keyId=${r.keyId}`;
  return `${tag} | AES-256-GCM | key=${r.key} | iv=${r.iv}`;
}

export function parseRecapLines(text) {
  const records = [];
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line.startsWith('LAYER')) continue;
    const bar = line.indexOf('|');
    if (bar === -1) continue;
    const m = line.slice(0, bar).trim().match(/^LAYER\s+(\d+)/);
    if (!m) continue;
    const parts = line.slice(bar + 1).split('|').map((p) => p.trim());
    const fields = {};
    for (const part of parts.slice(1)) { const eq = part.indexOf('='); if (eq > 0) fields[part.slice(0, eq).trim()] = part.slice(eq + 1).trim(); }
    records.push({ index: Number(m[1]), algo: parts[0], ...fields });
  }
  return records;
}

async function aesLayer(bytes, aad) {
  const key = random(32); const iv = random(12);
  try {
    const ciphertext = await gcmEncrypt(await aesKey(key, ['encrypt']), iv, bytes, aad);
    return { ciphertext, record: { algo: 'AES-256-GCM', key: b64(key), iv: b64(iv) } };
  } finally { wipe(key); }
}
async function aesUnlayer(bytes, record, aad) {
  const key = unb64(record.key, 64);
  try { return await gcmDecrypt(await aesKey(key, ['decrypt']), unb64(record.iv, 16), bytes, aad); } finally { wipe(key); }
}

/**
 * Core Lock 2: 50-1000 layers of AES-256-GCM or hybrid ML-KEM-1024+X25519, every key written into a
 * recovery document that is itself encrypted with a password (Argon2id). The .vault alone or the
 * document alone reveal nothing; the document no longer holds readable keys.
 * @returns {Promise<{container: Uint8Array, recap: string, layerCount: number, containerId: string}>}
 */
export async function coreLockEncrypt(bytes, meta, recapPassword, options = {}) {
  bytes = toBytes(bytes);
  if (normalizePassword(recapPassword).length < 10) fail('weakPassword', 'The recovery document password must be at least 10 characters');
  const layerCount = Number.isSafeInteger(options.layerCount) && options.layerCount >= 1 && options.layerCount <= 1000 ? options.layerCount : 50 + randomInt(951);
  const onProgress = typeof options.onProgress === 'function' ? options.onProgress : null;
  const containerId = uuid();
  const header = {
    mode: 'core-lock', version: 2, containerId,
    fileName: String(meta?.fileName || 'file'), mimeType: String(meta?.mimeType || 'application/octet-stream'),
    originalSize: bytes.length, layerCount, createdAt: new Date().toISOString(),
    layerAuthentication: 'AES-GCM-AAD', recapProtection: PRIVATE_PROTECTION,
  };
  const headerBytes = te.encode(JSON.stringify(header));
  const records = [];
  const master = await aesLayer(bytes, headerBytes);
  let current = master.ciphertext;
  records.push({ index: 0, ...master.record });
  const every = Math.max(1, Math.floor(layerCount / 100));
  for (let i = 1; i <= layerCount; i += 1) {
    if (randomInt(2) === 0) {
      const pair = await generateKeyPair(ALG_HYBRID);
      try {
        current = await encryptPostQuantum(current, { fileName: '', mimeType: 'application/octet-stream' }, pair);
        records.push({ index: i, algo: ALG_HYBRID, secretKey: b64(pair.secretKey), x25519SecretKey: b64(pair.x25519SecretKey), keyId: pair.keyId });
      } finally { wipe(pair.secretKey, pair.x25519SecretKey); }
    } else {
      const layer = await aesLayer(current, headerBytes);
      current = layer.ciphertext;
      records.push({ index: i, ...layer.record });
    }
    if (onProgress && (i % every === 0 || i === layerCount)) onProgress(Math.round((i / layerCount) * 100));
  }
  const container = new Uint8Array(9 + 4 + headerBytes.length + current.length);
  container.set(te.encode(CL2_MAGIC), 0);
  new DataView(container.buffer).setUint32(9, headerBytes.length, false);
  container.set(headerBytes, 13);
  container.set(current, 13 + headerBytes.length);

  const recapText = [
    '=== VAULT SEMPLICE — CORE LOCK 2 — DOCUMENTO DI RECUPERO / RECOVERY DOCUMENT ===', '',
    `File originale / Original file: ${header.fileName}`,
    `Creato il / Created at: ${header.createdAt}`,
    `Contenitore / Container: ${containerId}`,
    `Numero di strati / Layer count: ${layerCount} (+1 strato master / +1 master layer)`, '',
    ...RECAP_INTRO, '',
    '--- SEQUENZA STRATI / LAYER SEQUENCE ---',
    ...records.map(recapLine),
    ...RECAP_OUTRO,
  ].join('\n');
  const recapBytes = te.encode(recapText);
  records.length = 0;
  const salt = random(16); const nonce = random(12);
  try {
    const key = await argon2AesKey(normalizePassword(recapPassword), salt, KEY_ARGON2);
    const ciphertext = await gcmEncrypt(key, nonce, recapBytes, recapAad(containerId));
    const recap = JSON.stringify({
      format: RECAP_FORMAT, version: 2, containerId, fileName: header.fileName, layerCount, createdAt: header.createdAt,
      protection: PRIVATE_PROTECTION, argon2: KEY_ARGON2, salt: b64(salt), nonce: b64(nonce), ciphertext: b64(ciphertext),
    }, null, 1);
    return { container, recap, layerCount, containerId };
  } finally { wipe(recapBytes); }
}

export function isCoreLockVault(bytes) { const u = toBytes(bytes); return u.length >= 13 && (startsWith(u, CL1_MAGIC) || startsWith(u, CL2_MAGIC)); }

export function inspectCoreLock(bytes) {
  const u = toBytes(bytes);
  const version = startsWith(u, CL2_MAGIC) ? 2 : startsWith(u, CL1_MAGIC) ? 1 : 0;
  if (!version || u.length < 13) fail('invalid', 'Invalid Core Lock vault');
  const n = new DataView(u.buffer, u.byteOffset, u.byteLength).getUint32(9, false);
  if (!n || n > MAX_HEADER || 13 + n > u.length) fail('invalid', 'Invalid Core Lock vault');
  let header;
  try { header = JSON.parse(td.decode(u.subarray(13, 13 + n))); } catch { fail('invalid', 'Invalid Core Lock vault'); }
  if (header?.mode !== 'core-lock' || header.version !== version || !Number.isSafeInteger(header.layerCount) || header.layerCount < 1 || header.layerCount > 1000) fail('invalid', 'Invalid Core Lock vault');
  return { version, header, headerBytes: u.subarray(13, 13 + n), body: u.subarray(13 + n) };
}

/** True when the recovery document is a protected (Core Lock 2) one that needs its password. */
export function recapNeedsPassword(recapText) {
  try { return parseJson(extractJsonObject(recapText))?.format === RECAP_FORMAT; } catch { return false; }
}

async function unlockRecap(recapText, password, containerId) {
  let x;
  try { x = parseJson(extractJsonObject(recapText)); } catch { fail('unlock', UNLOCK); }
  if (x?.format !== RECAP_FORMAT || x.version !== 2 || x.protection !== PRIVATE_PROTECTION) fail('unlock', UNLOCK);
  if (containerId && x.containerId !== containerId) fail('recapMismatch', 'This recovery document belongs to another Core Lock vault');
  const p = checkArgon2(x.argon2);
  const salt = unb64(x.salt, 64); const nonce = unb64(x.nonce, 16); const ct = unb64(x.ciphertext);
  for (const candidate of tolerantPasswordCandidates(password)) {
    try {
      const key = await argon2AesKey(candidate, salt, p);
      const plain = await gcmDecrypt(key, nonce, ct, recapAad(x.containerId));
      try { return td.decode(plain); } finally { wipe(plain); }
    } catch { /* next form */ }
  }
  fail('recapPassword', 'Wrong recovery document password');
}

/**
 * Opens a Core Lock vault (version 1 with the plain document, version 2 with the protected one + password).
 * @returns {Promise<{bytes: Uint8Array, fileName: string, mimeType: string, meta: object, version: number}>}
 */
export async function coreLockDecrypt(bytes, recapText, recapPassword, options = {}) {
  const { version, header, headerBytes, body } = inspectCoreLock(bytes);
  const onProgress = typeof options.onProgress === 'function' ? options.onProgress : null;
  let text = String(recapText ?? '');
  if (version === 2) text = await unlockRecap(text, recapPassword, header.containerId);
  else if (recapNeedsPassword(text)) fail('recapMismatch', 'This recovery document belongs to another Core Lock vault');
  try {
    const records = parseRecapLines(text);
    if (records.length !== header.layerCount + 1) throw new Error();
    const byIndex = new Map(records.map((r) => [r.index, r]));
    if (byIndex.size !== records.length) throw new Error();
    const aad = version === 2 ? headerBytes : undefined;
    let current = body.slice();
    const every = Math.max(1, Math.floor(header.layerCount / 100));
    for (let i = header.layerCount; i >= 1; i -= 1) {
      const r = byIndex.get(i);
      if (!r) throw new Error();
      if (r.algo === ALG_HYBRID && version === 2) {
        const key = { algorithm: ALG_HYBRID, keyId: r.keyId, secretKey: unb64(r.secretKey, 8192), x25519SecretKey: unb64(r.x25519SecretKey, 64) };
        try { current = (await decryptPostQuantum(current, key)).bytes; } finally { wipe(key.secretKey, key.x25519SecretKey); }
      } else if (r.algo === ALG_MLKEM768) {
        const key = { algorithm: ALG_MLKEM768, keyId: r.keyId, secretKey: unb64(r.secretKey, 8192) };
        try { current = (await decryptPostQuantum(current, key)).bytes; } finally { wipe(key.secretKey); }
      } else if (r.algo === 'AES-256-GCM') {
        current = await aesUnlayer(current, r, aad);
      } else throw new Error();
      if (onProgress && (i % every === 0 || i === 1)) onProgress(Math.round(((header.layerCount - i + 1) / header.layerCount) * 100));
    }
    const master = byIndex.get(0);
    if (!master || master.algo !== 'AES-256-GCM') throw new Error();
    current = await aesUnlayer(current, master, aad);
    if (current.length !== header.originalSize) throw new Error();
    return { bytes: current, fileName: header.fileName || 'file', mimeType: header.mimeType || 'application/octet-stream', meta: header, version };
  } catch (error) {
    if (error instanceof VaultError && error.code !== 'unlock') throw error;
    fail('unlock', UNLOCK);
  }
}

// ------------------------------------------------------------------------------------------------ detection

/**
 * Recognises any Vault Semplice file from its bytes.
 * @returns {{kind: 'password'|'legacy-text'|'post-quantum'|'core-lock'|'public-key'|'private-key'|'core-recap'|'unknown', version: number}}
 */
export function detect(bytes) {
  const u = toBytes(bytes);
  if (u.length >= 12 && startsWith(u, PQ3_MAGIC)) return { kind: 'post-quantum', version: 3 };
  if (u.length >= 12 && startsWith(u, PQ2_MAGIC)) return { kind: 'post-quantum', version: 2 };
  if (u.length >= 13 && startsWith(u, CL2_MAGIC)) return { kind: 'core-lock', version: 2 };
  if (u.length >= 13 && startsWith(u, CL1_MAGIC)) return { kind: 'core-lock', version: 1 };
  let x;
  try { x = parseJson(u); } catch {
    try { if (td.decode(u.subarray(0, 200)).includes('CORE LOCK')) return { kind: 'core-recap', version: 1 }; } catch { /* binary */ }
    return { kind: 'unknown', version: 0 };
  }
  if (x?.format === PASSWORD_FORMAT_V3) return { kind: 'password', version: 3 };
  if (x?.format === PASSWORD_FORMAT_V2) return { kind: 'password', version: Number(x.version) >= 2 ? 2 : 1 };
  if (x?.format === LEGACY_TEXT_FORMAT) return { kind: 'legacy-text', version: 1 };
  if (x?.format === PUBLIC_FORMAT) return { kind: 'public-key', version: Number(x.version) || 1 };
  if (x?.format === PRIVATE_FORMAT) return { kind: 'private-key', version: Number(x.version) || 1 };
  if (x?.format === RECAP_FORMAT) return { kind: 'core-recap', version: 2 };
  return { kind: 'unknown', version: 0 };
}

/**
 * One entry point to open anything: password, post-quantum or Core Lock.
 * @param {{password?: string, privateKeyText?: string, keyPassword?: string, recapText?: string, recapPassword?: string, usedOpens?: number, onProgress?: Function}} secrets
 */
export async function openAny(bytes, secrets = {}) {
  const { kind } = detect(bytes);
  if (kind === 'password' || kind === 'legacy-text') {
    const r = await decryptPasswordVault(bytes, secrets.password, { usedOpens: secrets.usedOpens });
    return { ...r, fileName: r.meta.fileName || 'file', mimeType: r.meta.mimeType || 'application/octet-stream' };
  }
  if (kind === 'post-quantum') {
    const r = await openPostQuantum(bytes, secrets.privateKeyText, secrets.keyPassword ?? secrets.password);
    return { ...r, kind, fileName: r.meta.fileName || 'file', mimeType: r.meta.mimeType || 'application/octet-stream' };
  }
  if (kind === 'core-lock') {
    const r = await coreLockDecrypt(bytes, secrets.recapText, secrets.recapPassword ?? secrets.password, { onProgress: secrets.onProgress });
    return { ...r, kind };
  }
  fail('unsupported', 'Unsupported vault format');
}

export const VaultEngine = {
  ENGINE_VERSION, SECURITY_LEVELS, DEFAULT_LEVEL, ALG_HYBRID, ALG_MLKEM768, VaultError,
  normalizeLevel, normalizePassword,
  encryptPasswordVault, encryptPasswordVaultV2, decryptPasswordVault, inspectPasswordVault, withOpenCount,
  generateKeyPair, exportPublicKey, importPublicKey, protectPrivateKey, unlockPrivateKey, inspectPrivateKey, createKeyFiles, extractJsonObject,
  encryptPostQuantum, encryptForPublicKey, decryptPostQuantum, openPostQuantum, inspectPostQuantum, isPostQuantumVault,
  coreLockEncrypt, coreLockDecrypt, inspectCoreLock, isCoreLockVault, recapNeedsPassword,
  detect, openAny, wipe,
};
