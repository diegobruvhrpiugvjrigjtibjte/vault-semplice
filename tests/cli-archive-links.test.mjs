// CLI archive extraction must never write outside the destination folder, even when the
// destination already contains a symbolic link or a Windows junction pointing elsewhere.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { extractEntries } = require('../cli/src/archive.js');
const entry = (name, text) => ({ name, data: Buffer.from(text).toString('base64') });
const linkType = process.platform === 'win32' ? 'junction' : 'dir';

function sandbox() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vs-archive-'));
  const dest = path.join(tmp, 'dest');
  const outside = path.join(tmp, 'outside');
  fs.mkdirSync(dest);
  fs.mkdirSync(outside);
  return { tmp, dest, outside, done: () => fs.rmSync(tmp, { recursive: true, force: true }) };
}

test('a link inside the destination folder is not followed', () => {
  const s = sandbox();
  try {
    fs.symlinkSync(s.outside, path.join(s.dest, 'link'), linkType);
    assert.throws(() => extractEntries({ entries: [entry('link/evil.txt', 'x')] }, s.dest));
    assert.equal(fs.existsSync(path.join(s.outside, 'evil.txt')), false);
    assert.throws(() => extractEntries({ entries: [entry('link/sub/deep.txt', 'x')] }, s.dest));
    assert.equal(fs.existsSync(path.join(s.outside, 'sub')), false);
  } finally { s.done(); }
});

test('a link in place of the file is not followed', () => {
  const s = sandbox();
  try {
    fs.symlinkSync(s.outside, path.join(s.dest, 'name.txt'), linkType);
    assert.throws(() => extractEntries({ entries: [entry('name.txt', 'x')] }, s.dest));
    assert.deepEqual(fs.readdirSync(s.outside), []);
  } finally { s.done(); }
});

test('paths with .. or absolute paths are refused', () => {
  const s = sandbox();
  try {
    assert.throws(() => extractEntries({ entries: [entry('../evil.txt', 'x')] }, s.dest));
    assert.throws(() => extractEntries({ entries: [entry('a/../../evil.txt', 'x')] }, s.dest));
    assert.equal(fs.existsSync(path.join(s.tmp, 'evil.txt')), false);
  } finally { s.done(); }
});

test('normal extraction: subfolders, Unicode names, overwrite', () => {
  const s = sandbox();
  try {
    const out = path.join(s.dest, 'nuova');
    extractEntries({ entries: [entry('a.txt', 'uno'), entry('docs/città/b.txt', 'due')] }, out);
    assert.equal(fs.readFileSync(path.join(out, 'a.txt'), 'utf8'), 'uno');
    assert.equal(fs.readFileSync(path.join(out, 'docs', 'città', 'b.txt'), 'utf8'), 'due');
    extractEntries({ entries: [entry('a.txt', 'tre')] }, out, '', { overwrite: true });
    assert.equal(fs.readFileSync(path.join(out, 'a.txt'), 'utf8'), 'tre');
  } finally { s.done(); }
});

test('a destination folder that is itself a link is allowed (the user chose it)', () => {
  const s = sandbox();
  try {
    const linked = path.join(s.tmp, 'linked-dest');
    fs.symlinkSync(s.outside, linked, linkType);
    extractEntries({ entries: [entry('ok.txt', 'ok')] }, linked);
    assert.equal(fs.readFileSync(path.join(s.outside, 'ok.txt'), 'utf8'), 'ok');
  } finally { s.done(); }
});
