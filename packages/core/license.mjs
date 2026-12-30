// Checks a Vault Semplice commercial license key offline.
//
// Key format: VSL1.<data>.<signature>
//   data      = base64url of the JSON { v, kid, id, licensee, country, plan, products, seats?, start, end, issued }
//   signature = Ed25519 over the ASCII bytes of "VSL1.<data>", made with the licensor's private key.
// The public keys below are the ones published at https://vaultsemplice.com/api/pro/public-key.
// Nothing here connects to the network: the check is only mathematics. To know whether a license
// was revoked, use https://vaultsemplice.com/developers/verify.
// Same code as src/pro/license-key.js on the website.

/** Public keys of the licensor, Diego Lacarbonara. */
export const LICENSE_PUBLIC_KEYS = Object.freeze([
  Object.freeze({ kid: 'gBYx2X7OYMQR', x: 'sAtpz43Xa9SN_jzsRiURnjoKfJSXa3Rni6J4VI0rgmI', alg: 'Ed25519' }),
]);

const PREFIX = 'VSL1';
const enc = new TextEncoder();
const dec = new TextDecoder('utf-8', { fatal: true });
const dateOnly = (value) => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(value + 'T00:00:00Z');
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === value;
};
const nonempty = (v) => typeof v === 'string' && v.trim().length > 0;

function b64urlDecode(text) {
  if (typeof text !== 'string' || !/^[A-Za-z0-9_-]*$/.test(text)) throw new Error('bad_base64url');
  const pad = text.length % 4 ? '='.repeat(4 - (text.length % 4)) : '';
  const bin = atob(text.replace(/-/g, '+').replace(/_/g, '/') + pad);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

/** Removes spaces and line breaks, so a key copied from the PDF certificate works. */
export function normalizeLicenseKey(text) {
  return String(text || '').replace(/\s+/g, '');
}

/**
 * Checks the signature and the dates of a license key.
 * @param {string} key  the key, also split on several lines
 * @param {{ publicKeys?: Array<{kid: string, x: string}>, today?: string }} [options]  today as YYYY-MM-DD
 * @returns {Promise<{ valid: boolean, reason: 'ok'|'format'|'unknown_key'|'signature'|'expired'|'not_yet', license?: object, expired?: boolean, notYet?: boolean }>}
 */
export async function verifyLicense(key, options = {}) {
  if (typeof key !== 'string' || key.length > 65536) return { valid: false, reason: 'format' };
  const publicKeys = options.publicKeys || LICENSE_PUBLIC_KEYS;
  const today = options.today || new Date().toISOString().slice(0, 10);
  if (!dateOnly(today)) return { valid: false, reason: 'format' };
  const text = normalizeLicenseKey(key);
  const parts = text.split('.');
  if (parts.length !== 3 || parts[0] !== PREFIX || text.length > 4096) return { valid: false, reason: 'format' };
  let license; let sig;
  try {
    license = JSON.parse(dec.decode(b64urlDecode(parts[1])));
    sig = b64urlDecode(parts[2]);
  } catch { return { valid: false, reason: 'format' }; }
  if (!license || license.v !== 1 || typeof license.kid !== 'string') return { valid: false, reason: 'format' };
  const pub = publicKeys.find((k) => k.kid === license.kid);
  if (!pub) return { valid: false, reason: 'unknown_key', license };
  let ok = false;
  try {
    const subtle = globalThis.crypto.subtle;
    const verifyKey = await subtle.importKey('jwk', { kty: 'OKP', crv: 'Ed25519', x: pub.x }, { name: 'Ed25519' }, false, ['verify']);
    ok = await subtle.verify({ name: 'Ed25519' }, verifyKey, sig, enc.encode(`${parts[0]}.${parts[1]}`));
  } catch { ok = false; }
  if (!ok) return { valid: false, reason: 'signature' };
  if (!dateOnly(license.start) || !dateOnly(license.end) || license.start > license.end ||
      !['id', 'licensee', 'country', 'issued'].every((k) => nonempty(license[k])) ||
      !['small', 'business', 'enterprise'].includes(license.plan) ||
      !Array.isArray(license.products) || !license.products.length || !license.products.every(nonempty) ||
      (license.seats !== undefined && typeof license.seats !== 'string'))
    return { valid: false, reason: 'format' };
  const expired = typeof license.end === 'string' && today > license.end;
  const notYet = typeof license.start === 'string' && today < license.start;
  return { valid: !expired && !notYet, reason: expired ? 'expired' : notYet ? 'not_yet' : 'ok', license, expired, notYet };
}
