'use strict';
const fs = require('node:fs');
const account = require('./account');
const path = require('node:path');
const vc = require('./crypto');
const { promptPassword } = require('./prompt');
const { getLevel, listLevels, algorithmText, levelLabel, DEFAULT_LEVEL } = require('./security');
const { generateRecapPdf } = require('./pdfRecap');
const ui = require('./ui');
const { t } = require('./i18n');
const { safeFileName, freePath, writeFileSafe } = require('./safe');

function mimeFromExt(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const map = {
    '.pdf': 'application/pdf', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
    '.gif': 'image/gif', '.txt': 'text/plain', '.json': 'application/json', '.zip': 'application/zip',
    '.doc': 'application/msword', '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  };
  return map[ext] || 'application/octet-stream';
}

function readRequired(file) {
  if (!file || !fs.existsSync(file)) throw new Error(t('action.fileNotFound', { file }));
  if (!fs.statSync(file).isFile()) throw new Error(t('action.notAFile', { file }));
  return fs.readFileSync(file);
}

/**
 * Chiede in modo interattivo: numero massimo di aperture.
 * Ritorna 0 per "illimitato".
 */
async function askMaxOpens() {
  const value = await ui.selectMenu(t('menu.maxOpensTitle'), [
    { label: t('menu.maxOpensUnlimited'), value: 0 },
    { label: t('menu.maxOpensOne'), value: 1 },
    { label: t('menu.maxOpensN', { n: 2 }), value: 2 },
    { label: t('menu.maxOpensN', { n: 3 }), value: 3 },
    { label: t('menu.maxOpensN', { n: 4 }), value: 4 },
    { label: t('menu.maxOpensCustom'), value: 'custom' },
  ]);
  if (value !== 'custom') return value;
  const raw = await ui.ask(t('menu.maxOpensAsk'), '1');
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
}

/** Chiede in modo interattivo la data di scadenza. Ritorna ISO string o null. */
async function askExpiry() {
  const choice = await ui.selectMenu(t('menu.expiryTitle'), [
    { label: t('menu.expiryNone'), value: 'none' },
    { label: t('menu.expiryDay'), value: 1 },
    { label: t('menu.expiryDays', { n: 7 }), value: 7 },
    { label: t('menu.expiryDays', { n: 30 }), value: 30 },
    { label: t('menu.expiryCustom'), value: 'custom' },
  ]);
  if (choice === 'none') return null;
  if (choice === 'custom') {
    const raw = await ui.ask(t('menu.expiryAsk'));
    if (!raw) return null;
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) throw new Error(t('action.invalidDate'));
    return d.toISOString();
  }
  const d = new Date(Date.now() + choice * 24 * 60 * 60 * 1000);
  return d.toISOString();
}

/** Chiede in modo interattivo il livello di sicurezza. */
async function askSecurityLevel() {
  const levels = listLevels();
  const value = await ui.selectMenu(t('menu.securityTitle'), levels.map((l) => ({
    label: l.label,
    value: l.id,
    hint: `${l.description} — ${l.summary}`,
  })));
  return getLevel(value);
}

/** Chiede il tipo di vault da creare. */
async function askVaultMode() {
  return ui.selectMenu(t('menu.modeTitle'), [
    { label: t('menu.modePassword'), value: 'password', hint: t('menu.modePasswordHint') },
    { label: t('menu.modePostQuantum'), value: 'post-quantum', hint: t('menu.modePostQuantumHint') },
    { label: t('menu.modeCoreLock'), value: 'core-lock', hint: t('menu.modeCoreLockHint') },
  ]);
}

async function askNewPassword(question, minLength = 1) {
  const first = await promptPassword(question);
  if (!first) throw new Error(t('action.emptyPassword'));
  if (first.normalize('NFC').length < minLength) throw new Error(t('crypto.weakPassword'));
  const second = await promptPassword(t('action.confirmPassword'));
  if (first !== second) throw new Error(t('action.passwordMismatch'));
  return first;
}

function progressPrinter() {
  if (!process.stdout.isTTY) return undefined;
  let last = -1;
  return (percent) => {
    if (percent === last) return;
    last = percent;
    process.stdout.write(`\r${t('action.progress', { percent })}${percent >= 100 ? '\n' : ''}`);
  };
}

/**
 * Crea un vault. Opzioni condivise da comando CLI e menu interattivo.
 * @param {object} opts
 *  file, output, mode ('password' | 'post-quantum' | 'core-lock'),
 *  password, expiresAt, maxOpens, securityLevelId, compat, generatePdf   (mode password)
 *  publicKey                                                             (mode post-quantum)
 *  recapPassword, recapOutput, layers                                    (mode core-lock)
 */
async function createVaultAction(opts) {
  const file = opts.file;
  const bytes = readRequired(file);
  const fileName = path.basename(file);
  const mimeType = mimeFromExt(file);
  const mode = opts.mode || (opts.publicKey ? 'post-quantum' : 'password');
  const outPath = opts.output || `${file}.vault`;

  if (mode === 'post-quantum') {
    const publicKeyText = readRequired(opts.publicKey).toString('utf8');
    const key = await vc.describePublicKey(publicKeyText);
    const container = await vc.encryptForPublicKey(bytes, fileName, mimeType, publicKeyText);
    writeFileSafe(outPath, container);
    const info = vc.inspectPostQuantum(container);
    account.record('create', 'pq');
    return { mode, outPath, pdfPath: null, bytesLength: bytes.length, label: `${info.algorithm} (VSVLT${info.version}PQ)`, keyId: key.keyId };
  }

  if (mode === 'core-lock') {
    const recapPassword = opts.recapPassword || (await askNewPassword(t('action.setRecapPassword'), 10));
    const layers = opts.layers ? Number(opts.layers) : undefined;
    if (layers !== undefined && (!Number.isSafeInteger(layers) || layers < 1 || layers > 1000)) throw new Error(t('action.invalidLayers'));
    const r = await vc.coreLockEncrypt(bytes, fileName, mimeType, recapPassword, { layerCount: layers, onProgress: progressPrinter() });
    const recapPath = opts.recapOutput || `${file}-core-lock.vsrecap`;
    if (path.resolve(recapPath) === path.resolve(outPath)) throw new Error(t('action.samePath'));
    writeFileSafe(recapPath, r.recap, { mode: 0o600 });
    writeFileSafe(outPath, r.container);
    account.record('create', 'core');
    return { mode, outPath, recapPath, pdfPath: null, bytesLength: bytes.length, label: t('action.coreLockLabel', { layers: r.layerCount }) };
  }

  const password = opts.password || (await askNewPassword(t('action.setPassword')));
  if (!password) throw new Error(t('action.emptyPassword'));
  const level = getLevel(opts.securityLevelId || DEFAULT_LEVEL);
  const { data, meta } = await vc.encryptVault(bytes, fileName, mimeType, password, {
    expiresAt: opts.expiresAt || null,
    maxOpens: Number(opts.maxOpens) || 0,
    securityLevel: level.id,
    compat: Boolean(opts.compat),
  });
  writeFileSafe(outPath, data);

  let pdfPath = null;
  if (opts.generatePdf) {
    pdfPath = `${outPath}.recap.pdf`;
    await generateRecapPdf(meta, { vaultPath: outPath, securityLevelLabel: levelLabel(meta), algorithm: algorithmText(meta) }, pdfPath);
  }

  account.record('create', 'std');
  return { mode, vault: data, meta, outPath, pdfPath, bytesLength: bytes.length, label: opts.compat ? t('action.compatLabel') : level.label };
}

/**
 * Apre (decifra) qualsiasi vault: con password (formato 1, 2, 3 e vecchi vault di testo),
 * post-quantum (chiede il file .vspriv e la sua password) o Core Lock (chiede il
 * documento di recupero e, per Core Lock 2, la sua password).
 * @param {object} opts vaultFile, output, password, privateKey, keyPassword, recap, recapPassword
 */
async function openVaultAction(opts) {
  const vaultFile = opts.vaultFile;
  const bytes = readRequired(vaultFile);
  const { kind } = vc.detect(bytes);
  let result;
  let countOpen = null;

  if (kind === 'post-quantum') {
    const keyPath = opts.privateKey || (await ui.ask(t('action.askPrivateKey')));
    const privateKeyText = readRequired(keyPath).toString('utf8');
    vc.inspectPrivateKey(privateKeyText);
    const password = opts.keyPassword || opts.password || (await promptPassword(t('action.keyPassword')));
    const r = await vc.openPostQuantum(bytes, privateKeyText, password);
    result = { bytes: r.bytes, fileName: r.meta.fileName };
  } else if (kind === 'core-lock') {
    const recapPath = opts.recap || (await ui.ask(t('action.askRecap')));
    const recapText = readRequired(recapPath).toString('utf8');
    const recapPassword = vc.recapNeedsPassword(recapText)
      ? opts.recapPassword || opts.password || (await promptPassword(t('action.recapPassword')))
      : '';
    const r = await vc.coreLockDecrypt(bytes, recapText, recapPassword, { onProgress: progressPrinter() });
    result = { bytes: r.bytes, fileName: r.fileName };
  } else if (kind === 'password' || kind === 'legacy-text') {
    vc.vaultMeta(bytes); // file rovinato o non supportato: errore prima di chiedere la password
    const password = opts.password || (await promptPassword(t('action.password')));
    const r = await vc.decryptVault(bytes, password);
    result = { bytes: r.bytes, fileName: r.meta.fileName || (kind === 'legacy-text' ? 'testo.txt' : '') };
    if (kind === 'password' && r.version < 4) {
      // Formati 1-3: solo openCount cambia dopo la creazione, non fa parte dei dati autenticati.
      // Formato 4: le aperture si contano su questo computer, il file non cambia.
      const text = bytes.toString('utf8');
      const vault = JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
      vault.openCount = Number(vault.openCount || 0) + 1;
      const save = () => writeFileSafe(vaultFile, JSON.stringify(vault));
      // Con un limite di aperture il conteggio si scrive prima di consegnare il contenuto. Senza limite e' solo
      // informativo: un vault su un disco in sola lettura si deve poter aprire lo stesso.
      if (Number(vault.maxOpens || r.meta.maxOpens || 0) > 0) save();
      else countOpen = () => { try { save(); } catch { /* sola lettura */ } };
    }
  } else {
    throw new Error(t('crypto.unsupportedVault'));
  }

  // Il nome viene da dentro il vault, che puo' arrivare da chiunque: senza -o non si sovrascrive mai un file esistente
  const outPath = opts.output || freePath(safeFileName(result.fileName));
  writeFileSafe(outPath, result.bytes);
  if (countOpen) countOpen();
  account.record('open');
  return { kind, outPath };
}

function infoVaultAction(vaultFile) {
  const bytes = readRequired(vaultFile);
  const { kind, version } = vc.detect(bytes);
  if (kind === 'password' || kind === 'legacy-text') {
    const meta = vc.vaultMeta(bytes);
    if (meta.sealed) {
      return {
        type: t('info.typePassword'),
        format: 'VSVLT4PW',
        algorithm: algorithmText(meta),
        metadata: t('info.sealed'),
      };
    }
    return {
      type: t('info.typePassword'),
      format: meta.formatVersion,
      fileName: meta.fileName,
      mimeType: meta.mimeType,
      size: meta.size,
      createdAt: meta.createdAt,
      expiresAt: meta.expiresAt ?? null,
      maxOpens: meta.maxOpens ?? 0,
      openCount: meta.openCount ?? 0,
      securityLevel: kind === 'legacy-text' ? undefined : levelLabel(meta),
      algorithm: algorithmText(meta),
    };
  }
  if (kind === 'post-quantum') {
    const info = vc.inspectPostQuantum(bytes);
    if (info.version === 4) {
      return { type: t('info.typePostQuantum'), format: 'VSVLT4PQ', algorithm: info.algorithm, metadata: t('info.sealedPq') };
    }
    return {
      type: t('info.typePostQuantum'),
      format: `VSVLT${info.version}PQ`,
      fileName: info.fileName,
      mimeType: info.mimeType,
      size: info.originalSize,
      createdAt: info.createdAt,
      algorithm: info.algorithm,
      recipientKeyId: info.recipientKeyId,
      headerAuthentication: info.headerAuthentication,
    };
  }
  if (kind === 'core-lock') {
    const h = vc.inspectCoreLock(bytes);
    if (h.version === 3) {
      return { type: t('info.typeCoreLock'), format: 'VSCORELK3', recoveryDocument: t('info.recapProtected'), metadata: t('info.sealedCoreLock') };
    }
    return {
      type: t('info.typeCoreLock'),
      format: `VSCORELK${h.version}`,
      fileName: h.fileName,
      mimeType: h.mimeType,
      size: h.originalSize,
      createdAt: h.createdAt,
      layers: h.layerCount,
      recoveryDocument: h.version === 2 ? t('info.recapProtected') : t('info.recapPlain'),
    };
  }
  if (kind === 'public-key' || kind === 'private-key') {
    const x = JSON.parse(bytes.toString('utf8').replace(/^﻿/, ''));
    return { type: t(kind === 'public-key' ? 'info.typePublicKey' : 'info.typePrivateKey'), format: version, algorithm: x.algorithm, keyId: x.keyId };
  }
  throw new Error(t('crypto.unsupportedVault'));
}

/** Crea una coppia di chiavi ML-KEM-1024 + X25519: <prefisso>.vspub e <prefisso>.vspriv. */
async function keygenAction(opts = {}) {
  const prefix = opts.output || 'vault-semplice-ml-kem-1024-x25519';
  const publicPath = `${prefix}.vspub`;
  const privatePath = `${prefix}.vspriv`;
  for (const p of [publicPath, privatePath]) {
    if (fs.existsSync(p) && !opts.force) throw new Error(t('keys.exists', { path: p }));
  }
  const password = opts.password || (await askNewPassword(t('keys.setPassword'), 10));
  const r = await vc.createKeyFiles(password);
  writeFileSafe(privatePath, r.privateKeyText, { mode: 0o600 });
  writeFileSafe(publicPath, r.publicKeyText);
  account.record('keys');
  return { publicPath, privatePath, keyId: r.keyId, algorithm: r.algorithm };
}

module.exports = {
  mimeFromExt,
  safeFileName,
  askMaxOpens,
  askExpiry,
  askSecurityLevel,
  askVaultMode,
  createVaultAction,
  openVaultAction,
  infoVaultAction,
  keygenAction,
};
