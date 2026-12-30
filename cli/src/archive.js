'use strict';
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const crypto = require('node:crypto');
const { encryptVault, decryptVault, consumeLegacyOpen, seedOpenCount } = require('./crypto');
const { promptPassword } = require('./prompt');
const { t } = require('./i18n');
const { safeSegment, freePath, writeFileSafe, readFileBounded, sameFile } = require('./safe');

// Un archivio e' un unico testo JSON: oltre questa misura Node.js non puo' crearlo ne' leggerlo.
const MAX_TEXT = require('node:buffer').constants.MAX_STRING_LENGTH;
const MAX_ARCHIVE_BYTES = Math.floor((MAX_TEXT * 3) / 4) - 8 * 1024 * 1024;

/**
 * File di una cartella. Collegamenti simbolici (file o directory) e file speciali
 * vengono saltati per non includere dati esterni alla selezione
 * e finiscono in `skipped`.
 */
function walk(root, base = root, skipped = []) {
  const stat = fs.lstatSync(root);
  if (stat.isSymbolicLink()) { skipped.push(root); return []; }
  if (stat.isFile()) return [{ source: root, name: path.relative(base, root) || path.basename(root), stat }];
  if (!stat.isDirectory()) { skipped.push(root); return []; }
  return fs.readdirSync(root, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(root, entry.name);
    if (entry.isDirectory()) return walk(full, base, skipped);
    let info = null;
    try { info = fs.lstatSync(full); } catch (error) { if (!entry.isSymbolicLink()) throw error; }
    if (!info || !info.isFile()) { skipped.push(full); return []; }
    return [{ source: full, name: path.relative(base, full), stat: info }];
  });
}

function normalizeName(name) {
  const normalized = String(name).replace(/\\/g, '/');
  if (normalized.startsWith('/') || /^[A-Za-z]:/.test(normalized)) throw new Error(t('archive.invalidPath', { name }));
  if (!normalized || normalized.split('/').includes('..')) throw new Error(t('archive.invalidPath', { name }));
  return normalized;
}

function validateNewPassword(password) {
  if (typeof password !== 'string' || password.normalize('NFC').length < 10) throw new Error(t('crypto.weakPassword'));
  return password;
}

/** Password nuova: se la si scrive a mano va ripetuta, perche' un errore di battitura chiuderebbe l'archivio per sempre. */
async function askNewPassword(given, question) {
  if (given !== undefined && given !== null) return validateNewPassword(given);
  const interactive = Boolean(process.stdin.isTTY);
  const password = validateNewPassword(await promptPassword(question));
  if (interactive && password !== await promptPassword(t('action.confirmPassword'))) throw new Error(t('action.passwordMismatch'));
  return password;
}

function keyMaterial(password, keyFile) {
  if (!keyFile) return password;
  if (!fs.existsSync(keyFile)) throw new Error(t('archive.keyFileNotFound', { path: keyFile }));
  const digest = crypto.createHash('sha512').update(readFileBounded(keyFile, 64 * 1024 * 1024)).digest('hex');
  return `${password}\u0000keyfile:${digest}`;
}

function packEntries(inputs, skipped = []) {
  const seen = new Set();
  const entries = [];
  let total = 0;
  for (const input of inputs) {
    if (!fs.existsSync(input)) throw new Error(t('archive.inputNotFound', { input }));
    const stat = fs.lstatSync(input);
    if (stat.isSymbolicLink()) { skipped.push(input); continue; }
    const base = path.dirname(path.resolve(input));
    if (!stat.isFile() && !stat.isDirectory()) throw new Error(t('archive.inputNotFound', { input }));
    for (const item of walk(path.resolve(input), base, skipped)) {
      let name = normalizeName(item.name);
      if (seen.has(name)) name = uniqueName(name, seen);
      seen.add(name);
      // Read the file once: hashing and base64-encoding the same buffer
      // avoids reading every file from disk twice (the original version
      // called fs.readFileSync(item.source) separately for each).
      if (total + item.stat.size > MAX_ARCHIVE_BYTES) throw new Error(t('archive.tooLarge'));
      const data = readFileBounded(item.source, MAX_ARCHIVE_BYTES - total);
      total += data.length;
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
  const next = [...archive.entries.filter((entry) => !names.has(entry.name)), ...added];
  if (next.reduce((n, e) => n + e.size, 0) > MAX_ARCHIVE_BYTES) throw new Error(t('archive.tooLarge'));
  archive.entries = next;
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
  if (entries.length > 100000 || entries.reduce((n, e) => n + e.size, 0) > MAX_ARCHIVE_BYTES) throw new Error(t('archive.tooLarge'));
  const raw = Buffer.from(JSON.stringify({ format: 'vault-semplice-archive', version: 2, entries, metadata }), 'utf8');
  return zlib.gzipSync(raw, { level: 9 });
}

function decodeArchive(buffer) {
  let data;
  // maxOutputLength: un archivio fatto apposta per "esplodere" non deve riempire la memoria
  try { data = JSON.parse(zlib.gunzipSync(buffer, { maxOutputLength: MAX_TEXT }).toString('utf8')); } catch { throw new Error(t('archive.invalidV2')); }
  if (data?.format !== 'vault-semplice-archive' || data.version !== 2 || !Array.isArray(data.entries) || data.entries.length > 100000) throw new Error(t('archive.unrecognizedV2'));
  const valid = data.entries.every((e) => e && typeof e === 'object' && typeof e.name === 'string' && e.name && typeof e.data === 'string');
  if (!valid) throw new Error(t('archive.unrecognizedV2'));
  if (!data.metadata || typeof data.metadata !== 'object' || Array.isArray(data.metadata)) data.metadata = {};
  for (const e of data.entries) {
    if (e.size === undefined) e.size = Buffer.byteLength(e.data, 'base64');
    checkedEntryBytes(e);
  }
  return data;
}

async function readArchive(vaultFile, password, keyFile) {
  if (!fs.existsSync(vaultFile)) throw new Error(t('archive.notFound', { file: vaultFile }));
  const data = readFileBounded(vaultFile, 2 * 1024 ** 3 - 1);
  const secret = keyMaterial(password ?? await promptPassword(), keyFile);
  const opened = await decryptVault(data, secret);
  // "vault" = metadati dell'archivio (dentro la cifratura nel formato 4), riusati da writeArchive
  const archive = decodeArchive(opened.bytes);
  if (opened.version < 4 && opened.kind === 'password' && Number(opened.meta.maxOpens || 0) > 0)
    opened.meta.openCount = consumeLegacyOpen(vaultFile, data, opened.meta);
  return { vault: opened.meta, secret, archive };
}

async function writeArchive(vaultFile, archive, secret, originalVault = null, options = {}) {
  const packed = encodeArchive(archive.entries, archive.metadata);
  // Riscrivendo un archivio si passa sempre al formato 4, mantenendo livello, scadenza
  // e numero massimo di aperture dell'originale (originalVault = metadati da readArchive).
  const original = originalVault || {};
  const level = ['standard', 'alta', 'massima'].includes(original.securityLevel) ? original.securityLevel : undefined;
  const { data, meta } = await encryptVault(packed, path.basename(vaultFile, '.vault'), 'application/x-vault-archive', secret, {
    securityLevel: level,
    expiresAt: original.expiresAt,
    maxOpens: original.maxOpens,
    ...options,
    ...(original.formatVersion === 4 && original.id ? { id: original.id } : {}),
  });
  if (original.formatVersion && original.formatVersion < 4 && Number(original.maxOpens || 0) > 0 && meta.formatVersion === 4)
    seedOpenCount(meta.id, Number(original.openCount || 0));
  writeFileSafe(vaultFile, data, { overwrite: Boolean(originalVault || options.overwrite === true) });
  if (originalVault) Object.assign(originalVault, meta);
  return data;
}

async function createArchive(inputs, opts = {}) {
  const password = await askNewPassword(opts.password, t('action.setPassword'));
  const secret = keyMaterial(password, opts.keyFile);
  const skipped = [];
  const entries = packEntries(inputs, skipped);
  // path.resolve: anche "vault folder ." ha un nome
  const output = opts.output || `${path.basename(path.resolve(inputs[0])) || 'archive'}.vault`;
  if (inputs.some(input => sameFile(input, output)) || (opts.keyFile && sameFile(opts.keyFile, output))) throw new Error(t('action.samePath'));
  const archive = { entries, metadata: { createdAt: new Date().toISOString(), tags: opts.tags || [], favorites: [] } };
  await writeArchive(output, archive, secret, null, { ...opts.crypto, overwrite: opts.overwrite === true });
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
    if (!st) { fs.mkdirSync(current, { mode: 0o700 }); continue; }
    if (st.isSymbolicLink() || !st.isDirectory()) throw new Error(t('archive.unsafeExtractPath'));
  }
  // seconda difesa: il percorso reale della cartella deve restare dentro la destinazione
  const real = fs.realpathSync.native(current);
  if (real !== realRoot && !real.startsWith(realRoot.endsWith(path.sep) ? realRoot : `${realRoot}${path.sep}`)) throw new Error(t('archive.unsafeExtractPath'));
  return real;
}

function extractEntries(archive, outputDir, filter = '', { overwrite = false } = {}) {
  const query = String(filter || '').toLowerCase();
  const selected = archive.entries.filter((e) => !query || e.name.toLowerCase().includes(query));
  const base = path.resolve(outputDir);
  fs.mkdirSync(base, { recursive: true, mode: 0o700 });
  const realRoot = fs.realpathSync.native(base);
  // Validate names and integrity before creating output files. Do not retain duplicate decoded buffers.
  const planned = selected.map((entry) => { checkedEntryBytes(entry); return { entry, output: safeOutput(base, entry.name) }; });
  const written = new Set();
  for (const { entry, output } of planned) {
    const dir = ensureDirNoFollow(realRoot, path.relative(base, path.dirname(output)));
    let target = path.join(dir, path.basename(output));
    // "A.txt" e "a.txt" (archivio fatto su Linux) su Windows e macOS sono lo stesso file: nessuno dei due va perso
    let existing = null;
    try { existing = fs.lstatSync(target); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    if (existing && (!existing.isFile() || existing.isSymbolicLink())) throw new Error(t('archive.unsafeExtractPath'));
    const collision = written.has(target.normalize('NFC').toLowerCase());
    if ((collision || !overwrite) && existing) target = freePath(target);
    const data = checkedEntryBytes(entry);
    writeFileSafe(target, data, { mode: 0o600, overwrite: overwrite && !collision });
    written.add(target.normalize('NFC').toLowerCase());
  }
  return selected;
}

function checkedEntryBytes(entry) {
  if (typeof entry.data !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(entry.data) || entry.data.length % 4 !== 0) throw new Error(t('archive.integrityFailed'));
  const b = Buffer.from(entry.data, 'base64');
  if (b.toString('base64') !== entry.data) throw new Error(t('archive.integrityFailed'));
  if (entry.size !== undefined && entry.size !== b.length) throw new Error(t('archive.integrityFailed'));
  if (entry.sha256 !== undefined && crypto.createHash('sha256').update(b).digest('hex') !== entry.sha256) throw new Error(t('archive.integrityFailed'));
  return b;
}

function verifyEntries(archive) {
  return archive.entries.map((entry) => ({
    name: entry.name,
    ok: crypto.createHash('sha256').update(Buffer.from(entry.data, 'base64')).digest('hex') === entry.sha256,
  }));
}

module.exports = { createArchive, readArchive, writeArchive, packEntries, addEntries, renameEntry, extractEntries, verifyEntries, keyMaterial, validateNewPassword, askNewPassword };
