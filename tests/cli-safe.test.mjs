import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { safeSegment, safeFileName, freePath, writeAll, writeFileSafe, printable } = require('../cli/src/safe.js');

function sandbox(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vs-safe-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}
const temps = (dir) => fs.readdirSync(dir).filter((name) => name.endsWith('.vault-tmp'));

test('portable file names cannot introduce paths, control characters or reserved Windows names', () => {
  assert.equal(safeFileName('../../notes.txt'), 'notes.txt');
  assert.equal(safeFileName('..\\..\\notes.txt'), 'notes.txt');
  assert.equal(safeFileName('CON.txt'), '_CON.txt');
  assert.equal(safeFileName('CON .txt'), '_CON .txt');
  assert.equal(safeSegment('a/b', 'linux'), 'a_b');
  assert.equal(safeSegment('..', 'linux'), '');
  assert.equal(safeFileName('a\u202eb.txt'), 'a_b.txt');
  assert.equal(safeFileName(''), 'output.bin');
  assert.equal(safeFileName('', '../../alternative.bin'), 'alternative.bin');
  assert.equal(safeFileName('', '..'), 'output.bin');
});

test('long Unicode filename is valid UTF-8 and fits the byte budget', () => {
  const name = safeFileName('😀'.repeat(150) + '.txt');
  assert.ok(Buffer.byteLength(name) <= 240);
  assert.ok(name.endsWith('.txt'));
  assert.equal(Buffer.from(name).toString('utf8'), name);
});

test('freePath preserves extension and does not mistake filesystem errors for absence', (t) => {
  const dir = sandbox(t);
  const target = path.join(dir, 'a.longextensionlongextension');
  fs.writeFileSync(target, 'old');
  assert.equal(freePath(target), path.join(dir, 'a (1).longextensionlongextension'));
  const original = fs.lstatSync;
  t.mock.method(fs, 'lstatSync', function (p, ...args) {
    if (p === target) throw Object.assign(new Error('permission denied'), { code: 'EACCES' });
    return original.call(fs, p, ...args);
  });
  assert.throws(() => freePath(target), { code: 'EACCES' });
});

test('freePath collision with a long Unicode name remains within the limit', (t) => {
  const dir = sandbox(t);
  const target = path.join(dir, safeFileName('😀'.repeat(100) + '.txt'));
  fs.writeFileSync(target, 'old');
  const next = freePath(target);
  assert.ok(Buffer.byteLength(path.basename(next)) <= 240);
  assert.ok(next.endsWith(' (1).txt'));
});

test('writeAll handles typed array offsets and simulated partial writes', (t) => {
  const dir = sandbox(t), target = path.join(dir, 'bytes');
  const fd = fs.openSync(target, 'wx');
  const original = fs.writeSync;
  try {
    t.mock.method(fs, 'writeSync', (handle, data, offset, length) =>
      original.call(fs, handle, data, offset, Math.min(length, 2)));
    const data = Uint8Array.from([99, 1, 2, 3, 4, 99]);
    writeAll(fd, data.subarray(1, 5));
  } finally { fs.closeSync(fd); }
  assert.deepEqual(fs.readFileSync(target), Buffer.from([1, 2, 3, 4]));
});

test('writeAll rejects zero-progress writes rather than spinning indefinitely', (t) => {
  const dir = sandbox(t), target = path.join(dir, 'zero');
  const fd = fs.openSync(target, 'wx');
  const original = fs.writeSync;
  let once = false;
  try {
    t.mock.method(fs, 'writeSync', (...args) => {
      if (!once) { once = true; return 0; }
      return original.call(fs, ...args);
    });
    assert.throws(() => writeAll(fd, 'x'), { code: 'EIO' });
  } finally { fs.closeSync(fd); }
});

test('new and replacement regular files use private Unix permissions by default', { skip: process.platform === 'win32' }, (t) => {
  const dir = sandbox(t), target = path.join(dir, 'plain');
  const umask = process.umask(0o022);
  try {
    writeFileSafe(target, 'synthetic');
    assert.equal(fs.statSync(target).mode & 0o777, 0o600);
    fs.chmodSync(target, 0o644);
    writeFileSafe(target, 'replacement');
    assert.equal(fs.statSync(target).mode & 0o777, 0o600);
  } finally { process.umask(umask); }
  assert.equal(fs.readFileSync(target, 'utf8'), 'replacement');
  assert.deepEqual(temps(dir), []);
});

test('explicit file mode on Unix and ordinary replacement remain supported', { skip: process.platform === 'win32' }, (t) => {
  const dir = sandbox(t), target = path.join(dir, 'public');
  writeFileSafe(target, Buffer.from('old'), { mode: 0o644 });
  assert.equal(fs.statSync(target).mode & 0o777, 0o644);
  writeFileSafe(target, 'new', { mode: 0o640 });
  assert.equal(fs.statSync(target).mode & 0o777, 0o640);
  assert.equal(fs.readFileSync(target, 'utf8'), 'new');
});

test('rejects invalid mode without changing an existing file', (t) => {
  const dir = sandbox(t), target = path.join(dir, 'state');
  fs.writeFileSync(target, 'old');
  assert.throws(() => writeFileSafe(target, 'new', { mode: 0o4777 }), TypeError);
  assert.equal(fs.readFileSync(target, 'utf8'), 'old');
  assert.deepEqual(temps(dir), []);
});

test('final symlink is rejected, external sentinel remains unchanged', (t) => {
  const dir = sandbox(t), original = path.join(dir, 'sentinel'), target = path.join(dir, 'link');
  fs.writeFileSync(original, 'original');
  try { fs.symlinkSync(original, target, 'file'); }
  catch (error) { if (['EPERM', 'EACCES', 'ENOSYS'].includes(error.code)) return t.skip('symlink not available'); throw error; }
  assert.throws(() => writeFileSafe(target, 'replacement'), { code: 'ELOOP' });
  assert.equal(fs.readFileSync(original, 'utf8'), 'original');
  assert.ok(fs.lstatSync(target).isSymbolicLink());
});

test('replacement of a hard-linked name does not alter the other name', (t) => {
  const dir = sandbox(t), original = path.join(dir, 'sentinel'), target = path.join(dir, 'other');
  fs.writeFileSync(original, 'original');
  try { fs.linkSync(original, target); }
  catch (error) { if (['EPERM', 'EACCES', 'ENOSYS', 'ENOTSUP'].includes(error.code)) return t.skip('hard links not available'); throw error; }
  writeFileSafe(target, 'replacement');
  assert.equal(fs.readFileSync(original, 'utf8'), 'original');
  assert.equal(fs.readFileSync(target, 'utf8'), 'replacement');
});

test('overwrite false preserves an existing target', (t) => {
  const dir = sandbox(t), target = path.join(dir, 'existing');
  fs.writeFileSync(target, 'sentinel');
  assert.throws(() => writeFileSafe(target, 'new', { overwrite: false }), { code: 'EEXIST' });
  assert.equal(fs.readFileSync(target, 'utf8'), 'sentinel');
  assert.deepEqual(temps(dir), []);
});

test('overwrite false safely publishes a new file when hard links are supported', (t) => {
  const dir = sandbox(t), target = path.join(dir, 'new');
  const probe = path.join(dir, 'probe'), link = path.join(dir, 'probe-link');
  fs.writeFileSync(probe, 'test');
  try { fs.linkSync(probe, link); }
  catch (error) { if (['EPERM', 'EACCES', 'ENOSYS', 'ENOTSUP'].includes(error.code)) return t.skip('hard links not available'); throw error; }
  writeFileSafe(target, 'new data', { overwrite: false });
  assert.equal(fs.readFileSync(target, 'utf8'), 'new data');
  assert.deepEqual(temps(dir), []);
});

test('a concurrent destination created just before publication is not overwritten', (t) => {
  const dir = sandbox(t), target = path.join(dir, 'race');
  const original = fs.linkSync;
  t.mock.method(fs, 'linkSync', (from, to) => {
    fs.writeFileSync(to, 'concurrent writer', { flag: 'wx' });
    return original.call(fs, from, to);
  });
  assert.throws(() => writeFileSafe(target, 'mine', { overwrite: false }), { code: 'EEXIST' });
  assert.equal(fs.readFileSync(target, 'utf8'), 'concurrent writer');
  assert.deepEqual(temps(dir), []);
});

test('failed write preserves old destination and cleans the temporary file', (t) => {
  const dir = sandbox(t), target = path.join(dir, 'state');
  fs.writeFileSync(target, 'old');
  t.mock.method(fs, 'writeSync', () => { throw Object.assign(new Error('disk full'), { code: 'ENOSPC' }); });
  assert.throws(() => writeFileSafe(target, 'new'), { code: 'ENOSPC' });
  assert.equal(fs.readFileSync(target, 'utf8'), 'old');
  assert.deepEqual(temps(dir), []);
});

test('temporary-file creation failure does not fall back to a direct write', (t) => {
  const dir = sandbox(t), target = path.join(dir, 'state');
  fs.writeFileSync(target, 'old');
  const original = fs.openSync;
  t.mock.method(fs, 'openSync', (file, ...args) => {
    if (String(file).endsWith('.vault-tmp')) throw Object.assign(new Error('permission denied'), { code: 'EACCES' });
    return original.call(fs, file, ...args);
  });
  assert.throws(() => writeFileSafe(target, 'new'), { code: 'EACCES' });
  assert.equal(fs.readFileSync(target, 'utf8'), 'old');
  assert.deepEqual(temps(dir), []);
});

test('refuses regular-file output to a directory', (t) => {
  const dir = sandbox(t);
  const target = path.join(dir, 'directory');
  fs.mkdirSync(target);
  assert.throws(() => writeFileSafe(target, 'x'), { code: 'EINVAL' });
});

test('terminal text filters control and bidirectional characters', () => {
  assert.equal(printable('a\u001b\u009b\u202e\u200fb'), 'a����b');
  assert.equal(printable('città 😃'), 'città 😃');
});
