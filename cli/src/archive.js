'use strict';
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const crypto = require('node:crypto');
const { encryptVault, decryptVault } = require('./crypto');
const { promptPassword } = require('./prompt');
const { t } = require('./i18n');

function walk(root, base = root) {
  const stat = fs.statSync(root);
  if (stat.isFile()) return [{ source: root, name: path.relative(base, root) || path.basename(root), stat }];
  return fs.readdirSync(root, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(root, entry.name);
    return entry.isDirectory() ? walk(full, base) : [{ source: full, name: path.relative(base, full), stat: fs.statSync(full) }];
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

function packEntries(inputs) {
  const seen = new Set();
  const entries = [];
  for (const input of inputs) {
    if (!fs.existsSync(input)) throw new Error(t('archive.inputNotFound', { input }));
    const stat = fs.statSync(input);
    const base = stat.isDirectory() ? path.dirname(path.resolve(input)) : path.dirname(path.resolve(input));
    for (const item of walk(path.resolve(input), base)) {
      let name = normalizeName(item.name);
      if (seen.has(name)) name = normalizeName(`${path.basename(input)}-${Date.now()}-${path.basename(name)}`);
      seen.add(name);
      // Read the file once: hashing and base64-encoding the same buffer
      // avoids reading every file from disk twice (the original version
      // called fs.readFileSync(item.source) separately for each).
      const data = fs.readFileSync(item.source);
      entries.push({
        name,
        size: item.stat.size,
        modifiedAt: item.stat.mtime.toISOString(),
        sha256: crypto.createHash('sha256').update(data).digest('hex'),
        data: data.toString('base64'),
      });
    }
  }
  return entries;
}

function encodeArchive(entries, metadata = {}) {
  const raw = Buffer.from(JSON.stringify({ format: 'vault-semplice-archive', version: 2, entries, metadata }), 'utf8');
  return zlib.gzipSync(raw, { level: 9 });
}

function decodeArchive(buffer) {
  let data;
  try { data = JSON.parse(zlib.gunzipSync(buffer).toString('utf8')); } catch { throw new Error(t('archive.invalidV2')); }
  if (data.format !== 'vault-semplice-archive' || !Array.isArray(data.entries)) throw new Error(t('archive.unrecognizedV2'));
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
  fs.writeFileSync(vaultFile, data);
  return data;
}

async function createArchive(inputs, opts = {}) {
  const password = opts.password || await promptPassword(t('action.setPassword'));
  if (!password) throw new Error(t('archive.emptyPassword'));
  const secret = keyMaterial(password, opts.keyFile);
  const entries = packEntries(inputs);
  const output = opts.output || `${path.basename(inputs[0])}.vault`;
  const archive = { entries, metadata: { createdAt: new Date().toISOString(), tags: opts.tags || [], favorites: [] } };
  await writeArchive(output, archive, secret, null, opts.crypto || {});
  return { output, entries, originalBytes: entries.reduce((n, e) => n + e.size, 0), vaultBytes: fs.statSync(output).size };
}

function safeOutput(root, name) {
  const base = path.resolve(root);
  const output = path.resolve(base, normalizeName(name));
  if (output !== base && !output.startsWith(`${base}${path.sep}`)) throw new Error(t('archive.unsafeExtractPath'));
  if (process.platform === 'win32' && /[:<>"|?*\u0000-\u001f]/.test(path.relative(base, output))) throw new Error(t('archive.unsafeExtractPath'));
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
  if (real !== realRoot && !real.startsWith(`${realRoot}${path.sep}`)) throw new Error(t('archive.unsafeExtractPath'));
  return real;
}

/** Scrive il file senza seguire un collegamento già presente al suo posto. */
function writeNoFollow(file, data) {
  let st = null;
  try { st = fs.lstatSync(file); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (st && (st.isSymbolicLink() || !st.isFile())) throw new Error(t('archive.unsafeExtractPath'));
  const { O_WRONLY, O_CREAT, O_TRUNC, O_NOFOLLOW = 0 } = fs.constants;
  const fd = fs.openSync(file, O_WRONLY | O_CREAT | O_TRUNC | O_NOFOLLOW, 0o644);
  try { fs.writeSync(fd, data); } finally { fs.closeSync(fd); }
}

function extractEntries(archive, outputDir, filter = '') {
  const query = filter.toLowerCase();
  const selected = archive.entries.filter((e) => !query || e.name.toLowerCase().includes(query));
  const base = path.resolve(outputDir);
  fs.mkdirSync(base, { recursive: true });
  const realRoot = fs.realpathSync.native(base);
  for (const entry of selected) {
    const output = safeOutput(base, entry.name);
    const dir = ensureDirNoFollow(realRoot, path.relative(base, path.dirname(output)));
    writeNoFollow(path.join(dir, path.basename(output)), Buffer.from(entry.data, 'base64'));
  }
  return selected;
}

function verifyEntries(archive) {
  return archive.entries.map((entry) => ({
    name: entry.name,
    ok: crypto.createHash('sha256').update(Buffer.from(entry.data, 'base64')).digest('hex') === entry.sha256,
  }));
}

module.exports = { createArchive, readArchive, writeArchive, packEntries, extractEntries, verifyEntries, keyMaterial };
