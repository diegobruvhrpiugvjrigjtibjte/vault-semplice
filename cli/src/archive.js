'use strict';
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const crypto = require('node:crypto');
const { encryptVault, decryptVault } = require('./crypto');
const { promptPassword } = require('./prompt');
const { t } = require('./i18n');
const { safeSegment, freePath, writeAll, writeFileSafe } = require('./safe');

// Un archivio e' un unico testo JSON: oltre questa misura Node.js non puo' crearlo ne' leggerlo.
const MAX_TEXT = require('node:buffer').constants.MAX_STRING_LENGTH;
const MAX_ARCHIVE_BYTES = Math.floor((MAX_TEXT * 3) / 4) - 8 * 1024 * 1024;

/**
 * File di una cartella. Dentro la cartella si seguono solo i collegamenti a file; collegamenti a cartelle
 * (possono formare un giro infinito), collegamenti rotti e file speciali (pipe, socket) si saltano
 * e finiscono in `skipped`.
 */
function walk(root, base = root, skipped = []) {
  const stat = fs.statSync(root);
  if (stat.isFile()) return [{ source: root, name: path.relative(base, root) || path.basename(root), stat }];
  if (!stat.isDirectory()) { skipped.push(root); return []; }
  return fs.readdirSync(root, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(root, entry.name);
    if (entry.isDirectory()) return walk(full, base, skipped);
    let info = null;
    try { info = fs.statSync(full); } catch (error) { if (!entry.isSymbolicLink()) throw error; }
    if (!info || !info.isFile()) { skipped.push(full); return []; }
    return [{ source: full, name: path.relative(base, full), stat: info }];
  });
}

function normalizeName(name) {
  const normalized = String(name).replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalized || normalized.split('/').includes('..')) throw new Error(t('archive.invalidPath', { name }));
  return normalized;
}

function keyMaterial(password, keyFile) {
  if (!keyFile) return password;
  if (!fs.existsSync(keyFile)) throw new Error(t('archive.keyFileNotFound', { path: keyFile }));
  const digest = crypto.createHash('sha512').update(fs.readFileSync(keyFile)).digest('hex');
  return `${password}\u0000keyfile:${digest}`;
}

function packEntries(inputs, skipped = []) {
  const seen = new Set();
  const entries = [];
  let total = 0;
  for (const input of inputs) {
    if (!fs.existsSync(input)) throw new Error(t('archive.inputNotFound', { input }));
    const stat = fs.statSync(input);
    const base = path.dirname(path.resolve(input));
    if (!stat.isFile() && !stat.isDirectory()) throw new Error(t('archive.inputNotFound', { input }));
    for (const item of walk(path.resolve(input), base, skipped)) {
      let name = normalizeName(item.name);
      if (seen.has(name)) name = uniqueName(name, seen);
      seen.add(name);
      // Read the file once: hashing and base64-encoding the same buffer
      // avoids reading every file from disk twice (the original version
      // called fs.readFileSync(item.source) separately for each).
      total += item.stat.size;
      if (total > MAX_ARCHIVE_BYTES) throw new Error(t('archive.tooLarge'));
      const data = fs.readFileSync(item.source);
      entries.push({
        name,
        size: data.length,
        modifiedAt: item.stat.mtime.toISOString(),
        sha256: crypto.createHash('sha256').update(data).digest('hex'),
        data: data.toString('base64'),
      });
    }
  }
  return entries;
}

/** "cartella/nome (1).txt": un nome che non c'e' ancora nell'archivio. */
function uniqueName(name, taken) {
  const { dir, name: stem, ext } = path.posix.parse(name);
  for (let i = 1; ; i += 1) {
    const candidate = `${dir ? `${dir}/` : ''}${stem} (${i})${ext}`;
    if (!taken.has(candidate)) return candidate;
  }
}

/** Aggiunge file a un archivio aperto: uno con lo stesso nome viene aggiornato, non duplicato. */
function addEntries(archive, inputs, skipped = []) {
  const added = packEntries(inputs, skipped);
  const names = new Set(added.map((entry) => entry.name));
  archive.entries = [...archive.entries.filter((entry) => !names.has(entry.name)), ...added];
  return added;
}

/** Rinomina un file dell'archivio; il nome nuovo deve essere valido e non ancora usato. */
function renameEntry(archive, oldName, newName) {
  const entry = archive.entries.find((candidate) => candidate.name === oldName);
  if (!entry) throw new Error(t('archive.notFoundInArchive'));
  const name = normalizeName(newName);
  if (name !== oldName && archive.entries.some((candidate) => candidate.name === name)) throw new Error(t('archive.nameExists', { name }));
  entry.name = name;
  return entry;
}

function encodeArchive(entries, metadata = {}) {
  const raw = Buffer.from(JSON.stringify({ format: 'vault-semplice-archive', version: 2, entries, metadata }), 'utf8');
  return zlib.gzipSync(raw, { level: 9 });
}

function decodeArchive(buffer) {
  let data;
  // maxOutputLength: un archivio fatto apposta per "esplodere" non deve riempire la memoria
  try { data = JSON.parse(zlib.gunzipSync(buffer, { maxOutputLength: MAX_TEXT }).toString('utf8')); } catch { throw new Error(t('archive.invalidV2')); }
  if (data?.format !== 'vault-semplice-archive' || !Array.isArray(data.entries)) throw new Error(t('archive.unrecognizedV2'));
  const valid = data.entries.every((e) => e && typeof e === 'object' && typeof e.name === 'string' && e.name && typeof e.data === 'string');
  if (!valid) throw new Error(t('archive.unrecognizedV2'));
  if (!data.metadata || typeof data.metadata !== 'object' || Array.isArray(data.metadata)) data.metadata = {};
  for (const e of data.entries) if (!Number.isSafeInteger(e.size) || e.size < 0) e.size = Buffer.byteLength(e.data, 'base64');
  return data;
}

async function readArchive(vaultFile, password, keyFile) {
  if (!fs.existsSync(vaultFile)) throw new Error(t('archive.notFound', { file: vaultFile }));
  const data = fs.readFileSync(vaultFile);
  const secret = keyMaterial(password || await promptPassword(), keyFile);
  const opened = await decryptVault(data, secret);
  // "vault" = metadati dell'archivio (dentro la cifratura nel formato 4), riusati da writeArchive
  return { vault: opened.meta, secret, archive: decodeArchive(opened.bytes) };
}

async function writeArchive(vaultFile, archive, secret, originalVault = null, options = {}) {
  const packed = encodeArchive(archive.entries, archive.metadata);
  // Riscrivendo un archivio si passa sempre al formato 4, mantenendo livello, scadenza
  // e numero massimo di aperture dell'originale (originalVault = metadati da readArchive).
  const original = originalVault || {};
  const level = ['standard', 'alta', 'massima'].includes(original.securityLevel) ? original.securityLevel : undefined;
  const { data } = await encryptVault(packed, path.basename(vaultFile, '.vault'), 'application/x-vault-archive', secret, {
    securityLevel: level,
    expiresAt: original.expiresAt,
    maxOpens: original.maxOpens,
    ...options,
  });
  writeFileSafe(vaultFile, data);
  return data;
}

async function createArchive(inputs, opts = {}) {
  const password = opts.password || await promptPassword(t('action.setPassword'));
  if (!password) throw new Error(t('archive.emptyPassword'));
  const secret = keyMaterial(password, opts.keyFile);
  const skipped = [];
  const entries = packEntries(inputs, skipped);
  // path.resolve: anche "vault folder ." ha un nome
  const output = opts.output || `${path.basename(path.resolve(inputs[0])) || 'archive'}.vault`;
  const archive = { entries, metadata: { createdAt: new Date().toISOString(), tags: opts.tags || [], favorites: [] } };
  await writeArchive(output, archive, secret, null, opts.crypto || {});
  return { output, entries, skipped, originalBytes: entries.reduce((n, e) => n + e.size, 0), vaultBytes: fs.statSync(output).size };
}

function safeOutput(root, name) {
  const base = path.resolve(root);
  // Ogni parte del percorso diventa un nome che questo sistema sa creare (su Windows niente "a:b", "CON", "nome.")
  const parts = normalizeName(name).split('/').filter((part) => part && part !== '.').map((part) => safeSegment(part));
  if (!parts.length || parts.some((part) => !part || part === '.' || part === '..')) throw new Error(t('archive.unsafeExtractPath'));
  const output = path.resolve(base, ...parts);
  if (!output.startsWith(base.endsWith(path.sep) ? base : `${base}${path.sep}`)) throw new Error(t('archive.unsafeExtractPath'));
  return output;
}

/**
 * Crea le cartelle del percorso una alla volta senza mai seguire un collegamento simbolico o una
 * junction: se nella cartella di destinazione c'è un collegamento, l'estrazione si ferma invece di
 * scrivere fuori. realRoot = percorso reale della cartella di destinazione.
 */
function ensureDirNoFollow(realRoot, relativeDir) {
  let current = realRoot;
  for (const part of relativeDir.split(path.sep).filter(Boolean)) {
    current = path.join(current, part);
    let st = null;
    try { st = fs.lstatSync(current); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    if (!st) { fs.mkdirSync(current); continue; }
    if (st.isSymbolicLink() || !st.isDirectory()) throw new Error(t('archive.unsafeExtractPath'));
  }
  // seconda difesa: il percorso reale della cartella deve restare dentro la destinazione
  const real = fs.realpathSync.native(current);
  if (real !== realRoot && !real.startsWith(realRoot.endsWith(path.sep) ? realRoot : `${realRoot}${path.sep}`)) throw new Error(t('archive.unsafeExtractPath'));
  return real;
}

/** Scrive il file senza seguire un collegamento già presente al suo posto. */
function writeNoFollow(file, data) {
  let st = null;
  try { st = fs.lstatSync(file); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (st && (st.isSymbolicLink() || !st.isFile())) throw new Error(t('archive.unsafeExtractPath'));
  const { O_WRONLY, O_CREAT, O_TRUNC, O_NOFOLLOW = 0 } = fs.constants;
  const fd = fs.openSync(file, O_WRONLY | O_CREAT | O_TRUNC | O_NOFOLLOW, 0o644);
  try { writeAll(fd, data); } finally { fs.closeSync(fd); }
}

function extractEntries(archive, outputDir, filter = '') {
  const query = String(filter || '').toLowerCase();
  const selected = archive.entries.filter((e) => !query || e.name.toLowerCase().includes(query));
  const base = path.resolve(outputDir);
  fs.mkdirSync(base, { recursive: true });
  const realRoot = fs.realpathSync.native(base);
  // Prima si controllano tutti i percorsi: un archivio con un nome non valido non lascia l'estrazione a meta'
  const planned = selected.map((entry) => ({ entry, output: safeOutput(base, entry.name) }));
  const written = new Set();
  for (const { entry, output } of planned) {
    const dir = ensureDirNoFollow(realRoot, path.relative(base, path.dirname(output)));
    let target = path.join(dir, path.basename(output));
    // "A.txt" e "a.txt" (archivio fatto su Linux) su Windows e macOS sono lo stesso file: nessuno dei due va perso
    if (written.has(target.normalize('NFC').toLowerCase()) && fs.existsSync(target)) target = freePath(target);
    writeNoFollow(target, Buffer.from(entry.data, 'base64'));
    written.add(target.normalize('NFC').toLowerCase());
  }
  return selected;
}

function verifyEntries(archive) {
  return archive.entries.map((entry) => ({
    name: entry.name,
    ok: crypto.createHash('sha256').update(Buffer.from(entry.data, 'base64')).digest('hex') === entry.sha256,
  }));
}

module.exports = { createArchive, readArchive, writeArchive, packEntries, addEntries, renameEntry, extractEntries, verifyEntries, keyMaterial };
