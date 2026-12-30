// Vault QR: a normal QR code whose content is encrypted with a password.
// Specification: VAULT-QR.md (same folder). Used by the site, the CLI and the desktop app;
// the Windows (C#) and Android (Java) apps implement the same format.
//
// The QR holds  https://vaultsemplice.com/qr#VQR1.<base64url data>
// Everything after "#" stays on the device: browsers never send it to the server.
import { argon2id } from 'hash-wasm';
import qrcode from 'qrcode-generator';

export const PREFIX = 'VQR1.';
export const OPEN_URL = 'https://vaultsemplice.com/qr#';
export const VERSION = 1;
export const MEM_LOG2 = 16;      // 2^16 KiB = 64 MiB
export const PASSES = 3;
export const MAX_BYTES = 500;    // keeps the QR code easy to scan
export const MAX_READ_BYTES = 2000; // QR Art Studio makes longer codes: every app must open them
export const MIN_PASSWORD = 10;
const HEADER = 3, SALT = 16, NONCE = 12, TAG = 16;
const MAX_PADDED = Math.ceil((MAX_READ_BYTES + 1) / 16) * 16;
export const MAX_CODE_BYTES = HEADER + SALT + NONCE + TAG + MAX_PADDED;

const enc = new TextEncoder();
const dec = new TextDecoder('utf-8', { fatal: true });
const subtle = () => globalThis.crypto.subtle;

export class VaultQrError extends Error {
  constructor(code) { super(code); this.code = code; }
}
const fail = (code) => new VaultQrError(code);

function concat(...parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

function toB64url(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64url(text) {
  if (text.length > Math.ceil(MAX_CODE_BYTES * 4 / 3) || !/^[A-Za-z0-9_-]+$/.test(text)) throw fail('not_vault_qr');
  let s = text.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  let bin;
  try { bin = atob(s); } catch { throw fail('damaged'); }
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  if (toB64url(out) !== text) throw fail('damaged');
  return out;
}

async function deriveKey(password, salt, memLog2, passes) {
  const raw = await argon2id({
    password: String(password).normalize('NFC'), salt, parallelism: 1,
    iterations: passes, memorySize: 2 ** memLog2, hashLength: 32, outputType: 'binary',
  });
  try { return await subtle().importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']); }
  finally { raw.fill(0); }
}

/** Encrypts `content` (link, text, WIFI:...). Returns the code "VQR1.<data>". */
export async function seal(content, password) {
  if (typeof password !== 'string' || password.normalize('NFC').length < MIN_PASSWORD) throw fail('short_password');
  const body = enc.encode(String(content ?? ''));
  if (!body.length) throw fail('empty');
  if (body.length > MAX_BYTES) throw fail('too_long');
  if (body.includes(0)) throw fail('bad_content');
  // zero padding to a multiple of 16 (at least one zero byte): the code does not reveal the exact length
  const padded = new Uint8Array(Math.ceil((body.length + 1) / 16) * 16);
  padded.set(body);
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(SALT));
  const nonce = globalThis.crypto.getRandomValues(new Uint8Array(NONCE));
  const aad = concat(new Uint8Array([VERSION, MEM_LOG2, PASSES]), salt, nonce);
  try {
    const key = await deriveKey(password, salt, MEM_LOG2, PASSES);
    const sealed = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv: nonce, additionalData: aad }, key, padded));
    return PREFIX + toB64url(concat(aad, sealed));
  } finally { padded.fill(0); body.fill(0); }
}

/** Finds the code in a link, "#VQR1...", a .vaultqr file or the bare code. */
export function parse(input) {
  if (typeof input !== 'string' || input.length > 64 * 1024) throw fail('damaged');
  const text = input.trim();
  const at = text.indexOf(PREFIX);
  if (at === -1) throw fail('not_vault_qr');
  const bytes = fromB64url(text.slice(at + PREFIX.length).split(/[\s&?#]/)[0]);
  if (bytes.length < HEADER + SALT + NONCE + TAG + 16 || bytes.length > MAX_CODE_BYTES || (bytes.length - HEADER - SALT - NONCE - TAG) % 16 !== 0) throw fail('damaged');
  if (bytes[0] !== VERSION) throw fail('unsupported');
  // refuse parameters a forged code could use to freeze the device or weaken the key
  if (bytes[1] < 15 || bytes[1] > 18 || bytes[2] < 2 || bytes[2] > 10) throw fail('unsupported');
  return { bytes, version: bytes[0], memLog2: bytes[1], passes: bytes[2] };
}

/** Decrypts a code or link. Throws VaultQrError: not_vault_qr, damaged, unsupported, wrong_password. */
export async function open(input, password) {
  const { bytes, memLog2, passes } = parse(input);
  const aad = bytes.subarray(0, HEADER + SALT + NONCE);
  const salt = bytes.subarray(HEADER, HEADER + SALT);
  const nonce = bytes.subarray(HEADER + SALT, HEADER + SALT + NONCE);
  const key = await deriveKey(password, salt, memLog2, passes);
  let plain;
  try {
    plain = new Uint8Array(await subtle().decrypt({ name: 'AES-GCM', iv: nonce, additionalData: aad }, key, bytes.subarray(aad.length)));
  } catch { throw fail('wrong_password'); }
  let end = plain.length;
  while (end > 0 && plain[end - 1] === 0) end--;
  try {
    if (!end || end > MAX_READ_BYTES || plain.length !== Math.ceil((end + 1) / 16) * 16 || plain.subarray(0,end).includes(0)) throw fail('damaged');
    return dec.decode(plain.subarray(0, end));
  } catch { throw fail('damaged'); } finally { plain.fill(0); }
}

export const link = (code) => OPEN_URL + code;

// WIFI:S:<ssid>;T:<type>;P:<password>;H:<hidden>;;  with backslash escapes
function parseWifi(text) {
  const body = text.slice(5); const fields = Object.create(null);
  let key = '', val = '', inKey = true;
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === '\\' && i + 1 < body.length) { if (inKey) key += body[++i]; else val += body[++i]; continue; }
    if (inKey && ch === ':') { inKey = false; continue; }
    if (!inKey && ch === ';') { fields[key.toUpperCase()] = val; key = ''; val = ''; inKey = true; continue; }
    if (inKey) key += ch; else val += ch;
  }
  if (!inKey && key) fields[key.toUpperCase()] = val;
  return { ssid: fields.S || '', password: fields.P || '', security: fields.T || '' };
}

/** What the decrypted content is, so every app shows it the same safe way. */
export function classify(text) {
  if (/^https?:\/\//i.test(text) && !/\s/.test(text)) {
    try {
      const u = new URL(text);
      if ((u.protocol === 'http:' || u.protocol === 'https:') && !u.username && !u.password) return { kind: 'link', url: u.href, host: u.hostname, secure: u.protocol === 'https:' };
    } catch { /* not a valid URL: shown as text */ }
  }
  if (/^WIFI:/i.test(text)) return { kind: 'wifi', ...parseWifi(text) };
  return { kind: 'text', text };
}

/** Builds the WIFI: string understood by phone cameras (and by classify). */
export function wifiText(ssid, password, security = 'WPA') {
  if (!['WPA','WEP','nopass'].includes(security)) throw fail('bad_content');
  const esc = (s) => String(s || '').replace(/([\\;,:"])/g, '\\$1');
  return `WIFI:S:${esc(ssid)};T:${security};P:${esc(password)};;`;
}

/** QR matrix of `text`: { size, dark(row, col) }. Error correction M, smallest version that fits. */
export function qrMatrix(text, ecc = 'M') {
  const qr = qrcode(0, ecc);
  qr.addData(String(text), 'Byte');
  qr.make();
  const size = qr.getModuleCount();
  return { size, dark: (r, c) => qr.isDark(r, c) };
}

/** Plain black-on-white SVG of the QR code with a 4-module quiet zone. */
export function qrSvg(text, { moduleSize = 8, margin = 4 } = {}) {
  if (!Number.isSafeInteger(moduleSize) || moduleSize < 1 || moduleSize > 128 || !Number.isSafeInteger(margin) || margin < 0 || margin > 64) throw fail('bad_content');
  const m = qrMatrix(text);
  const total = (m.size + margin * 2) * moduleSize;
  let path = '';
  for (let r = 0; r < m.size; r++) {
    for (let c = 0; c < m.size; c++) {
      if (m.dark(r, c)) path += `M${(c + margin) * moduleSize} ${(r + margin) * moduleSize}h${moduleSize}v${moduleSize}h-${moduleSize}z`;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${total}" height="${total}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${path}" fill="#000"/></svg>\n`;
}
