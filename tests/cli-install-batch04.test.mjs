import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
const script = fileURLToPath(new URL('../cli/install/install.sh', import.meta.url));
test('Bash installer: install, update, reject unexpected files and links; keep account', { skip: process.platform === 'win32' }, () => {
  const temp = mkdtempSync(path.join(tmpdir(), 'vault-install-test-'));
  try {
    const home = path.join(temp, 'home with spaces');
    const source = path.join(temp, 'source');
    const tree = path.join(temp, 'tree');
    const pkg = path.join(tree, 'vault-cli');
    mkdirSync(path.join(home,'.vault-cli'), {recursive:true});
    mkdirSync(path.join(pkg,'bin'), {recursive:true});
    mkdirSync(source);
    const account = path.join(home,'.vault-cli','account.json');
    writeFileSync(account, 'private-test-state');
    const archive = path.join(source,'vault-cli-aggiornato.tar.gz');
    function pack(version) {
      writeFileSync(path.join(pkg,'bin','vault.js'), 'console.log(' + JSON.stringify(version) + ')');
      const tar = spawnSync('tar',['-czf',archive,'-C',tree,'vault-cli'], {encoding:'utf8'});
      assert.equal(tar.status,0,tar.stderr);
      writeFileSync(archive+'.sha256',createHash('sha256').update(readFileSync(archive)).digest('hex')+'\n');
    }
    const env = {...process.env, HOME:home, SHELL:'/bin/bash', VAULT_CLI_ALLOW_DEV_SOURCE:'1', VAULT_CLI_BASE_URL:pathToFileURL(source).href, VAULT_CLI_NODE_DIST:'https://nodejs.org/dist'};
    delete env.VAULT_CLI_EXPECTED_SHA256;
    delete env.VAULT_CLI_FORCE_RUNTIME;
    const run = (extra={}) => spawnSync('bash',[script],{env:{...env,...extra},encoding:'utf8',timeout:30000});
    const cli = path.join(home,'.vault-cli','bin','vault.js');
    pack('1');
    let r=run(); assert.equal(r.status,0,r.stdout+r.stderr);
    assert.match(readFileSync(cli,'utf8'), /"1"/);
    pack('2');
    r=run(); assert.equal(r.status,0,r.stdout+r.stderr);
    assert.match(readFileSync(cli,'utf8'), /"2"/);
    writeFileSync(path.join(pkg,'account.json'),'replacement');
    pack('3'); r=run(); assert.notEqual(r.status,0,r.stdout+r.stderr);
    assert.match(readFileSync(cli,'utf8'), /"2"/);
    rmSync(path.join(pkg,'account.json'));
    symlinkSync(account,path.join(pkg,'bin','secret-link'));
    pack('4'); r=run(); assert.notEqual(r.status,0,r.stdout+r.stderr);
    rmSync(path.join(pkg,'bin','secret-link'));
    pack('5'); r=run({VAULT_CLI_EXPECTED_SHA256:'0'.repeat(64)}); assert.notEqual(r.status,0);
    assert.equal(readFileSync(account,'utf8'),'private-test-state');
    assert.match(readFileSync(cli,'utf8'), /"2"/);
    assert.equal(existsSync(path.join(home,'.vault-cli','.install-lock')),false);
  } finally { rmSync(temp,{recursive:true,force:true}); }
});
