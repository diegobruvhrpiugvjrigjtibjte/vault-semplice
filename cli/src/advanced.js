'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { performance } = require('node:perf_hooks');
const arc = require('./archive');
const { promptPassword } = require('./prompt');
const { t } = require('./i18n');
const { printable, writeAll } = require('./safe');

function printFileTable(entries) {
  if (!entries.length) return console.log(t('advanced.noVault'));
  entries.forEach((entry, i) => console.log(`${String(i + 1).padStart(3)}  ${String(entry.size).padStart(10)} B  ${printable(entry.name)}`));
}

function printTree(entries) {
  entries
    .map((entry) => entry.name)
    .sort()
    .forEach((name) => {
      const parts = name.split('/');
      const lines = parts.map((part, i) => `${'  '.repeat(i)}${i === parts.length - 1 ? '└─' : '├─'} ${printable(part)}`);
      console.log(lines.join('\n'));
    });
}

function fail(ui, error) {
  ui.error(error.message);
  process.exitCode = 1;
}

function withAuthOptions(command) {
  return command
    .option('-p, --password <password>')
    .option('-k, --key-file <path>');
}

// Password strength heuristic (0-100): length, then a bonus per character
// class actually present, so "aaaaaaaaaaaaaaaa" still scores low.
function strength(password) {
  password = String(password ?? '').normalize('NFC');
  // A deliberately conservative heuristic, not a measured entropy value.
  const lengthScore = Math.min(40, password.length * 3);
  const classScore = (/[a-z]/.test(password) ? 12 : 0)
    + (/[A-Z]/.test(password) ? 12 : 0)
    + (/\d/.test(password) ? 12 : 0)
    + (/[^\w]/.test(password) ? 16 : 0);
  const lengthBonus = password.length >= 16 ? 8 : 0;
  const score = Math.min(100, lengthScore + classScore + lengthBonus);
  const folded = password.toLowerCase();
  if (!password || /^(.)\1+$/.test(password) || /^(.{1,32})\1+$/.test(folded) || /password|qwerty|123456|letmein|admin|welcome/.test(folded)) return Math.min(score, 25);
  return score;
}

function generatePassword(length = 24) {
  if (!Number.isSafeInteger(length) || length < 8 || length > 1024) throw new Error(t('tools.badLength'));
  return crypto.randomBytes(Math.max(12, length)).toString('base64url').slice(0, length);
}

function hashFile(filePath) {
  if (!fs.existsSync(filePath)) throw new Error(t('action.fileNotFound', { file: filePath }));
  const fd = fs.openSync(filePath, fs.constants.O_RDONLY | (fs.constants.O_NONBLOCK || 0));
  try {
    if (!fs.fstatSync(fd).isFile()) throw new Error(t('action.notAFile', { file: filePath }));
    const sha256 = crypto.createHash('sha256'), sha512 = crypto.createHash('sha512');
    const buf = Buffer.alloc(1024 * 1024);
    for (let n; (n = fs.readSync(fd, buf, 0, buf.length, null)) > 0;) { sha256.update(buf.subarray(0, n)); sha512.update(buf.subarray(0, n)); }
    return { sha256: sha256.digest('hex'), sha512: sha512.digest('hex') };
  } finally { fs.closeSync(fd); }
}

function benchmark() {
  const data = crypto.randomBytes(8 * 1024 * 1024);
  const key = crypto.randomBytes(32);
  const iv = crypto.randomBytes(12);

  let start = performance.now();
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  Buffer.concat([cipher.update(data), cipher.final()]);
  const aesSeconds = (performance.now() - start) / 1000;

  start = performance.now();
  require('node:zlib').gzipSync(data);
  const gzipSeconds = (performance.now() - start) / 1000;

  return { aesMiBps: 8 / aesSeconds, gzipMiBps: 8 / gzipSeconds };
}

function listVaultFiles(folder = '.') {
  if (!fs.existsSync(folder) || !fs.statSync(folder).isDirectory()) {
    throw new Error(t('advanced.folderNotFound', { folder }));
  }
  return fs.readdirSync(folder).filter((name) => name.endsWith('.vault')).map((name) => path.resolve(folder, name));
}

function secureDelete(filePath) {
  const info = fs.lstatSync(filePath);
  if (!info.isFile()) throw new Error(t('action.notAFile', { file: filePath }));
  if (info.nlink !== 1) throw new Error(t('advanced.hardLinks'));
  const fd = fs.openSync(filePath, fs.constants.O_RDWR | (fs.constants.O_NOFOLLOW || 0) | (fs.constants.O_NONBLOCK || 0));
  try {
    const opened = fs.fstatSync(fd);
    if (!opened.isFile() || opened.nlink !== 1 || opened.dev !== info.dev || opened.ino !== info.ino || opened.size !== info.size) throw new Error(t('advanced.changedWhileErasing'));
    const size = opened.size;
    const chunk = 16 * 1024 * 1024;
    for (let done = 0; done < size; done += chunk) writeAll(fd, crypto.randomBytes(Math.min(chunk, size - done)));
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  const final = fs.lstatSync(filePath);
  if (!final.isFile() || final.nlink !== 1 || final.dev !== info.dev || final.ino !== info.ino) throw new Error(t('advanced.changedWhileErasing'));
  fs.unlinkSync(filePath);
}

// Opens an archive, lets `mutate` change it in memory, then writes it back
// with the exact same credentials/vault metadata it was opened with.
async function mutateArchive(file, opts, mutate) {
  const opened = await arc.readArchive(file, opts.password, opts.keyFile);
  mutate(opened.archive);
  await arc.writeArchive(file, opened.archive, opened.secret, opened.vault);
}

function warnSkipped(ui, skipped) {
  if (skipped && skipped.length) ui.warn(t('archive.skipped', { count: skipped.length, names: skipped.slice(0, 5).map(printable).join(', ') + (skipped.length > 5 ? ', …' : '') }));
}

function registerAdvancedCommands(program, ui) {
  withAuthOptions(program.command('folder <folder>').description(t('advanced.folderDesc')).option('-o, --output <path>').option('--overwrite', t('opt.overwrite')))
    .action(async (folder, opts) => {
      try {
        const result = await arc.createArchive([folder], opts);
        warnSkipped(ui, result.skipped);
        ui.success(t('archive.created', { output: result.output, count: result.entries.length }));
      } catch (error) { fail(ui, error); }
    });

  withAuthOptions(program.command('pack <files...>').description(t('advanced.packDesc')).option('-o, --output <path>').option('--overwrite', t('opt.overwrite')))
    .action(async (files, opts) => {
      try {
        const result = await arc.createArchive(files, opts);
        warnSkipped(ui, result.skipped);
        ui.success(t('archive.created', { output: result.output, count: result.entries.length }));
      } catch (error) { fail(ui, error); }
    });

  function registerReadCommand(signature, description, handler) {
    withAuthOptions(program.command(signature).description(description)).action(async (vaultFile, opts) => {
      try {
        const opened = await arc.readArchive(vaultFile, opts.password, opts.keyFile);
        await handler(opened, vaultFile, opts);
      } catch (error) { fail(ui, error); }
    });
  }

  registerReadCommand('list <vaultFile>', t('advanced.listDesc'), async (opened) => printFileTable(opened.archive.entries));
  registerReadCommand('tree <vaultFile>', t('advanced.treeDesc'), async (opened) => printTree(opened.archive.entries));
  registerReadCommand('stats <vaultFile>', t('advanced.statsDesc'), async (opened, file) => console.log(JSON.stringify({
    file,
    elements: opened.archive.entries.length,
    originalBytes: opened.archive.entries.reduce((total, entry) => total + entry.size, 0),
    vaultBytes: fs.statSync(file).size,
    tags: opened.archive.metadata.tags || [],
    favorites: opened.archive.metadata.favorites || [],
  }, null, 2)));
  registerReadCommand('verify <vaultFile>', t('advanced.verifyDesc'), async (opened) => {
    const results = arc.verifyEntries(opened.archive);
    results.forEach((entry) => console.log(`${entry.ok ? '✓' : '✗'} ${printable(entry.name)}`));
    if (results.some((entry) => !entry.ok)) throw new Error(t('archive.integrityFailed'));
    ui.success(t('archive.integrityOk'));
  });

  withAuthOptions(program.command('search <vaultFile> <query>').description(t('advanced.searchDesc')))
    .action(async (vaultFile, query, opts) => {
      try {
        const opened = await arc.readArchive(vaultFile, opts.password, opts.keyFile);
        printFileTable(opened.archive.entries.filter((entry) => entry.name.toLowerCase().includes(query.toLowerCase())));
      } catch (error) { fail(ui, error); }
    });

  withAuthOptions(program.command('extract <vaultFile>').description(t('advanced.extractDesc')).option('-o, --output <dir>', t('opt.extractOutput'), '.').option('--filter <text>').option('--overwrite', t('opt.overwriteExtract')))
    .action(async (vaultFile, opts) => {
      try {
        const opened = await arc.readArchive(vaultFile, opts.password, opts.keyFile);
        const extracted = arc.extractEntries(opened.archive, opts.output, opts.filter, { overwrite: opts.overwrite === true });
        ui.success(t('archive.extracted', { count: extracted.length }));
      } catch (error) { fail(ui, error); }
    });

  withAuthOptions(program.command('add <vaultFile> <files...>').description(t('advanced.addDesc')))
    .action(async (vaultFile, files, opts) => {
      try {
        const skipped = [];
        await mutateArchive(vaultFile, opts, (archive) => arc.addEntries(archive, files, skipped));
        warnSkipped(ui, skipped);
        ui.success(t('archive.fileUpdated'));
      } catch (error) { fail(ui, error); }
    });

  withAuthOptions(program.command('remove <vaultFile> <name>').description(t('advanced.removeDesc')))
    .action(async (vaultFile, name, opts) => {
      try {
        await mutateArchive(vaultFile, opts, (archive) => {
          const before = archive.entries.length;
          archive.entries = archive.entries.filter((entry) => entry.name !== name);
          if (archive.entries.length === before) throw new Error(t('archive.notFoundInArchive'));
        });
        ui.success(t('archive.fileRemoved'));
      } catch (error) { fail(ui, error); }
    });

  withAuthOptions(program.command('rename <vaultFile> <oldName> <newName>').description(t('advanced.renameDesc')))
    .action(async (vaultFile, oldName, newName, opts) => {
      try {
        await mutateArchive(vaultFile, opts, (archive) => { arc.renameEntry(archive, oldName, newName); });
        ui.success(t('archive.fileRenamed'));
      } catch (error) { fail(ui, error); }
    });

  withAuthOptions(program.command('rekey <vaultFile>').description(t('advanced.rekeyDesc')).option('--new-password <password>').option('--new-key-file <path>'))
    .action(async (vaultFile, opts) => {
      try {
        const opened = await arc.readArchive(vaultFile, opts.password, opts.keyFile);
        const newPassword = await arc.askNewPassword(opts.newPassword, t('tools.askNewPassword'));
        const newSecret = arc.keyMaterial(newPassword, opts.newKeyFile);
        await arc.writeArchive(vaultFile, opened.archive, newSecret, opened.vault);
        if (opts.keyFile && !opts.newKeyFile) ui.warn(t('archive.keyFileDropped'));
        ui.success(t('archive.credentialsUpdated'));
      } catch (error) { fail(ui, error); }
    });

  program.command('hash <file>').description(t('advanced.hashDesc')).action((file) => {
    try {
      const { sha256, sha512 } = hashFile(file);
      console.log(`SHA-256 ${sha256}\nSHA-512 ${sha512}`);
    } catch (error) { fail(ui, error); }
  });

  program.command('password').description(t('advanced.passwordDesc')).option('-l, --length <n>', t('opt.passwordLength'), '24').option('--check [password]', t('opt.passwordCheck')).action(async (opts) => {
    try {
      const checking = opts.check !== undefined;
      const value = checking ? (opts.check === true ? await promptPassword(t('action.password')) : opts.check) : generatePassword(Number(opts.length));
      if (!checking) console.log(value);
      console.log(t('tools.strength', { score: strength(value) }));
    } catch (error) { fail(ui, error); }
  });

  program.command('benchmark').description(t('advanced.benchmarkDesc')).action(() => {
    const { aesMiBps, gzipMiBps } = benchmark();
    console.log(`AES-256-GCM ${aesMiBps.toFixed(1)} MiB/s\nGZIP ${gzipMiBps.toFixed(1)} MiB/s`);
  });

  program.command('vaults [folder]').description(t('advanced.vaultsDesc')).action((folder) => {
    try {
      listVaultFiles(folder).forEach((file) => console.log(printable(file)));
    } catch (error) { fail(ui, error); }
  });

  program.command('secure-delete <file>').description(t('advanced.secureDeleteDesc')).option('--yes').action((file, opts) => {
    try {
      if (!opts.yes) throw new Error(t('advanced.confirmSecureDelete'));
      if (!fs.existsSync(file)) throw new Error(t('action.fileNotFound', { file }));
      secureDelete(file);
      ui.success(t('advanced.securelyDeleted'));
    } catch (error) { fail(ui, error); }
  });
}

module.exports = {
  registerAdvancedCommands,
  strength,
  generatePassword,
  hashFile,
  benchmark,
  listVaultFiles,
  secureDelete,
  mutateArchive,
  printFileTable,
  printTree,
};
