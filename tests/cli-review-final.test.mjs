// Regressioni della revisione finale: ogni prova riproduce un difetto osservato davvero.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as E from '../core/vault-engine.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const require = createRequire(import.meta.url);
const bin = path.join(root, 'cli/bin/vault.js');
const PW = 'password-di-prova-2026';

function box(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vault-final-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'a.txt'), 'contenuto');
  const env = { ...process.env, HOME: dir, USERPROFILE: dir, VAULT_SEMPLICE_HOME: path.join(dir, 'state'), VAULT_NO_ACTIVITY: '1', NO_COLOR: '1' };
  const run = (...args) => { const r = spawnSync(process.execPath, [bin, ...args], { cwd: dir, env, encoding: 'utf8', input: '' }); return { code: r.status, text: r.stdout + r.stderr }; };
  const ok = (...args) => { const r = run(...args); assert.equal(r.code, 0, r.text); return r; };
  return { dir, run, ok, at: (n) => path.join(dir, n), read: (n) => fs.readFileSync(path.join(dir, n), 'utf8') };
}

test('open: an existing or impossible output is refused before the only opening is used', (t) => {
  const b = box(t);
  b.ok('create', 'a.txt', '-o', 'one.vault', '--max-opens', '1', '-p', PW);
  fs.writeFileSync(b.at('busy.txt'), 'da conservare');
  fs.mkdirSync(b.at('folder'));
  assert.notEqual(b.run('open', 'one.vault', '-o', 'busy.txt', '-p', PW).code, 0);
  assert.notEqual(b.run('open', 'one.vault', '-o', 'missing/x.txt', '-p', PW).code, 0);
  assert.notEqual(b.run('open', 'one.vault', '-o', 'folder', '--overwrite', '-p', PW).code, 0);
  assert.equal(b.read('busy.txt'), 'da conservare');
  b.ok('open', 'one.vault', '-o', 'good.txt', '-p', PW);
  assert.equal(b.read('good.txt'), 'contenuto');
  assert.notEqual(b.run('open', 'one.vault', '-o', 'again.txt', '-p', PW).code, 0);
});

test('create: limits that a kind of vault cannot apply are refused, not ignored', (t) => {
  const b = box(t);
  b.ok('keygen', '-o', 'k', '-p', PW);
  const pq = ['create', 'a.txt', '--public-key', 'k.vspub', '-o', 'pq.vault'];
  for (const extra of [['--max-opens', '1'], ['--expires', '2099-01-01'], ['--compat'], ['--pdf'], ['--security', 'high'], ['--layers', '5']]) {
    const r = b.run(...pq, ...extra);
    assert.notEqual(r.code, 0, extra.join(' ')); assert.match(r.text, new RegExp(extra[0]));
    assert.equal(fs.existsSync(b.at('pq.vault')), false);
  }
  b.ok(...pq);
  assert.notEqual(b.run('create', 'a.txt', '--core-lock', '--recap-password', PW, '--expires', '2099-01-01').code, 0);
  assert.notEqual(b.run('create', 'a.txt', '--expires', '2020-01-01', '-p', PW).code, 0);
  assert.notEqual(b.run('create', 'a.txt', '--compat', '--security', 'high', '-p', PW).code, 0);
  assert.equal(fs.existsSync(b.at('a.txt.vault')), false);
});

test('stale counter lock: clear message with the path, opening not used', (t) => {
  const b = box(t);
  b.ok('create', 'a.txt', '-o', 'one.vault', '--max-opens', '1', '-p', PW);
  const lock = b.at('state/open-counts.json.lock');
  fs.mkdirSync(lock, { recursive: true });
  const r = b.run('open', 'one.vault', '-o', 'x.txt', '-p', PW);
  assert.notEqual(r.code, 0); assert.match(r.text, /open-counts\.json\.lock/); assert.doesNotMatch(r.text, /EEXIST/);
  fs.rmdirSync(lock);
  b.ok('open', 'one.vault', '-o', 'x.txt', '-p', PW);
});

test('disks without hard links or Unix permissions (FAT32, exFAT): written, never overwritten', (t) => {
  const b = box(t);
  const { writeFileSafe } = require('../cli/src/safe.js');
  const fail = (code) => () => { throw Object.assign(new Error(code), { code }); };
  for (const code of ['EPERM', 'ENOTSUP', 'EISDIR']) {
    const file = b.at(`usb-${code}.txt`);
    t.mock.method(fs, 'linkSync', fail(code)); t.mock.method(fs, 'fchmodSync', fail('EPERM'));
    writeFileSafe(file, 'dati', { overwrite: false });
    assert.equal(fs.readFileSync(file, 'utf8'), 'dati');
    assert.throws(() => writeFileSafe(file, 'altro', { overwrite: false }), { code: 'EEXIST' });
    t.mock.restoreAll();
    // un file comparso tra il controllo e la scrittura resta intatto
    const raced = b.at(`race-${code}.txt`);
    t.mock.method(fs, 'linkSync', (_a, to) => { fs.writeFileSync(to, 'di altri'); fail(code)(); });
    assert.throws(() => writeFileSafe(raced, 'miei', { overwrite: false }), { code: 'EEXIST' });
    t.mock.restoreAll();
    assert.equal(fs.readFileSync(raced, 'utf8'), 'di altri');
  }
  assert.deepEqual(fs.readdirSync(b.dir).filter((n) => n.endsWith('.vault-tmp')), []);
});

test('CLI texts: every key used exists in both languages with the same placeholders', () => {
  const src = fs.readFileSync(path.join(root, 'cli/src/i18n.js'), 'utf8');
  const strings = new Function(`return (${src.slice(src.indexOf('const strings = ') + 16, src.indexOf('let currentLanguage')).trim().replace(/;$/, '')})`)();
  assert.deepEqual(Object.keys(strings.it).sort(), Object.keys(strings.en).sort());
  const holes = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join();
  for (const k of Object.keys(strings.en)) assert.equal(holes(strings.it[k]), holes(strings.en[k]), k);
  for (const f of ['bin/vault.js', ...fs.readdirSync(path.join(root, 'cli/src')).filter((n) => n.endsWith('.js')).map((n) => `src/${n}`)])
    for (const [, k] of fs.readFileSync(path.join(root, 'cli', f), 'utf8').matchAll(/\bt\('([\w.]+)'/g)) assert.ok(k in strings.en, `${f}: ${k}`);
});

test('vector key files: public and private halves match and are usable together', async () => {
  const read = (n) => fs.readFileSync(path.join(root, 'tests/vectors', n), 'utf8');
  for (const [name, version] of [['hyb', 4], ['k768', 2]]) {
    const pub = await E.importPublicKey(read(`${name}.vspub`));
    assert.equal(pub.keyId, E.inspectPrivateKey(read(`${name}.vspriv`)).keyId);
    const vault = await E.encryptForPublicKey(new TextEncoder().encode('ok'), { fileName: 'f' }, read(`${name}.vspub`));
    const opened = await E.openPostQuantum(vault, read(`${name}.vspriv`), 'Vettore-Prova-2026!');
    assert.equal(new TextDecoder().decode(opened.bytes), 'ok'); assert.equal(opened.version, version);
  }
});

test('vectors: one changed byte in any format 2, 3 or 4 vault is refused', async () => {
  const dir = path.join(root, 'tests/vectors');
  const m = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
  for (const e of m.entries.filter((x) => x.version >= 2 && x.file !== 'cl2.vault')) {
    const secrets = { password: e.password };
    if (e.privateKey) secrets.privateKeyText = fs.readFileSync(path.join(dir, e.privateKey), 'utf8');
    if (e.recap) secrets.recapText = fs.readFileSync(path.join(dir, e.recap), 'utf8');
    let bytes = fs.readFileSync(path.join(dir, e.file));
    if (bytes[0] === 0x7b) { // JSON: cambia un carattere in mezzo al testo cifrato
      const j = JSON.parse(bytes); const i = j.ciphertext.length >> 1;
      j.ciphertext = j.ciphertext.slice(0, i) + (j.ciphertext[i] === 'A' ? 'B' : 'A') + j.ciphertext.slice(i + 1); bytes = Buffer.from(JSON.stringify(j));
    } else if (e.note?.includes('base64 text')) {
      const raw = Buffer.from(bytes.toString().replace(/\s/g, ''), 'base64'); raw[raw.length - 20] ^= 1; bytes = Buffer.from(raw.toString('base64'));
    } else { bytes = Buffer.from(bytes); bytes[bytes.length - 20] ^= 1; }
    await assert.rejects(E.openAny(bytes, secrets), undefined, e.file);
  }
});

test('Bash installer: accepts an apostrophe in a file name, leaves no lock after a failed download', { skip: process.platform === 'win32' }, (t) => {
  const b = box(t);
  const home = b.at('home'), src = b.at('src'), pkg = b.at('tree/vault-cli');
  for (const d of [home, src, path.join(pkg, 'bin'), path.join(pkg, 'node_modules/figlet')]) fs.mkdirSync(d, { recursive: true });
  const run = () => spawnSync('bash', [path.join(root, 'cli/install/install.sh')], { encoding: 'utf8', cwd: b.dir, env: { ...process.env, HOME: home, SHELL: '/bin/bash', VAULT_CLI_ALLOW_DEV_SOURCE: '1', VAULT_CLI_BASE_URL: pathToFileURL(src).href } });
  for (let i = 0; i < 2; i += 1) { const r = run(); assert.notEqual(r.status, 0); assert.match(r.stderr, /impossibile scaricare/); }
  assert.deepEqual(fs.readdirSync(path.join(home, '.vault-cli')), []);
  fs.writeFileSync(path.join(pkg, 'bin/vault.js'), 'console.log("9")');
  fs.writeFileSync(path.join(pkg, "node_modules/figlet/Patorjk's Cheese.flf"), 'x');
  const tar = path.join(src, 'vault-cli-aggiornato.tar.gz');
  assert.equal(spawnSync('tar', ['-czf', tar, '-C', b.at('tree'), 'vault-cli']).status, 0);
  fs.writeFileSync(`${tar}.sha256`, createHash('sha256').update(fs.readFileSync(tar)).digest('hex'));
  const r = run(); assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.ok(fs.existsSync(path.join(home, ".vault-cli/node_modules/figlet/Patorjk's Cheese.flf")));
});
