'use strict';
// Come è stata installata questa copia della CLI. Serve a `vault update`, `vault uninstall` e `vault doctor`:
//   script  install.sh / install.ps1 (programma in ~/.vault-cli)
//   npm     npm install -g @vaultsemplice/cli
//   npx     npx @vaultsemplice/cli (copia temporanea di npm)
//   local   dipendenza di un progetto, oppure installata con pnpm, Yarn o Bun
//   source  ZIP estratto a mano o codice sorgente
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execSync } = require('node:child_process');

const PACKAGE = '@vaultsemplice/cli';
const ROOT = path.resolve(__dirname, '..');

const real = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
const same = (a, b) => (process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b);

function npmGlobalRoot() {
  try { return execSync('npm root -g', { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true, timeout: 5000, maxBuffer: 64 * 1024 }).toString().trim(); } catch { return ''; }
}

/** @param {{ root?: string, home?: string, globalRoot?: () => string }} [o] valori sostituibili nelle prove */
function installKind({ root = ROOT, home = process.env.HOME || process.env.USERPROFILE || os.homedir(), globalRoot = npmGlobalRoot } = {}) {
  const here = real(root);
  const parts = here.split(/[\\/]/);
  if (parts.includes('_npx') && parts.includes('node_modules')) return 'npx';
  if (parts.slice(-3).join('/') === `node_modules/${PACKAGE}`) {
    const g = globalRoot();
    return g && same(real(path.join(g, ...PACKAGE.split('/'))), here) ? 'npm' : 'local';
  }
  if (home && same(here, real(path.join(home, '.vault-cli')))) return 'script';
  return 'source';
}

module.exports = { PACKAGE, ROOT, installKind };
