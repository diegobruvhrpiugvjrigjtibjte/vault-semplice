'use strict';
// Scritture e nomi di file sicuri, comuni a tutti i comandi.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const RESERVED = /^(con|prn|aux|nul|conin\$|conout\$|com[0-9¹²³]|lpt[0-9¹²³])([ .]*\.|[ .]*$)/i;
const UNSAFE_CHARS = /[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;
const MAX_NAME_BYTES = 240;
const CHUNK = 64 * 1024 * 1024;

function fileError(code, message, file) {
  const err = new Error(file ? `${message}: ${printable(file)}` : message);
  err.code = code;
  if (file) err.path = file;
  return err;
}

/** Una sola parte di percorso, senza separatori o nomi speciali del sistema. */
function safeSegment(name, platform = process.platform) {
  let s = String(name ?? '').replace(UNSAFE_CHARS, '_').replace(/\//g, '_');
  if (platform === 'win32') {
    s = s.replace(/[<>:"|?*\\]/g, '_').replace(/[. ]+$/, '');
    if (RESERVED.test(s)) s = `_${s}`;
  }
  return s === '.' || s === '..' ? '' : s;
}

function truncateUtf8(value, limit) {
  let out = '', used = 0;
  for (const char of value) {
    const bytes = Buffer.byteLength(char);
    if (used + bytes > limit) break;
    out += char;
    used += bytes;
  }
  return out;
}

function boundedName(name, suffix = '') {
  const ext = path.posix.extname(name);
  const stem = name.slice(0, name.length - ext.length);
  if (Buffer.byteLength(stem + suffix + ext) <= MAX_NAME_BYTES) return stem + suffix + ext;
  const tail = suffix + truncateUtf8(ext, 20);
  return truncateUtf8(stem, MAX_NAME_BYTES - Buffer.byteLength(tail)) + tail;
}

/** Nome proveniente da metadati non fidati: contiene solo il nome, mai un percorso. */
function safeFileName(name, fallback = 'output.bin') {
  function sanitize(value) {
    const base = path.posix.basename(String(value ?? '').replace(/\\/g, '/')).trim();
    let out = safeSegment(base, 'win32');
    if (Buffer.byteLength(out) > MAX_NAME_BYTES) out = boundedName(out);
    // In particolare dopo il troncamento non ricreare nomi riservati o punti/spazi finali.
    return safeSegment(out, 'win32');
  }
  return sanitize(name) || sanitize(fallback) || 'output.bin';
}

function lstatIfPresent(file) {
  try { return fs.lstatSync(file); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return null;
  }
}

/** Suggerisce un percorso libero; NON lo riserva. Per pubblicare senza
 * sovrascrivere si deve poi usare writeFileSafe(..., { overwrite: false }).
 */
function freePath(file) {
  if (!lstatIfPresent(file)) return file;
  const { dir, base } = path.parse(file);
  for (let i = 1; i <= 100000; i += 1) {
    const candidate = path.join(dir, boundedName(base, ` (${i})`));
    if (!lstatIfPresent(candidate)) return candidate;
  }
  throw fileError('EEXIST', 'No available output name', file);
}

/** Scrive tutti i byte, senza bloccarsi se il sistema restituisce zero byte. */
function writeAll(fd, data) {
  const buf = typeof data === 'string' ? Buffer.from(data, 'utf8')
    : ArrayBuffer.isView(data) ? Buffer.from(data.buffer, data.byteOffset, data.byteLength) : null;
  if (!buf) throw new TypeError('Expected a string or byte buffer');
  let done = 0;
  while (done < buf.length) {
    const requested = Math.min(buf.length - done, CHUNK);
    const written = fs.writeSync(fd, buf, done, requested);
    if (!Number.isSafeInteger(written) || written <= 0 || written > requested) {
      throw fileError('EIO', 'Incomplete file write');
    }
    done += written;
  }
}

// Codici con cui FAT32, exFAT e vari dischi di rete dicono "niente hard link" o "niente permessi Unix".
const NO_LINK = new Set(['EPERM', 'EACCES', 'ENOTSUP', 'EOPNOTSUPP', 'ENOSYS', 'EINVAL', 'EISDIR', 'EXDEV', 'EMLINK']);

/** I temporanei nascono gia' 0600: se il disco non ha i permessi Unix il mode non si puo' cambiare, e non e' un errore. */
function chmodIfSupported(fd, mode) {
  if (process.platform === 'win32') return;
  try { fs.fchmodSync(fd, mode); }
  catch (error) { if (!['EPERM', 'ENOTSUP', 'EOPNOTSUPP', 'ENOSYS', 'EINVAL'].includes(error.code)) throw error; }
}

/** Senza hard link: creazione esclusiva ('wx'). Non sovrascrive mai; se fallisce toglie solo il file creato qui. */
function publishExclusive(target, data, mode) {
  let fd = fs.openSync(target, 'wx', 0o600);
  try {
    writeAll(fd, data);
    chmodIfSupported(fd, mode);
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = undefined;
  } catch (error) {
    if (fd !== undefined) try { fs.closeSync(fd); } catch { /* conserva l'errore originale */ }
    try { fs.unlinkSync(target); } catch { /* best effort */ }
    throw error;
  }
}

function ensureRegularTarget(target) {
  const entry = lstatIfPresent(target);
  if (entry?.isSymbolicLink()) throw fileError('ELOOP', 'Refusing symbolic-link output', target);
  if (entry && !entry.isFile()) throw fileError('EINVAL', 'Output is not a regular file', target);
  return entry;
}

function ensureSameDirectory(dir, original) {
  const current = fs.lstatSync(dir);
  if (!current.isDirectory() || current.dev !== original.dev || current.ino !== original.ino) {
    throw fileError('EAGAIN', 'Output directory changed', dir);
  }
}

// La garanzia di persistenza dipende dal filesystem. fsync della directory
// è un ulteriore tentativo su Unix, non una promessa contro ogni crash.
function syncParentBestEffort(dir) {
  if (process.platform === 'win32') return;
  let fd;
  try {
    fd = fs.openSync(dir, fs.constants.O_RDONLY | (fs.constants.O_DIRECTORY || 0));
    fs.fsyncSync(fd);
  } catch { /* alcuni filesystem/sistemi non permettono fsync sulle directory */ }
  finally { if (fd !== undefined) try { fs.closeSync(fd); } catch { /* best effort */ } }
}

/**
 * Scrittura atomica di file regolari: dati in un temporaneo privato nella
 * stessa directory, fsync, pubblicazione. Nessuna scrittura diretta di fallback.
 *
 * Default: mode 0600 su Unix, overwrite true per compatibilità con gli
 * aggiornamenti intenzionali di vault e configurazioni già esistenti.
 * overwrite false: pubblicazione atomica senza sovrascrittura tramite link;
 * sui dischi senza hard link (FAT32, exFAT, alcune reti) usa la creazione esclusiva:
 * non sovrascrive mai, ma un'interruzione di corrente puo' lasciare un file incompleto.
 *
 * Symlink finali e file speciali sono rifiutati. Una directory esplicitamente
 * selezionata tramite link è risolta al suo percorso reale. Node non offre qui
 * operazioni descriptor-relative: non è una difesa assoluta contro un altro
 * processo che può sostituire directory durante la scrittura. Su Windows
 * chmod non sostituisce una politica ACL; scegliere una directory privata.
 */
function writeFileSafe(file, data, options = {}) {
  const requested = path.resolve(file);
  const dir = fs.realpathSync(path.dirname(requested));
  const directory = fs.lstatSync(dir);
  if (!directory.isDirectory()) throw fileError('ENOTDIR', 'Output parent is not a directory', dir);
  const target = path.join(dir, path.basename(requested));
  const existing = ensureRegularTarget(target);
  const overwrite = options.overwrite ?? true;
  if (typeof overwrite !== 'boolean') throw new TypeError('Invalid overwrite option');
  if (!overwrite && existing) throw fileError('EEXIST', 'Output already exists', target);
  const mode = options.mode ?? 0o600;
  if (!Number.isSafeInteger(mode) || mode < 0 || mode > 0o777) throw new TypeError('Invalid file mode');

  const tmp = path.join(dir, `.${crypto.randomBytes(16).toString('hex')}.vault-tmp`);
  let fd, created = false;
  try {
    fd = fs.openSync(tmp, 'wx', 0o600);
    created = true;
    writeAll(fd, data);
    chmodIfSupported(fd, mode);
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = undefined;

    for (let attempt = 0; ; attempt += 1) {
      ensureSameDirectory(dir, directory);
      ensureRegularTarget(target);
      try {
        if (overwrite) fs.renameSync(tmp, target);
        else fs.linkSync(tmp, target); // EEXIST non può sovrascrivere la destinazione.
        break;
      } catch (error) {
        if (!overwrite && NO_LINK.has(error.code)) { publishExclusive(target, data, mode); break; }
        if (attempt >= 10 || !['EPERM', 'EACCES', 'EBUSY'].includes(error.code)) throw error;
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
      }
    }
    if (overwrite) created = false; // rename ha già rimosso il nome temporaneo.
    else { fs.unlinkSync(tmp); created = false; }
    syncParentBestEffort(dir);
  } finally {
    if (fd !== undefined) try { fs.closeSync(fd); } catch { /* non mascherare l'errore originale */ }
    if (created) try { fs.unlinkSync(tmp); } catch { /* cleanup best effort */ }
  }
}

/** Testo non fidato, senza sequenze di controllo e indicatori bidi invisibili. */
const printable = (text) => String(text ?? '').replace(UNSAFE_CHARS, '\ufffd');

/** Reads a regular file with a byte limit BEFORE allocating. Symlinks on
 * intentionally selected INPUTS are allowed; nonregular descriptors are not. */
function readFileBounded(file, maxBytes) {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 0) throw new TypeError('Invalid input limit');
  const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NONBLOCK || 0));
  try {
    const st = fs.fstatSync(fd);
    if (!st.isFile()) throw fileError('EINVAL', 'Input is not a regular file', file);
    if (!Number.isSafeInteger(st.size) || st.size > maxBytes) throw fileError('EFBIG', 'Input exceeds size limit', file);
    const buf = Buffer.allocUnsafe(st.size);
    let at = 0;
    while (at < buf.length) {
      const n = fs.readSync(fd, buf, at, Math.min(buf.length - at, CHUNK), at);
      if (n <= 0) throw fileError('EIO', 'Input changed during read', file);
      at += n;
    }
    if (fs.readSync(fd, Buffer.alloc(1), 0, 1, at)) throw fileError('EAGAIN', 'Input grew during read', file);
    return buf;
  } finally { fs.closeSync(fd); }
}

/** Detects a matching path or existing inode; output must not destroy an input. */
function sameFile(a, b) {
  if (path.resolve(a) === path.resolve(b)) return true;
  try {
    const x = fs.statSync(a), y = fs.statSync(b);
    return x.ino !== 0 && x.dev === y.dev && x.ino === y.ino;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return false;
  }
}

module.exports = { safeSegment, safeFileName, freePath, writeAll, writeFileSafe, readFileBounded, sameFile, printable };
