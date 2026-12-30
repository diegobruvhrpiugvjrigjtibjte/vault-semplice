#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { readFileBounded, printable } = require('../src/safe');
const { execSync, execFileSync, spawn } = require('node:child_process');
const { Command } = require('commander');
const qr = require('../src/qr');
const ui = require('../src/ui');
const actions = require('../src/actions');
const { listLevels, getLevel } = require('../src/security');
const { runInteractiveMenu } = require('../src/interactive');
const { registerAdvancedCommands } = require('../src/advanced');
const i18n = require('../src/i18n');
const account = require('../src/account');
const { PACKAGE, ROOT, installKind } = require('../src/install');
const { t } = i18n;

// Single source of truth for the version: package.json (previously a second,
// hand-maintained VERSION constant lived here and drifted out of sync with
// it -- `vault --version` and `npm view @vaultsemplice/cli version` could
// disagree).
const VERSION = require('../package.json').version;
const CONFIG_DIR = path.join(process.env.HOME || process.env.USERPROFILE || os.homedir(), '.vault-cli');
const CONFIG_FILE = path.join(CONFIG_DIR, 'config.json');
const MIN_NODE_MAJOR = 22;

function loadConfig() {
  if (fs.existsSync(CONFIG_FILE)) {
    try {
      const data = JSON.parse(readFileBounded(CONFIG_FILE, 1024 * 1024).toString('utf8'));
      return data && typeof data === 'object' && !Array.isArray(data) ? data : {};
    } catch {
      return {};
    }
  }
  return {};
}




/* ---------------- Node.js version check ---------------- */

function checkNodeVersion() {
  const major = Number(process.versions.node.split('.')[0]);
  if (major < MIN_NODE_MAJOR) {
    ui.warn(t('node.tooOld', { version: process.versions.node, min: MIN_NODE_MAJOR }));
    ui.info(t('node.openingDownload'));
    try {
      const { execFile } = require('node:child_process');
      const url = 'https://nodejs.org/en/download';
      const platform = process.platform;
      if (platform === 'darwin') execFile('open', [url]);
      else if (platform === 'win32') execFile('cmd', ['/c', 'start', '""', url]);
      else execFile('xdg-open', [url]);
    } catch {
      ui.info(t('node.manualDownload'));
    }
    return false;
  }
  return true;
}

// Blocca subito l'esecuzione se la versione di Node.js e' troppo vecchia,
// invece di lasciare che un comando fallisca piu' avanti con un errore
// tecnico poco chiaro (es. API mancanti in webcrypto).
if (!checkNodeVersion()) {
  process.exit(1);
}

const program = new Command();
program.name('vault').description(t('desc.program')).version(VERSION);

/* ---------------- Login / Account ---------------- */

// L'account è facoltativo: tutto il resto della CLI funziona senza (src/account.js).
const currentUserEmail = () => account.currentEmail();
const accountMenu = () => account.accountMenu();

/* ---------------- Doctor ---------------- */

function runDoctor() {
  console.log(t('doctor.title'));
  try {
    const nodeVer = process.versions.node;
    const nodeOk = checkNodeVersion();
    if (nodeOk) ui.success(t('doctor.node', { version: nodeVer }));

    // npm non serve alla CLI: se non c'è non è un problema
    try { ui.success(t('doctor.npm', { version: execSync('npm --version', { stdio: ['ignore', 'pipe', 'ignore'], timeout: 5000, maxBuffer: 64 * 1024 }).toString().trim() })); } catch { /* non installato */ }
    ui.success(t('doctor.install', { how: t(`install.${installKind()}`), path: ROOT }));
    ui.success(t('doctor.config', {
      path: CONFIG_FILE,
      state: fs.existsSync(CONFIG_FILE) ? t('doctor.configPresent') : t('doctor.configMissing'),
    }));

    const email = currentUserEmail();
    ui.info(email ? t('doctor.accountIn', { email }) : t('doctor.account'));

    fs.accessSync(ROOT, fs.constants.R_OK);
    ui.info(t('doctor.basic'));
  } catch (err) {
    ui.error(t('doctor.problem', { message: err.message }));
  }
}

/* ---------------- Comando di default: interfaccia interattiva ---------------- */

program
  .command('start', { isDefault: true })
  .description(t('desc.start'))
  .action(async () => {
    await runInteractiveMenu({
      currentUser: currentUserEmail(),
      doctor: async () => runDoctor(),
      accountMenu,
    });
  });

/* ---------------- Language ---------------- */

program
  .command('lang [language]')
  .description(t('desc.lang'))
  .action((language) => {
    if (!language) {
      console.log(t('lang.current', { language: i18n.loadLanguage() }));
      console.log(t('lang.usage'));
      return;
    }
    try {
      i18n.setLanguage(language);
      ui.success(t('lang.changed', { language }));
    } catch (err) {
      ui.error(err.message);
      process.exit(1);
    }
  });

/* ---------------- Login / Logout / Whoami ---------------- */

program
  .command('login')
  .description(t('desc.login'))
  .action(async () => {
    if (!(await account.login({ mode: 'signin' }))) process.exitCode = 1;
  });

program
  .command('signup')
  .alias('register')
  .description(t('desc.signup'))
  .action(async () => {
    if (!(await account.login({ mode: 'signup' }))) process.exitCode = 1;
  });

program
  .command('logout')
  .description(t('desc.logout'))
  .action(async () => {
    if (!(await account.logout())) process.exitCode = 1;
  });

program
  .command('whoami')
  .description(t('desc.whoami'))
  .action(() => {
    account.whoami();
  });

program
  .command('account')
  .description(t('desc.account'))
  .option('--json', t('opt.json'))
  .action(async (opts) => {
    if (opts.json) {
      const acc = await account.fetchAccount({ quiet: true });
      console.log(JSON.stringify(acc, null, 2));
      if (!acc) process.exitCode = 1;
      return;
    }
    if (!(await account.showAccount())) process.exitCode = 1;
  });

program
  .command('hints <state>')
  .description(t('desc.hints'))
  .action((state) => {
    if (!['on', 'off'].includes(state)) { ui.error('on | off'); process.exitCode = 1; return; }
    account.setHints(state === 'on');
  });

// Dopo un errore si imposta exitCode invece di chiudere con process.exit(): su Windows Node.js, chiuso mentre
// Argon2 (WebAssembly) sta ancora liberando i suoi thread, a volte termina con un'"Assertion failed".
/* ---------------- Vault: create / open / info ---------------- */

program
  .command('create <file>')
  .description(t('desc.create'))
  .option('-o, --output <path>', t('opt.output'))
  .option('--overwrite', t('opt.overwrite'))
  .option('-p, --password <password>', t('opt.password'))
  .option('--expires <isoDate>', t('opt.expires'))
  .option('--max-opens <n>', t('opt.maxOpens'), '0')
  .option('--security <livello>', t('opt.security'), 'standard')
  .option('--compat', t('opt.compat'))
  .option('--public-key <file.vspub>', t('opt.publicKey'))
  .option('--core-lock', t('opt.coreLock'))
  .option('--layers <n>', t('opt.layers'))
  .option('--recap-password <password>', t('opt.recapPassword'))
  .option('--recap-output <path>', t('opt.recapOutput'))
  .option('--pdf', t('opt.pdf'))
  .action(async (file, opts, command) => {
    try {
      const level = getLevel(opts.security);
      if (!/^\d{1,9}$/.test(String(opts.maxOpens).trim())) throw new Error(t('action.invalidMaxOpens'));
      if (opts.coreLock && opts.publicKey) throw new Error(t('action.oneMode'));
      const mode = opts.coreLock ? 'core-lock' : opts.publicKey ? 'post-quantum' : 'password';
      const result = await actions.createVaultAction({
        file,
        mode,
        output: opts.output,
        overwrite: opts.overwrite === true,
        password: opts.password,
        expiresAt: opts.expires || null,
        maxOpens: Number(opts.maxOpens) || 0,
        securityLevelId: level.id,
        securityExplicit: command.getOptionValueSource('security') === 'cli',
        compat: Boolean(opts.compat),
        publicKey: opts.publicKey,
        layers: opts.layers,
        recapPassword: opts.recapPassword,
        recapOutput: opts.recapOutput,
        generatePdf: Boolean(opts.pdf),
      });
      ui.success(t('action.vaultCreated', { path: result.outPath, bytes: result.bytesLength, level: result.label }));
      if (result.recapPath) ui.success(t('action.recapSaved', { path: result.recapPath }));
      if (result.pdfPath) ui.success(t('action.pdfGenerated', { path: result.pdfPath }));
      ui.info(t('qr.tip'));
    } catch (err) {
      ui.error(err.message);
      process.exitCode = 1;
    }
  });

program
  .command('open <vaultFile>')
  .description(t('desc.open'))
  .option('-o, --output <path>', t('opt.outputOpen'))
  .option('--overwrite', t('opt.overwrite'))
  .option('-p, --password <password>', t('opt.password'))
  .option('--private-key <file.vspriv>', t('opt.privateKey'))
  .option('--key-password <password>', t('opt.keyPassword'))
  .option('--recap <file>', t('opt.recap'))
  .option('--recap-password <password>', t('opt.recapPasswordOpen'))
  .action(async (vaultFile, opts) => {
    try {
      const { outPath } = await actions.openVaultAction({
        vaultFile,
        output: opts.output,
        overwrite: opts.overwrite === true,
        password: opts.password,
        privateKey: opts.privateKey,
        keyPassword: opts.keyPassword,
        recap: opts.recap,
        recapPassword: opts.recapPassword,
      });
      ui.success(t('action.fileRestored', { path: outPath }));
    } catch (err) {
      ui.error(err.message);
      process.exitCode = 1;
    }
  });

program
  .command('keygen')
  .description(t('desc.keygen'))
  .option('-o, --output <prefix>', t('opt.keyPrefix'))
  .option('-p, --password <password>', t('opt.keyPasswordNew'))
  .option('--force', t('opt.force'))
  .action(async (opts) => {
    try {
      const r = await actions.keygenAction({ output: opts.output, password: opts.password, force: Boolean(opts.force) });
      ui.success(t('keys.created', { publicPath: r.publicPath, privatePath: r.privatePath }));
      console.log(t('keys.keyId', { keyId: r.keyId, algorithm: r.algorithm }));
    } catch (err) {
      ui.error(err.message);
      process.exitCode = 1;
    }
  });

program
  .command('info <vaultFile>')
  .description(t('desc.info'))
  .action((vaultFile) => {
    try {
      console.log(JSON.stringify(actions.infoVaultAction(vaultFile), null, 2));
    } catch (err) {
      ui.error(err.message);
      process.exitCode = 1;
    }
  });

program
  .command('security-levels')
  .description(t('desc.securityLevels'))
  .action(() => {
    listLevels().forEach((l) => {
      console.log(`${l.id}\t${l.label}\t${l.summary}\t${l.description}`);
    });
  });

/* ---------------- Management ---------------- */

program
  .command('update')
  .description(t('desc.update'))
  .action(() => {
    console.log(t('update.checking'));
    const kind = installKind();
    if (kind === 'npx' || kind === 'local') { ui.info(t(`update.${kind}`)); return; }
    try {
      if (kind === 'npm') {
        execSync(`npm install -g ${PACKAGE}@latest`, { stdio: 'inherit' });
      } else {
        ui.warn(t(kind === 'script' ? 'update.script' : 'update.source'));
        process.exitCode = 1;
      }
    } catch (err) {
      ui.error(t(kind === 'npm' ? 'update.errorNpm' : 'update.error'));
      process.exitCode = 1;
    }
  });

program
  .command('uninstall')
  .description(t('desc.uninstall'))
  .action(() => {
    const kind = installKind();
    if (kind === 'npx' || kind === 'local') { ui.info(t(`uninstall.${kind}`)); return; }
    if (kind !== 'script' && kind !== 'npm') { ui.warn(t('uninstall.source')); return; }
    console.log(t('uninstall.removing'));
    try {
      if (kind === 'npm') removeNpmCli();
      else removeCli();
      ui.success(t('uninstall.success'));
    } catch (err) {
      ui.error(`${t('uninstall.error')} ${err.message}`);
      process.exitCode = 1;
    }
  });

/** Installata con npm: toglie il pacchetto, poi accesso e impostazioni (non se in ~/.vault-cli c'è anche la versione di install.sh / install.ps1). */
function removeNpmCli() {
  execSync(`npm uninstall -g ${PACKAGE}`, { stdio: ['ignore', 'ignore', 'inherit'], windowsHide: true });
  if (fs.existsSync(path.join(CONFIG_DIR, 'bin', 'vault.js'))) return;
  for (const name of ['account.json', 'config.json', 'lang']) fs.rmSync(path.join(CONFIG_DIR, name), { force: true });
  try { fs.rmdirSync(CONFIG_DIR); } catch { /* non c'è o contiene altro */ }
}

/** Toglie quello che install.sh / install.ps1 hanno messo: comando, programma, Node.js proprio, accesso e impostazioni. */
function removeCli() {
  if (path.basename(CONFIG_DIR) !== '.vault-cli') throw new Error(CONFIG_DIR);
  const quiet = { stdio: 'ignore', windowsHide: true };
  if (process.env.VAULT_CLI_NO_PATH !== '1') {
    // installazioni vecchie fatte con npm link; se npm non c'è non c'è niente da togliere
    try { execSync('npm rm -g vaultsemplice-cli', quiet); } catch { /* niente */ }
  }
  if (process.platform !== 'win32') {
    const launcher = path.join(path.dirname(CONFIG_DIR), '.local', 'bin', 'vault');
    try { if (fs.readFileSync(launcher, 'utf8').includes('install.sh')) fs.unlinkSync(launcher); } catch { /* non c'è */ }
    fs.rmSync(CONFIG_DIR, { recursive: true, force: true });
    return;
  }
  if (process.env.VAULT_CLI_NO_PATH !== '1') {
    const script = "$p=[Environment]::GetEnvironmentVariable('Path','User'); if($p){[Environment]::SetEnvironmentVariable('Path',((($p -split ';')|Where-Object{$_ -and $_ -ne $env:VAULT_CLI_DIR}) -join ';'),'User')}";
    try { execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { ...quiet, env: { ...process.env, VAULT_CLI_DIR: CONFIG_DIR } }); } catch { /* resta una voce del PATH senza effetto */ }
  }
  if (!fs.existsSync(CONFIG_DIR)) return;
  // Node.js e vault.cmd possono essere in uso da questo stesso comando: il resto si toglie subito,
  // quello che resta lo toglie un comando che parte appena questo è finito.
  const busy = new Set(['runtime', 'vault.cmd']);
  for (const name of fs.readdirSync(CONFIG_DIR)) if (!busy.has(name)) fs.rmSync(path.join(CONFIG_DIR, name), { recursive: true, force: true });
  spawn('cmd.exe', ['/d', '/s', '/c', '"ping -n 3 127.0.0.1 >nul & rmdir /s /q "%VAULT_CLI_DIR%""'], {
    detached: true, stdio: 'ignore', windowsHide: true, windowsVerbatimArguments: true, cwd: path.dirname(CONFIG_DIR),
    env: { ...process.env, VAULT_CLI_DIR: CONFIG_DIR },
  }).unref();
}

program
  .command('doctor')
  .description(t('desc.doctor'))
  .action(() => {
    runDoctor();
  });

program
  .command('config')
  .description(t('desc.config'))
  .action(() => {
    // The cloud commands were removed in 4.1.0: credentials saved by older versions (key "r2") are not printed.
    const keys = Object.keys(loadConfig()).filter((k) => k !== 'r2');
    console.log(JSON.stringify({ configuredKeys: keys, valuesHidden: true }, null, 2));
  });

program
  .command('status')
  .description(t('desc.status'))
  .action(() => {
    console.log(t('status.version', { version: program.version() }));
    console.log(t('status.platform', { platform: process.platform }));
    console.log(t('status.directory', { directory: CONFIG_DIR }));
    const email = currentUserEmail();
    console.log(email ? t('status.accountIn', { email: printable(email) }) : t('status.account'));
  });

/* ---------------- Vault QR ---------------- */
registerAdvancedCommands(program, ui);

const qrCmd = program.command('qr').description(t('desc.qr'));

qrCmd
  .command('create')
  .description(t('desc.qrCreate'))
  .option('--link <url>', t('opt.qrLink'))
  .option('--text <text>', t('opt.qrText'))
  .option('--wifi <name>', t('opt.qrWifi'))
  .option('--wifi-password <password>', t('opt.qrWifiPassword'))
  .option('--security <type>', t('opt.qrSecurity'))
  .option('-p, --password <password>', t('opt.qrPassword'))
  .option('--svg <file.svg>', t('opt.qrSvg'))
  .option('--png <file.png>', t('opt.qrPng'))
  .option('--file <file.vaultqr>', t('opt.qrFile'))
  .option('--no-terminal', t('opt.qrNoTerminal'))
  .option('--overwrite', t('opt.overwrite'))
  .action(async (opts) => {
    try {
      await qr.createQr(opts);
    } catch (err) {
      ui.error(err.message);
      process.exitCode = 1;
    }
  });

qrCmd
  .command('open [input]')
  .description(t('desc.qrOpen'))
  .option('-p, --password <password>', t('opt.qrPassword'))
  .option('--json', t('opt.qrJson'))
  .action(async (input, opts) => {
    try {
      await qr.openQr(input, opts);
    } catch (err) {
      ui.error(err.message);
      process.exitCode = 1;
    }
  });

program.parseAsync(process.argv).catch((err) => { ui.error(err.message); process.exitCode = 1; });
