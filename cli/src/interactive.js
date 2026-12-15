'use strict';
const path = require('node:path');
const ui = require('./ui');
const actions = require('./actions');
const r2 = require('./r2');
const arc = require('./archive');
const advanced = require('./advanced');
const { promptPassword } = require('./prompt');
const i18n = require('./i18n');
const { t, localeDate } = i18n;

async function interactiveCreate() {
  const file = await ui.ask(t('interactive.askFileToEncrypt'));
  if (!file) return;
  const mode = await actions.askVaultMode();
  const opts = { file, mode };
  if (mode === 'password') {
    opts.maxOpens = await actions.askMaxOpens();
    opts.expiresAt = await actions.askExpiry();
    opts.securityLevelId = (await actions.askSecurityLevel()).id;
    opts.generatePdf = await ui.confirm(t('interactive.confirmPdf'), true);
  } else if (mode === 'post-quantum') {
    opts.publicKey = await ui.ask(t('interactive.askPublicKey'));
    if (!opts.publicKey) return;
  }

  try {
    const result = await actions.createVaultAction(opts);
    ui.success(t('action.vaultCreated', { path: result.outPath, bytes: result.bytesLength, level: result.label }));
    if (result.recapPath) ui.success(t('action.recapSaved', { path: result.recapPath }));
    if (result.pdfPath) ui.success(t('action.pdfGenerated', { path: result.pdfPath }));
  } catch (err) {
    ui.error(err.message);
  }
}

async function interactiveOpen() {
  const vaultFile = await ui.ask(t('interactive.askVaultToOpen'));
  if (!vaultFile) return;
  try {
    const { outPath } = await actions.openVaultAction({ vaultFile });
    ui.success(t('action.fileRestored', { path: outPath }));
  } catch (err) {
    ui.error(err.message);
  }
}

async function interactiveInfo() {
  const vaultFile = await ui.ask(t('interactive.askVaultPath'));
  if (!vaultFile) return;
  try {
    const info = actions.infoVaultAction(vaultFile);
    console.log(JSON.stringify(info, null, 2));
  } catch (err) {
    ui.error(err.message);
  }
}

async function interactiveCloud() {
  const action = await ui.selectMenu(t('interactive.cloudTitle'), [
    { label: t('interactive.cloudPush'), value: 'push' },
    { label: t('interactive.cloudPull'), value: 'pull' },
    { label: t('interactive.cloudLs'), value: 'ls' },
    { label: t('interactive.cloudRm'), value: 'rm' },
    { label: t('menu.back'), value: 'back' },
  ]);
  try {
    if (action === 'push') {
      const localFile = await ui.ask(t('interactive.askLocalFileUpload'));
      const key = await ui.ask(t('interactive.askRemoteKeyOptional'));
      const res = await r2.pushFile(localFile, key || path.basename(localFile));
      ui.success(t('interactive.uploadedToR2', { key: res.key, bytes: res.size }));
    } else if (action === 'pull') {
      const remoteKey = await ui.ask(t('interactive.askRemoteKeyDownload'));
      const output = await ui.ask(t('interactive.askOutputPathOptional'));
      const res = await r2.pullFile(remoteKey, output || path.basename(remoteKey));
      ui.success(t('interactive.downloadedFromR2', { path: res.path, bytes: res.size }));
    } else if (action === 'ls') {
      const prefix = await ui.ask(t('interactive.askPrefixOptional'));
      const files = await r2.listFiles(prefix || '');
      if (!files.length) console.log(t('interactive.noFilesFound'));
      files.forEach((f) => console.log(`${f.key}\t${f.size} byte\t${localeDate(f.modified)}`));
    } else if (action === 'rm') {
      const remoteKey = await ui.ask(t('interactive.askRemoteKeyDelete'));
      await r2.deleteFile(remoteKey);
      ui.success(t('interactive.deletedFromR2', { key: remoteKey }));
    }
  } catch (err) {
    ui.error(err.message);
  }
}

async function interactiveLanguage() {
  const choice = await ui.selectMenu(t('lang.current', { language: i18n.loadLanguage() }), [
    { label: 'English', value: 'en' },
    { label: 'Italiano', value: 'it' },
    { label: t('menu.back'), value: 'back' },
  ]);
  if (choice === 'back') return;
  i18n.setLanguage(choice);
  ui.success(t('lang.changed', { language: choice }));
}

function printVerifyResults(entries) {
  const results = arc.verifyEntries({ entries });
  results.forEach((r) => console.log(`${r.ok ? '✓' : '✗'} ${r.name}`));
  const failed = results.filter((r) => !r.ok);
  if (failed.length) ui.error(t('explorer.verifyFailed', { count: failed.length }));
  else ui.success(t('explorer.verifyOk'));
}

/**
 * Vault Explorer: opens a v2 archive ONCE (one password prompt) and lets the
 * user browse/search/extract/edit it through a submenu, instead of the
 * previous version which just printed `vault list`/`vault tree`/... as
 * hints and dropped back to the main menu. Edits (add/remove/rename) stay
 * in memory until confirmed, then get written back with the exact same
 * credentials and vault metadata (expiry, max-opens, security level) the
 * archive was opened with.
 */
async function interactiveExplorer() {
  const vaultFile = await ui.ask(t('explorer.askVaultPath'));
  if (!vaultFile) return;
  const useKeyFile = await ui.confirm(t('explorer.askPasswordOrKeyFile'), false);
  const keyFile = useKeyFile ? await ui.ask(t('explorer.askKeyFilePath')) : undefined;

  let opened;
  try {
    ui.info(t('explorer.opening'));
    opened = await arc.readArchive(vaultFile, undefined, keyFile);
  } catch (err) {
    ui.error(err.message);
    return;
  }

  let dirty = false;
  const save = async () => {
    await arc.writeArchive(vaultFile, opened.archive, opened.secret, opened.vault);
    dirty = false;
    ui.success(t('explorer.saved'));
  };
  const maybeSave = async (confirmMessage) => {
    dirty = true;
    if (await ui.confirm(confirmMessage, true)) await save();
  };

  while (true) {
    const choice = await ui.selectMenu(
      t('explorer.menuTitle', { file: path.basename(vaultFile), count: opened.archive.entries.length }),
      [
        { label: t('explorer.menuList'), value: 'list' },
        { label: t('explorer.menuTree'), value: 'tree' },
        { label: t('explorer.menuSearch'), value: 'search' },
        { label: t('explorer.menuExtract'), value: 'extract' },
        { label: t('explorer.menuAdd'), value: 'add' },
        { label: t('explorer.menuRemove'), value: 'remove' },
        { label: t('explorer.menuRename'), value: 'rename' },
        { label: t('explorer.menuVerify'), value: 'verify' },
        { label: t('explorer.menuStats'), value: 'stats' },
        { label: t('explorer.menuBack'), value: 'back' },
      ]
    );

    if (choice === 'back') {
      if (dirty && !(await ui.confirm(t('explorer.confirmSave'), true))) ui.info(t('explorer.notSaved'));
      else if (dirty) await save();
      return;
    }

    ui.printDivider();
    try {
      if (choice === 'list') {
        advanced.printFileTable(opened.archive.entries);
      } else if (choice === 'tree') {
        advanced.printTree(opened.archive.entries);
      } else if (choice === 'search') {
        const query = (await ui.ask(t('explorer.askSearchQuery'))).toLowerCase();
        advanced.printFileTable(opened.archive.entries.filter((e) => e.name.toLowerCase().includes(query)));
      } else if (choice === 'extract') {
        const dir = await ui.ask(t('explorer.askExtractDir'), '.');
        const filter = await ui.ask(t('explorer.askExtractFilter'));
        const extracted = arc.extractEntries(opened.archive, dir, filter);
        ui.success(t('explorer.extracted', { count: extracted.length, dir }));
      } else if (choice === 'add') {
        const raw = await ui.ask(t('explorer.askFilesToAdd'));
        const files = raw.split(' ').map((s) => s.trim()).filter(Boolean);
        if (files.length) {
          opened.archive.entries.push(...arc.packEntries(files));
          await maybeSave(t('explorer.added', { count: files.length }));
        }
      } else if (choice === 'remove') {
        const name = await ui.ask(t('explorer.askRemoveName'));
        const before = opened.archive.entries.length;
        opened.archive.entries = opened.archive.entries.filter((e) => e.name !== name);
        if (opened.archive.entries.length === before) ui.error(t('explorer.notFoundInArchive', { name }));
        else await maybeSave(t('explorer.removed'));
      } else if (choice === 'rename') {
        const oldName = await ui.ask(t('explorer.askRenameOld'));
        const entry = opened.archive.entries.find((e) => e.name === oldName);
        if (!entry) {
          ui.error(t('explorer.notFoundInArchive', { name: oldName }));
        } else {
          const newName = await ui.ask(t('explorer.askRenameNew'));
          if (newName) {
            entry.name = newName.replace(/\\/g, '/');
            await maybeSave(t('explorer.renamed'));
          }
        }
      } else if (choice === 'verify') {
        printVerifyResults(opened.archive.entries);
      } else if (choice === 'stats') {
        const originalBytes = opened.archive.entries.reduce((total, e) => total + e.size, 0);
        console.log(t('explorer.statsElements', { count: opened.archive.entries.length }));
        console.log(t('explorer.statsOriginalSize', { size: `${originalBytes} B` }));
      }
    } catch (err) {
      ui.error(err.message);
    }
    ui.printDivider();
  }
}

/**
 * Security/tools submenu: previously just printed the raw `vault password` /
 * `vault hash` / ... command hints. Now actually runs them, reusing the same
 * logic the non-interactive commands use (src/advanced.js, src/archive.js).
 */
async function interactiveTools() {
  while (true) {
    const choice = await ui.selectMenu(t('tools.menuTitle'), [
      { label: t('tools.menuPassword'), value: 'password' },
      { label: t('tools.menuHash'), value: 'hash' },
      { label: t('tools.menuVerify'), value: 'verify' },
      { label: t('tools.menuBenchmark'), value: 'benchmark' },
      { label: t('tools.menuRekey'), value: 'rekey' },
      { label: t('tools.menuBack'), value: 'back' },
    ]);
    if (choice === 'back') return;

    ui.printDivider();
    try {
      if (choice === 'password') {
        const length = Number(await ui.ask(t('tools.askLength'), '24')) || 24;
        const value = advanced.generatePassword(length);
        ui.success(t('tools.generated', { password: value }));
        console.log(t('tools.strength', { score: advanced.strength(value) }));
      } else if (choice === 'hash') {
        const file = await ui.ask(t('tools.askFileToHash'));
        const { sha256, sha512 } = advanced.hashFile(file);
        console.log(`SHA-256 ${sha256}\nSHA-512 ${sha512}`);
      } else if (choice === 'verify') {
        const file = await ui.ask(t('tools.askVaultToVerify'));
        const opened = await arc.readArchive(file);
        printVerifyResults(opened.archive.entries);
      } else if (choice === 'benchmark') {
        const { aesMiBps, gzipMiBps } = advanced.benchmark();
        console.log(`AES-256-GCM ${aesMiBps.toFixed(1)} MiB/s\nGZIP ${gzipMiBps.toFixed(1)} MiB/s`);
      } else if (choice === 'rekey') {
        const file = await ui.ask(t('tools.askVaultToRekey'));
        const opened = await arc.readArchive(file);
        const newPassword = await promptPassword(t('tools.askNewPassword'));
        await arc.writeArchive(file, opened.archive, arc.keyMaterial(newPassword), opened.vault);
        ui.success(t('tools.rekeyed'));
      }
    } catch (err) {
      ui.error(err.message);
    }
    ui.printDivider();
  }
}

/**
 * Ciclo del menu principale interattivo. `ctx` fornisce funzioni di
 * supporto passate dal CLI principale (whoami, logout, doctor).
 */
async function runInteractiveMenu(ctx) {
  ui.printBanner();
  console.log(ui.c('bold', `  ${t('interactive.dashboardTitle')}`));
  console.log(ui.c('gray', `  ${t('interactive.dashboardSubtitle')}`));
  if (ctx.currentUser) ui.info(t('interactive.loggedInAs', { email: ctx.currentUser }));

  while (true) {
    const choice = await ui.selectMenu(t('interactive.menuTitle'), [
      { label: t('interactive.menuCreate'), value: 'create', hint: t('interactive.menuCreateHint') },
      { label: t('interactive.menuOpen'), value: 'open', hint: t('interactive.menuOpenHint') },
      { label: t('interactive.menuInfo'), value: 'info' },
      { label: t('interactive.menuExplorer'), value: 'explorer', hint: t('interactive.menuExplorerHint') },
      { label: t('interactive.menuTools'), value: 'tools', hint: t('interactive.menuToolsHint') },
      { label: t('interactive.menuCloud'), value: 'cloud', hint: t('interactive.menuCloudHint') },
      { label: t('interactive.menuDoctor'), value: 'doctor' },
      { label: t('interactive.menuLang'), value: 'lang' },
      { label: t('interactive.menuExit'), value: 'exit' },
    ]);

    ui.printDivider();
    if (choice === 'create') await interactiveCreate();
    else if (choice === 'open') await interactiveOpen();
    else if (choice === 'info') await interactiveInfo();
    else if (choice === 'explorer') await interactiveExplorer();
    else if (choice === 'tools') await interactiveTools();
    else if (choice === 'cloud') await interactiveCloud();
    else if (choice === 'doctor') await ctx.doctor();
    else if (choice === 'lang') await interactiveLanguage();
    else if (choice === 'exit') {
      console.log(t('interactive.goodbye'));
      return;
    }
    ui.printDivider();
  }
}

module.exports = { runInteractiveMenu };
