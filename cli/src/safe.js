'use strict';
// Scritture sicure e nomi di file sicuri, comuni a tutti i comandi.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const RESERVED = /^(con|prn|aux|nul|conin\$|conout\$|com[0-9¹²³]|lpt[0-9¹²³])(\.|$)/i;

/** Una parte di percorso che si può creare su questo sistema ('' se non resta nulla). */
function safeSegment(name, platform = process.platform) {
  let s = String(name ?? '').replace(/[\u0000-\u001f\u007f]/g, '_');
  if (platform === 'win32') {
    s = s.replace(/[<>:"|?*\\/]/g, '_').replace(/[. ]+$/, '');
    if (RESERVED.test(s)) s = `_${s}`;
  }
  return s;
}

/**
 * Nome di file sicuro preso dai metadati di un vault: solo il nome, senza cartelle,
 * cosi' un vault ricevuto da altri non puo' scrivere fuori dalla cartella corrente.
 */
function safeFileName(name, fallback = 'output.bin') {
  const base = path.posix.basename(String(name || '').replace(/\\/g, '/')).replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '_').trim();
  let out = safeSegment(base, 'win32');
  if (Buffer.byteLength(out) > 240) {
    const ext = path.extname(out).slice(0, 20);
    let stem = out.slice(0, out.length - path.extname(out).length);
    while (Buffer.byteLength(stem + ext) > 240) stem = [...stem].slice(0, -1).join('');
    out = stem + ext;
  }
  return out && out !== '.' && out !== '..' ? out : fallback;
}

/** Il primo percorso libero: "nome.txt", poi "nome (1).txt", "nome (2).txt"... */
function freePath(file) {
  const taken = (p) => { try { fs.lstatSync(p); return true; } catch { return false; } };
  if (!taken(file)) return file;
  const { dir, name, ext } = path.parse(file);
  for (let i = 1; ; i += 1) {
    const candidate = path.join(dir, `${name} (${i})${ext}`);
    if (!taken(candidate)) return candidate;
  }
}

/** Scrive tutti i byte (fs.writeSync può scriverne solo una parte). */
function writeAll(fd, data) {
  const buf = typeof data === 'string' ? Buffer.from(data, 'utf8') : data;
  let done = 0;
  while (done < buf.length) done += fs.writeSync(fd, buf, done, Math.min(buf.length - done, 64 * 1024 * 1024));
}

/**
 * Scrive un file in modo che un'interruzione (disco pieno, computer spento) non lasci mai un file a
 * metà al posto di quello di prima: file temporaneo nella stessa cartella, poi rinomina.
 */
function writeFileSafe(file, data, options = {}) {
  let target = path.resolve(file);
  let old = null;
  try { target = fs.realpathSync(target); old = fs.statSync(target); } catch { /* nuovo */ }
  if (old && !old.isFile()) { fs.writeFileSync(file, data); return; } // es. /dev/stdout
  const mode = options.mode ?? (old ? old.mode & 0o777 : 0o666);
  const tmp = path.join(path.dirname(target), `.${crypto.randomBytes(6).toString('hex')}.vault-tmp`);
  let fd;
  try { fd = fs.openSync(tmp, 'wx', mode); } catch (error) {
    // cartella in cui non si possono creare file, ma il file esiste ed è scrivibile
    if (old && ['EACCES', 'EPERM', 'EROFS'].includes(error.code)) { fs.writeFileSync(target, data); return; }
    if (error.path) error.message = error.message.replace(error.path, target);
    throw error;
  }
  try {
    try { writeAll(fd, data); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    if (old && process.platform !== 'win32') fs.chmodSync(tmp, mode);
    for (let attempt = 0; ; attempt += 1) {
      try { fs.renameSync(tmp, target); break; } catch (error) {
        // su Windows un antivirus può tenere aperto il file per un attimo
        if (attempt >= 10 || !['EPERM', 'EACCES', 'EBUSY'].includes(error.code)) throw error;
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
      }
    }
  } catch (error) {
    try { fs.unlinkSync(tmp); } catch { /* già rinominato o mai creato */ }
    throw error;
  }
}

/** Testo preso da un file, mostrato senza far eseguire al terminale i suoi codici di controllo. */
const printable = (text) => String(text ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, '\ufffd');

module.exports = { safeSegment, safeFileName, freePath, writeAll, writeFileSafe, printable };
