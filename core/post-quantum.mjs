// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Post-quantum vaults (ML-KEM-768 + AES-256-GCM): the post-quantum engine used by vaultsemplice.com.
// Kept in step with src/pq-worker-entry.js of the web app.
import { ml_kem768 } from '@noble/post-quantum/ml-kem.js';
import { argon2id } from 'hash-wasm';

const te = new TextEncoder();
const td = new TextDecoder('utf-8', { fatal: true });
const MAGIC = te.encode('VSVLT2PQ');
const MAX_HEADER = 64 * 1024;
const MAX_FILE = 1024 * 1024 * 1024;
const ARGON2 = Object.freeze({ memorySize: 65536, iterations: 3, parallelism: 1, hashLength: 32 });
const b64 = (u) => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s, max = MAX_FILE) => { if (typeof s !== 'string' || s.length > Math.ceil(max * 4 / 3) + 8 || !/^[A-Za-z0-9+/]*={0,2}$/.test(s)) throw new Error('Invalid data'); const x = atob(s); if (x.length > max) throw new Error('Invalid data'); return Uint8Array.from(x, c => c.charCodeAt(0)); };
const random = (n) => crypto.getRandomValues(new Uint8Array(n));
const wipe = (...a) => a.forEach(x => x?.fill?.(0));
const sha256 = async (u) => new Uint8Array(await crypto.subtle.digest('SHA-256', u));
const aesKey = (raw, usages) => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, usages);
const hkdfKey = async (secret, salt) => crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt, info: te.encode('Vault Semplice v2 ML-KEM-768 wrapping key') }, await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey']), { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);

export async function generateKeyPair() {
  const { publicKey, secretKey } = ml_kem768.keygen(random(64));
  const keyId = b64(await sha256(publicKey));
  return { publicKey, secretKey, keyId };
}

export function exportPublicKey(publicKey, keyId) {
  return JSON.stringify({ format: 'vault-semplice-public-key', version: 1, algorithm: 'ML-KEM-768', keyId, publicKey: b64(publicKey) });
}

export async function importPublicKey(text) {
  const x = JSON.parse(text);
  if (x?.format !== 'vault-semplice-public-key' || x.version !== 1 || x.algorithm !== 'ML-KEM-768') throw new Error('Invalid public key');
  const publicKey = unb64(x.publicKey, 4096);
  if (publicKey.length !== ml_kem768.lengths.publicKey) throw new Error('Invalid public key');
  const keyId = b64(await sha256(publicKey));
  if (x.keyId !== keyId) throw new Error('Invalid public key');
  return { publicKey, keyId };
}

export async function protectPrivateKey(secretKey, publicKey, keyId, password) {
  const pass = te.encode(password); const salt = random(16); const nonce = random(12);
  let derived;
  try {
    derived = await argon2id({ password: pass, salt, ...ARGON2, outputType: 'binary' });
    const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, await aesKey(derived, ['encrypt']), secretKey));
    return JSON.stringify({ format: 'vault-semplice-private-key', version: 2, keyType: 'private-only', algorithm: 'ML-KEM-768', protection: 'Argon2id+AES-256-GCM', keyId, argon2: ARGON2, salt: b64(salt), nonce: b64(nonce), encryptedPrivateKey: b64(ciphertext) });
  } finally { wipe(pass, derived); }
}

export async function unlockPrivateKey(text, password) {
  let x; try { x = JSON.parse(text); } catch { throw new Error('Unable to unlock key or file'); }
  if (x?.format !== 'vault-semplice-private-key' || ![1, 2].includes(x.version) || x.algorithm !== 'ML-KEM-768' || x.protection !== 'Argon2id+AES-256-GCM') throw new Error('Unable to unlock key or file');
  const p = x.argon2;
  if (!p || p.memorySize < 8192 || p.memorySize > 262144 || p.iterations < 1 || p.iterations > 10 || p.parallelism < 1 || p.parallelism > 4 || p.hashLength !== 32) throw new Error('Unable to unlock key or file');
  const rawPassword = String(password ?? '');
  const candidates = [...new Set([
    rawPassword,
    rawPassword.normalize('NFC'),
    rawPassword.normalize('NFD'),
    rawPassword.trim(),
    rawPassword.trim().normalize('NFC'),
    rawPassword.trim().normalize('NFD'),
  ])];
  for (const candidate of candidates) {
    const pass = te.encode(candidate); let derived;
    try {
      derived = await argon2id({ password: pass, salt: unb64(x.salt, 32), ...p, outputType: 'binary' });
      const secretKey = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(x.nonce, 12) }, await aesKey(derived, ['decrypt']), unb64(x.encryptedPrivateKey || x.ciphertext, 8192)));
      if (secretKey.length !== ml_kem768.lengths.secretKey) throw new Error();
      const publicKey = ml_kem768.getPublicKey(secretKey);
      if (x.publicKey && !publicKey.every((v, i) => v === unb64(x.publicKey, 4096)[i])) throw new Error();
      if (b64(await sha256(publicKey)) !== x.keyId) throw new Error();
      return { secretKey, publicKey, keyId: x.keyId };
    } catch {
      // Try safe equivalent input forms before reporting a wrong password.
    } finally { wipe(pass, derived); }
  }
  throw new Error('Unable to unlock key or file');
}

export async function encryptPostQuantum(bytes, metadata, publicKey, keyId) {
  if (!(bytes instanceof Uint8Array) || bytes.length > MAX_FILE) throw new Error('File too large');
  const fileKey = random(32), fileNonce = random(12), wrapNonce = random(12), hkdfSalt = random(32);
  let sharedSecret;
  try {
    const kem = ml_kem768.encapsulate(publicKey); sharedSecret = kem.sharedSecret;
    const legacyV2 = metadata.__legacyV2 === true;
    const markerlessAadV2 = metadata.__markerlessAadV2 === true;
    const header = { version: 2, mode: 'post-quantum', ...(legacyV2 || markerlessAadV2 ? {} : { headerAuthentication: 'AES-GCM-AAD' }), algorithms: { kem: 'ML-KEM-768', kdf: 'HKDF-SHA-256', content: 'AES-256-GCM', wrap: 'AES-256-GCM' }, recipientKeyId: keyId, fileName: metadata.fileName, mimeType: metadata.mimeType || 'application/octet-stream', createdAt: new Date().toISOString(), originalSize: bytes.length, lengths: { kemCiphertext: kem.cipherText.length, hkdfSalt: 32, wrapNonce: 12, wrappedKey: 48, fileNonce: 12, ciphertext: bytes.length + 16 } };
    const hb = te.encode(JSON.stringify(header)); if (hb.length > MAX_HEADER) throw new Error('Header too large');
    const fileAlgorithm = legacyV2 ? { name: 'AES-GCM', iv: fileNonce } : { name: 'AES-GCM', iv: fileNonce, additionalData: hb };
    const wrapAlgorithm = legacyV2 ? { name: 'AES-GCM', iv: wrapNonce } : { name: 'AES-GCM', iv: wrapNonce, additionalData: hb };
    const encryptedFile = new Uint8Array(await crypto.subtle.encrypt(fileAlgorithm, await aesKey(fileKey, ['encrypt']), bytes));
    const wrappedKey = new Uint8Array(await crypto.subtle.encrypt(wrapAlgorithm, await hkdfKey(sharedSecret, hkdfSalt), fileKey));
    const out = new Uint8Array(12 + hb.length + kem.cipherText.length + 32 + 12 + wrappedKey.length + 12 + encryptedFile.length);
    out.set(MAGIC); new DataView(out.buffer).setUint32(8, hb.length, false); let o = 12; out.set(hb, o); o += hb.length;
    for (const part of [kem.cipherText, hkdfSalt, wrapNonce, wrappedKey, fileNonce, encryptedFile]) { out.set(part, o); o += part.length; }
    return out;
  } finally { wipe(fileKey, sharedSecret); }
}

export function isPostQuantumVault(bytes) { return bytes.length >= 12 && MAGIC.every((v, i) => bytes[i] === v); }
export function parseContainer(bytes) {
  if (!isPostQuantumVault(bytes)) throw new Error('Unsupported vault');
  const n = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(8, false); if (!n || n > MAX_HEADER || 12 + n > bytes.length) throw new Error('Invalid vault');
  let h; try { h = JSON.parse(td.decode(bytes.subarray(12, 12 + n))); } catch { throw new Error('Invalid vault'); }
  if (h.version !== 2 || h.mode !== 'post-quantum' || h.algorithms?.kem !== 'ML-KEM-768' || h.algorithms?.kdf !== 'HKDF-SHA-256' || h.algorithms?.content !== 'AES-256-GCM') throw new Error('Unsupported vault');
  const l = h.lengths, expected = { kemCiphertext: ml_kem768.lengths.cipherText, hkdfSalt: 32, wrapNonce: 12, wrappedKey: 48, fileNonce: 12 };
  for (const [k, v] of Object.entries(expected)) if (!Number.isSafeInteger(l?.[k]) || l[k] !== v) throw new Error('Invalid vault');
  if (!Number.isSafeInteger(l.ciphertext) || l.ciphertext < 16 || l.ciphertext > MAX_FILE + 16 || h.originalSize !== l.ciphertext - 16) throw new Error('Invalid vault');
  const total = 12 + n + Object.values(l).reduce((a, b) => a + b, 0); if (total !== bytes.length) throw new Error('Invalid vault');
  let o = 12 + n; const take = k => { const x = bytes.slice(o, o + l[k]); o += l[k]; return x; };
  return { header: h, headerBytes: bytes.slice(12, 12 + n), kemCiphertext: take('kemCiphertext'), hkdfSalt: take('hkdfSalt'), wrapNonce: take('wrapNonce'), wrappedKey: take('wrappedKey'), fileNonce: take('fileNonce'), ciphertext: take('ciphertext') };
}

export function inspectPostQuantumVault(bytes) {
  const { header } = parseContainer(bytes);
  return { version: header.version, mode: header.mode, recipientKeyId: header.recipientKeyId, headerAuthentication: header.headerAuthentication || 'legacy-v2' };
}

export function inspectPrivateKeyFile(text) {
  let x; try { x = JSON.parse(text); } catch { throw new Error('Invalid private key file'); }
  if (x?.format !== 'vault-semplice-private-key' || ![1, 2].includes(x.version) || x.algorithm !== 'ML-KEM-768' || typeof x.keyId !== 'string' || !(x.encryptedPrivateKey || x.ciphertext)) throw new Error('Invalid private key file');
  return { version: x.version, keyId: x.keyId, keyType: x.keyType || 'legacy-private-key' };
}

export async function decryptPostQuantum(bytes, secretKey, expectedKeyId) {
  const p = parseContainer(bytes); if (expectedKeyId && p.header.recipientKeyId !== expectedKeyId) throw new Error('Unable to unlock key or file');
  let sharedSecret, rawFileKey;
  try {
    sharedSecret = ml_kem768.decapsulate(p.kemCiphertext, secretKey);
    const wrappingKey = await hkdfKey(sharedSecret, p.hkdfSalt);
    let usesAad = true;
    try {
      rawFileKey = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: p.wrapNonce, additionalData: p.headerBytes }, wrappingKey, p.wrappedKey));
    } catch {
      usesAad = false;
      rawFileKey = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: p.wrapNonce }, wrappingKey, p.wrappedKey));
    }
    const fileAlgorithm = usesAad ? { name: 'AES-GCM', iv: p.fileNonce, additionalData: p.headerBytes } : { name: 'AES-GCM', iv: p.fileNonce };
    const plaintext = new Uint8Array(await crypto.subtle.decrypt(fileAlgorithm, await aesKey(rawFileKey, ['decrypt']), p.ciphertext));
    return { bytes: plaintext, metadata: p.header };
  } catch { throw new Error('Unable to unlock key or file'); } finally { wipe(sharedSecret, rawFileKey, secretKey); }
}

globalThis.VaultPQ = { generateKeyPair, exportPublicKey, importPublicKey, protectPrivateKey, unlockPrivateKey, encryptPostQuantum, decryptPostQuantum, isPostQuantumVault, parseContainer, inspectPostQuantumVault, inspectPrivateKeyFile };
