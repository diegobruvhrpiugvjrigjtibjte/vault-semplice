import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as VQR from '../core/vault-qr.mjs';

const vectors = JSON.parse(readFileSync(new URL('./vectors/vault-qr.json', import.meta.url), 'utf8')).vectors;

const code = async (p) => { try { await p; return 'ok'; } catch (e) { return e.code || e.message; } };

test('vault-qr: shared vectors open with the expected content', async () => {
  assert.ok(vectors.length >= 6);
  for (const v of vectors) {
    const pw = v.name === 'nfd-password' ? 'café password' : v.password;
    assert.equal(await VQR.open(v.link, pw), v.content, v.name);
    assert.equal(await VQR.open(v.code, v.password), v.content, v.name + ' (bare code)');
  }
});

test('vault-qr: round trip, link base, padding hides length', async () => {
  const c = await VQR.seal('https://example.com/a', 'long enough password');
  assert.ok(c.startsWith('VQR1.'));
  assert.ok(VQR.link(c).startsWith('https://vaultsemplice.com/qr#VQR1.'));
  assert.equal(await VQR.open(VQR.link(c), 'long enough password'), 'https://example.com/a');
  const a = await VQR.seal('a', 'long enough password');
  const b = await VQR.seal('fifteen chars!!', 'long enough password');
  assert.equal(a.length, b.length);
  assert.notEqual(a, await VQR.seal('a', 'long enough password'), 'random salt and nonce');
});

test('vault-qr: wrong password and tampering are refused', async () => {
  const v = vectors[0];
  assert.equal(await code(VQR.open(v.code, 'wrong password!!')), 'wrong_password');
  const bytes = VQR.parse(v.code).bytes;
  for (const at of [3, 20, 31, bytes.length - 1]) {
    const t = bytes.slice(); t[at] ^= 1;
    const s = 'VQR1.' + Buffer.from(t).toString('base64url');
    assert.equal(await code(VQR.open(s, v.password)), 'wrong_password', 'byte ' + at);
  }
  const hdr = (i, val) => { const t = bytes.slice(); t[i] = val; return 'VQR1.' + Buffer.from(t).toString('base64url'); };
  assert.equal(await code(VQR.open(hdr(0, 2), v.password)), 'unsupported');
  assert.equal(await code(VQR.open(hdr(1, 30), v.password)), 'unsupported');
  assert.equal(await code(VQR.open(hdr(2, 1), v.password)), 'unsupported');
  assert.equal(await code(VQR.open(hdr(1, 15), v.password)), 'wrong_password', 'in-range change is authenticated');
});

test('vault-qr: input errors', async () => {
  assert.equal(await code(VQR.seal('x', 'short')), 'short_password');
  assert.equal(await code(VQR.seal('', 'long enough password')), 'empty');
  assert.equal(await code(VQR.seal('x'.repeat(501), 'long enough password')), 'too_long');
  assert.equal(await code(VQR.seal('a\u0000b', 'long enough password')), 'bad_content');
  assert.equal(await code(VQR.open('https://example.com', 'x')), 'not_vault_qr');
  assert.equal(await code(VQR.open('VQR1.abc', 'x')), 'damaged');
  assert.equal(await code(VQR.open('VQR1.ab$c', 'x')), 'not_vault_qr');
});

test('vault-qr: classify shows content safely', () => {
  assert.deepEqual(VQR.classify('https://a.example/x'), { kind: 'link', url: 'https://a.example/x', host: 'a.example', secure: true });
  assert.equal(VQR.classify('http://a.example').secure, false);
  assert.equal(VQR.classify('javascript:alert(1)').kind, 'text');
  assert.equal(VQR.classify('https://a b').kind, 'text');
  assert.deepEqual(VQR.classify('WIFI:S:Casa Rossi;T:WPA;P:p\\;ss\\:word;;'), { kind: 'wifi', ssid: 'Casa Rossi', password: 'p;ss:word', security: 'WPA' });
  assert.equal(VQR.classify(VQR.wifiText('a;b', 'p:w')).ssid, 'a;b');
  assert.equal(VQR.classify(VQR.wifiText('a;b', 'p:w')).password, 'p:w');
});

test('vault-qr: QR matrix and SVG', async () => {
  const m = VQR.qrMatrix(vectors[0].link);
  assert.ok(m.size >= 21 && (m.size - 17) % 4 === 0);
  assert.equal(m.dark(0, 0), true); // finder pattern corner
  const svg = VQR.qrSvg(vectors[0].link);
  assert.match(svg, /^<svg [^>]*viewBox="0 0 \d+ \d+"/);
  const longest = VQR.qrMatrix(vectors.find((v) => v.name === 'max-length').link);
  assert.ok(longest.size <= 109, 'max-length code fits in a QR code (version 23)');
  assert.ok(m.size <= 57, 'a short link stays a small QR code');
});

test('QR decoder bounds encoded inputs before deriving a key',()=>{
 assert.equal(VQR.MAX_CODE_BYTES,2063);
 assert.throws(()=>VQR.parse('VQR1.'+'a'.repeat(10000)));
 assert.throws(()=>VQR.parse('x'.repeat(65537)+vectors[0].code));
 for(const n of [62,64,2064]){
   const bytes=new Uint8Array(n);bytes.set([1,16,3]);
   assert.throws(()=>VQR.parse('VQR1.'+Buffer.from(bytes).toString('base64url')));
 }
});

test('QR UI helpers reject unsafe parameters and userinfo URLs',async()=>{
 assert.throws(()=>VQR.qrSvg(vectors[0].link,{moduleSize:'8" onload="bad'}));
 assert.throws(()=>VQR.qrSvg(vectors[0].link,{margin:-1}));
 assert.throws(()=>VQR.wifiText('name','password','WPA;P:other'));
 assert.equal(VQR.classify('https://user:password@example.com').kind,'text');
 assert.equal(await code(VQR.seal('hello','e\u0301'.repeat(5))),'short_password');
});
