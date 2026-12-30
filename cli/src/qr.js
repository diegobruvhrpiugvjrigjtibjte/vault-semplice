'use strict';
// Vault QR: QR codes whose content (link, text, Wi-Fi) is encrypted with a password.
// Engine: vaultqr.cjs, built from core/vault-qr.mjs (npm run build:cli).
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const VQR = require('./vaultqr.cjs');
const ui = require('./ui');
const { promptPassword } = require('./prompt');
const { t } = require('./i18n');
const { printable, readFileBounded, writeFileSafe, sameFile } = require('./safe');

const SECURITIES = ['WPA', 'WEP', 'nopass'];

function qrError(err) {
  if (err && err.code && t(`qr.err.${err.code}`) !== `qr.err.${err.code}`) return new Error(t(`qr.err.${err.code}`));
  return err;
}

/** Draws the QR code with half blocks: dark modules black, light ones white, on any terminal theme. */
function renderTerminal(text) {
  const m = VQR.qrMatrix(text);
  const margin = 4;
  const n = m.size + margin * 2;
  const dark = (r, c) => r >= margin && c >= margin && r < n - margin && c < n - margin && m.dark(r - margin, c - margin);
  const lines = [];
  for (let r = 0; r < n; r += 2) {
    let line = '';
    for (let c = 0; c < n; c++) {
      const top = dark(r, c);
      const bottom = r + 1 < n ? dark(r + 1, c) : false;
      // upper half block: foreground = top module, background = bottom module
      line += `\x1b[${top ? 30 : 97};${bottom ? 40 : 107}m▀`;
    }
    lines.push(line + '\x1b[0m');
  }
  return lines.join('\n');
}

const CRC_TABLE = (() => {
  const tab = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    tab[n] = c >>> 0;
  }
  return tab;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

/** Black-on-white PNG (8-bit grayscale), `scale` pixels per module, 4-module quiet zone. */
function qrPng(text, scale = 10) {
  if (!Number.isSafeInteger(scale) || scale < 1 || scale > 64) throw new RangeError('Invalid QR scale');
  const m = VQR.qrMatrix(text);
  const margin = 4;
  const px = (m.size + margin * 2) * scale;
  const raw = Buffer.alloc((px + 1) * px, 255);
  for (let y = 0; y < px; y++) {
    raw[y * (px + 1)] = 0; // filter: none
    const r = Math.floor(y / scale) - margin;
    for (let x = 0; x < px; x++) {
      const c = Math.floor(x / scale) - margin;
      if (r >= 0 && c >= 0 && r < m.size && c < m.size && m.dark(r, c)) raw[y * (px + 1) + 1 + x] = 0;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(px, 0); ihdr.writeUInt32BE(px, 4);
  ihdr[8] = 8; ihdr[9] = 0; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

async function askNewPassword(given) {
  if (given !== undefined && given !== null) {
    if (typeof given !== 'string' || given.normalize('NFC').length < VQR.MIN_PASSWORD) throw new Error(t('qr.err.short_password'));
    return given;
  }
  const pw = await promptPassword(t('qr.askPassword', { min: VQR.MIN_PASSWORD }) + ' ');
  if (pw.normalize('NFC').length < VQR.MIN_PASSWORD) throw new Error(t('qr.err.short_password'));
  const again = await promptPassword(t('qr.askPasswordAgain') + ' ');
  if (pw !== again) throw new Error(t('qr.mismatch'));
  return pw;
}

/** Content to protect from the options, or asked one step at a time. */
async function contentFrom(opts) {
  const given = [opts.link, opts.text, opts.wifi].filter((v) => v !== undefined).length;
  if (given > 1) throw new Error(t('qr.oneKind'));
  let kind = opts.link !== undefined ? 'link' : opts.text !== undefined ? 'text' : opts.wifi !== undefined ? 'wifi' : null;
  if (!kind) {
    kind = await ui.selectMenu(t('qr.askKind'), [
      { label: t('qr.kindLink'), value: 'link' },
      { label: t('qr.kindText'), value: 'text' },
      { label: t('qr.kindWifi'), value: 'wifi' },
    ]);
  }
  if (kind === 'link') {
    const url = (opts.link !== undefined ? opts.link : await ui.ask(t('qr.askLink'))).trim();
    try { if (!/^https?:\/\/\S+$/i.test(url) || VQR.classify(url).kind !== 'link') throw new Error(); } catch { throw new Error(t('qr.err.bad_link')); }
    return url;
  }
  if (kind === 'text') {
    const text = opts.text !== undefined ? opts.text : await ui.ask(t('qr.askText'));
    return text.replace(/\\n/g, '\n');
  }
  const ssid = opts.wifi !== undefined ? opts.wifi : await ui.ask(t('qr.askWifiName'));
  if (!ssid) throw new Error(t('qr.err.empty'));
  const password = opts.wifiPassword !== undefined ? opts.wifiPassword : await promptPassword(t('qr.askWifiPassword') + ' ');
  let security = opts.security || (password ? 'WPA' : 'nopass');
  security = SECURITIES.find((s) => s.toLowerCase() === String(security).toLowerCase());
  if (!security) throw new Error(t('qr.badSecurity'));
  return VQR.wifiText(ssid, security === 'nopass' ? '' : password, security);
}

/** vault qr create */
async function createQr(opts = {}) {
  const content = await contentFrom(opts);
  if (Buffer.byteLength(content, 'utf8') > VQR.MAX_BYTES) throw new Error(t('qr.err.too_long'));
  const password = await askNewPassword(opts.password);
  ui.info(t('qr.encrypting'));
  let code;
  try { code = await VQR.seal(content, password); } catch (err) { throw qrError(err); }
  const link = VQR.link(code);
  if (opts.terminal !== false && process.stdout.isTTY && !process.env.NO_COLOR) console.log('\n' + renderTerminal(link) + '\n');
  ui.success(t('qr.created'));
  console.log(t('qr.linkLabel'));
  console.log(link);
  const saved = [];
  const outputs = [opts.svg, opts.png, opts.file].filter(Boolean);
  for (let i=0;i<outputs.length;i++) for (let j=i+1;j<outputs.length;j++) if (sameFile(outputs[i],outputs[j])) throw new Error(t('action.samePath'));
  const write = (p, data) => { writeFileSafe(p, data, { overwrite: opts.overwrite === true }); saved.push(path.resolve(p)); };
  if (opts.svg) write(opts.svg, VQR.qrSvg(link));
  if (opts.png) write(opts.png, qrPng(link));
  if (opts.file) write(opts.file, link + '\n');
  for (const p of saved) ui.success(t('qr.saved', { path: p }));
  return { code, link, saved };
}

/** Reads a link, a bare code or a .vaultqr file. */
function readInput(input) {
  const value = String(input || '').trim();
  if (value && !value.includes('VQR1.') && fs.existsSync(value) && fs.statSync(value).isFile()) {
    if (fs.statSync(value).size > 64 * 1024) throw new Error(t('qr.err.not_vault_qr'));
    return readFileBounded(value, 64 * 1024).toString('utf8');
  }
  return value;
}

/** vault qr open: returns { content, kind } and prints it the same safe way as every app. */
async function openQr(input, opts = {}) {
  let source = input || await ui.ask(t('qr.askInput'));
  source = readInput(source);
  // VQR1 maximum padded plaintext 512 bytes, plus 47 bytes of header/tag.
  const marker = source.indexOf('VQR1.');
  const encoded = marker < 0 ? '' : source.slice(marker + 5).split(/[\s&?#]/)[0];
  if (source.length > 64 * 1024 || encoded.length > Math.ceil((Math.ceil((VQR.MAX_BYTES + 1) / 16) * 16 + 47) * 4 / 3)) throw new Error(t('qr.err.too_long'));
  try { VQR.parse(source); } catch (err) { throw qrError(err); }
  const password = opts.password ?? await promptPassword(t('qr.askOpenPassword') + ' ');
  ui.info(t('qr.opening'));
  let content;
  try { content = await VQR.open(source, password); } catch (err) { throw qrError(err); }
  const what = VQR.classify(content);
  if (opts.json) {
    console.log(JSON.stringify(what, null, 2));
    return what;
  }
  if (what.kind === 'link') {
    console.log(ui.c('bold', t('qr.kindIsLink')));
    console.log(t('qr.site', { host: what.host }));
    console.log(t('qr.address', { url: what.url }));
    if (!what.secure) ui.warn(t('qr.notHttps'));
    ui.info(t('qr.linkNote'));
    console.log(t('qr.check', { url: `https://vaultsemplice.com/tools/web-security?host=${encodeURIComponent(what.host)}` }));
  } else if (what.kind === 'wifi') {
    console.log(ui.c('bold', t('qr.kindIsWifi')));
    console.log(t('qr.wifiName', { ssid: printable(what.ssid) }));
    console.log(t('qr.wifiPassword', { password: printable(what.password || '-') }));
    console.log(t('qr.wifiSecurity', { security: printable(what.security || '-') }));
  } else {
    console.log(ui.c('bold', t('qr.kindIsText')));
    // control characters (terminal escapes) are not printed as they are
    console.log(what.text.replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '�'));
  }
  return what;
}

module.exports = { createQr, openQr, renderTerminal, qrPng };
