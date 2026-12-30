import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { verifyLicense } from '../packages/core/license.mjs';
const require = createRequire(import.meta.url);
const cli = fileURLToPath(new URL('../cli/src/', import.meta.url));
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vault-batch02-'));
process.env.HOME = root;
process.env.USERPROFILE = root;
process.env.VAULT_SEMPLICE_HOME = path.join(root, 'counts');
process.env.VAULT_NO_ACTIVITY = '1';
delete process.env.VAULT_SITE_URL;
delete process.env.VAULT_ALLOW_DEV_SITE;
const safe = require('../cli/src/safe.js');
const vc = require('../cli/src/crypto.js');
const arc = require('../cli/src/archive.js');
const act = require('../cli/src/actions.js');
const adv = require('../cli/src/advanced.js');
const qr = require('../cli/src/qr.js');
const sec = require('../cli/src/security.js');
const pass = 'Synthetic test passphrase 123!';
const b = Buffer.from('synthetic sample');
const file = (name) => path.join(root, name);
const put = (name, data) => {const p=file(name);fs.writeFileSync(p,data);return p;};
const entry = (name, data='sample') => ({name,data:Buffer.from(data).toString('base64'),size:Buffer.byteLength(data),sha256:crypto.createHash('sha256').update(data).digest('hex')});
const run = (source, input='', env={}) => spawnSync(process.execPath,['-e',source],{cwd:cli,input,encoding:'utf8',timeout:8000,env:{...process.env,...env}});
test.after(()=>fs.rmSync(root,{recursive:true,force:true}));
test('bounded input rejects oversize and directory, reads regular file',()=> {
 const p=put('bounded',b);
 assert.deepEqual(safe.readFileBounded(p,b.length),b);
 assert.throws(()=>safe.readFileBounded(p,b.length-1));
 assert.throws(()=>safe.readFileBounded(root,20));
});
test('new weak passwords and invalid limits rejected before encryption',async()=>{
 await assert.rejects(vc.encryptVault(b,'a','text/plain','short'));
 await assert.rejects(vc.encryptVault(b,'a','text/plain',pass,{maxOpens:1.5}));
});
test('actions preserve input and existing output, explicit overwrite succeeds',async()=>{
 const source=put('plain.txt',b),out=put('existing.vault','sentinel');
 await assert.rejects(act.createVaultAction({file:source,output:source,password:pass,overwrite:true}));
 await assert.rejects(act.createVaultAction({file:source,output:out,password:pass}));
 assert.equal(fs.readFileSync(out,'utf8'),'sentinel');
 await act.createVaultAction({file:source,output:out,password:pass,overwrite:true});
 const restored=put('restored.txt','original');
 await assert.rejects(act.openVaultAction({vaultFile:out,output:restored,password:pass}));
 assert.equal(fs.readFileSync(restored,'utf8'),'original');
 await act.openVaultAction({vaultFile:out,output:restored,password:pass,overwrite:true});
 assert.deepEqual(fs.readFileSync(restored),b);
});
test('V4 local count persists; malformed state fails closed',async()=>{
 const r=await vc.encryptVault(b,'x','text/plain',pass,{maxOpens:1});
 assert.deepEqual((await vc.decryptVault(r.data,pass)).bytes,b);
 await assert.rejects(vc.decryptVault(r.data,pass));
 const countFile=path.join(process.env.VAULT_SEMPLICE_HOME,'open-counts.json');
 const previous=fs.readFileSync(countFile);
 try {
   fs.writeFileSync(countFile,'not json');
   await assert.rejects(vc.decryptVault(r.data,pass));
 } finally {fs.writeFileSync(countFile,previous);}
});
test('V4 concurrent opens on same device respect one opening',async()=>{
 const r=await vc.encryptVault(b,'concurrent','text/plain',pass,{maxOpens:1});
 const results=await Promise.allSettled([vc.decryptVault(r.data,pass),vc.decryptVault(r.data,pass)]);
 assert.equal(results.filter(x=>x.status==='fulfilled').length,1);
});
test('legacy limited vault cannot be opened a second time through CLI actions',async()=>{
 const r=await vc.encryptVault(b,'legacy','text/plain',pass,{compat:true,maxOpens:1});
 const p=put('legacy.vault',r.data);
 await act.openVaultAction({vaultFile:p,output:file('legacy-restored'),password:pass});
 await assert.rejects(act.openVaultAction({vaultFile:p,output:file('legacy-restored2'),password:pass}));
});
test('archive default preserves existing destination and validates integrity',()=>{
 const d=file('extract');fs.mkdirSync(d);fs.writeFileSync(path.join(d,'a'),'old');
 arc.extractEntries({entries:[entry('a')]},d);
 assert.equal(fs.readFileSync(path.join(d,'a'),'utf8'),'old');
 assert.equal(fs.readFileSync(path.join(d,'a (1)'),'utf8'),'sample');
 assert.throws(()=>arc.extractEntries({entries:[entry('safe'),{...entry('bad'),sha256:'bad'}]},d));
 assert.equal(fs.existsSync(path.join(d,'safe')),false);
 assert.throws(()=>arc.extractEntries({entries:[entry('/abs')]},d));
 assert.throws(()=>arc.extractEntries({entries:[entry('C:\\abs')]},d));
});
test('archive rewrite retains V4 authenticated id and consumed limit',async()=>{
 const p=put('archive-input',b),v=file('archive.vault');
 await arc.createArchive([p],{output:v,password:pass,crypto:{maxOpens:2}});
 const opened=await arc.readArchive(v,pass);
 const id=opened.vault.id;
 await arc.writeArchive(v,opened.archive,opened.secret,opened.vault);
 const next=await arc.readArchive(v,pass);
 assert.equal(next.vault.id,id);
 await assert.rejects(arc.readArchive(v,pass));
});
test('streamed hash equals standard SHA-256 and SHA-512',()=>{
 const p=put('hash',Buffer.alloc(2*1024*1024+1,19));
 const expected=fs.readFileSync(p);
 for(const alg of ['sha256','sha512'])assert.equal(adv.hashFile(p)[alg],crypto.createHash(alg).update(expected).digest('hex'));
});
test('secure-delete refuses hard-linked file, retains both names',()=>{
 const a=put('hard-a',b),z=file('hard-b');fs.linkSync(a,z);
 assert.throws(()=>adv.secureDelete(a));
 assert.deepEqual(fs.readFileSync(a),b);assert.deepEqual(fs.readFileSync(z),b);
});
test('password estimator does not rate simple repetition or common words highly',()=>{
 assert.ok(adv.strength('Password123456!')<=25);
 assert.ok(adv.strength('abababababababab')<=25);
 assert.equal(adv.generatePassword(32).length,32);
});
test('password pipe reads CRLF and EOF without hanging or printing secrets',()=>{
 const r=run("const {promptPassword:p}=require('./prompt');(async()=>{const a=await p('A:');const b=await p('B:');if(a!=='one'||b!=='two')process.exitCode=2;try{await p('C:');process.exitCode=3}catch{}})().catch(()=>process.exitCode=4)",'one\r\ntwo\r\n');
 assert.equal(r.status,0,r.stderr);assert.ok(!r.stdout.includes('one'));assert.ok(!r.stdout.includes('two'));
});
test('normal prompt handles EOF and requires exact affirmative',()=>{
 let r=run("require('./ui').ask('question').then(()=>process.exitCode=2,()=>{})");
 assert.equal(r.status,0,r.stderr);
 r=run("require('./ui').confirm('confirm').then(v=>{if(v)process.exitCode=2})",'something\n');
 assert.equal(r.status,0,r.stderr);
});
test('terminal status escapes control codes',()=>{
 const r=run("require('./ui').warn('bad\\x1b[2Jname')",'',{NO_COLOR:'1'});
 assert.equal(r.status,0);assert.ok(!r.stdout.includes('\x1b[2J'));
});
test('security levels reject inherited object properties',()=>{
 assert.equal(sec.getLevel('high').id,'alta');
 assert.throws(()=>sec.getLevel('__proto__'));
 assert.throws(()=>sec.getLevel('constructor'));
});
test('untrusted account host is disabled without breaking local CLI modules',()=>{
 const r=run("const a=require('./account');a.login().then(x=>{if(x!==false)process.exitCode=2})",'',{VAULT_SITE_URL:'https://test.invalid',VAULT_ALLOW_DEV_SITE:'0'});
 assert.equal(r.status,0,r.stderr);assert.match(r.stderr,/VAULT_SITE_URL/);
});
test('development account uses independent file and fetch forbids redirects',()=>{
 const r=run("const a=require('./account');const assert=require('node:assert/strict');assert.match(a.FILE,/account-dev-/);a._internal.writeState({token:'synthetic'});global.fetch=async (url,options)=>{assert.equal(options.redirect,'error');assert.equal(url,'https://test.invalid/api/connect/logout');return {status:500,json:async()=>({})}};a.logout().then(x=>{assert.equal(x,false);assert.equal(a._internal.readState().token,undefined)}).catch(e=>{console.error(e);process.exitCode=2})",'',{VAULT_SITE_URL:'https://test.invalid',VAULT_ALLOW_DEV_SITE:'1'});
 assert.equal(r.status,0,r.stderr);
});
test('legacy authentication cannot mint a guest token',async()=>{
 await assert.rejects(require('../cli/src/auth.js').loginViaBrowser());
});
test('QR encrypt/decrypt roundtrip and non-clobber',async()=>{
 const output=file('note.vaultqr');
 const r=await qr.createQr({text:'hello',password:pass,file:output,terminal:false});
 const opened=await qr.openQr(r.link,{password:pass,json:true});
 assert.equal(opened.text,'hello');
 await assert.rejects(qr.createQr({text:'another',password:pass,file:output,terminal:false}));
 assert.equal(fs.readFileSync(output,'utf8'),r.link+'\n');
 const png=qr.qrPng(r.link);
 assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
});
test('invalid and oversized QR rejected before password prompt',async()=>{
 await assert.rejects(qr.openQr('VQR1.'+'a'.repeat(10000),{}));
 await assert.rejects(qr.createQr({text:'hello',password:'',terminal:false}));
});
test('installer detection distinguishes source from cache with _npx substring',()=>{
 const {installKind}=require('../cli/src/install.js');
 assert.equal(installKind({root:path.join(root,'_npx','source'),home:root}),'source');
 assert.equal(installKind({root:path.join(root,'.vault-cli'),home:root}),'script');
});
test('license checks real Ed25519 signatures, invalid date and required fields',async()=>{
 const {publicKey,privateKey}=crypto.generateKeyPairSync('ed25519');
 const publicKeys=[{kid:'test',x:publicKey.export({format:'jwk'}).x}];
 const payload={v:1,kid:'test',id:'synthetic',licensee:'Test',country:'IT',plan:'small',products:['core'],start:'2026-01-01',end:'2026-12-31',issued:'2026-01-01'};
 const sign=p=>{const data='VSL1.'+Buffer.from(JSON.stringify(p)).toString('base64url');return data+'.'+crypto.sign(null,Buffer.from(data),privateKey).toString('base64url')};
 const opts={publicKeys,today:'2026-06-01'};
 assert.equal((await verifyLicense(sign(payload),opts)).valid,true);
 assert.equal((await verifyLicense(sign({...payload,end:'2026-02-31'}),opts)).reason,'format');
 assert.equal((await verifyLicense(sign({...payload,end:undefined}),opts)).reason,'format');
 assert.equal((await verifyLicense(sign({...payload,products:[]}),opts)).reason,'format');
 assert.equal((await verifyLicense(sign(payload),{...opts,today:'2027-01-01'})).reason,'expired');
});
test('PDF recap uses private atomic output, mock renderer only',()=>{
 const r=run(`const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{EventEmitter}=require('node:events'),Module=require('node:module');
 class Mock extends EventEmitter { constructor(){super();this.y=0;} fontSize(){return this} fillColor(){return this} text(){return this} moveDown(){return this} strokeColor(){return this} lineWidth(){return this} moveTo(){return this} lineTo(){return this} stroke(){return this} end(){queueMicrotask(()=>{this.emit('data',Buffer.from('%PDF-mock'));this.emit('end')})} }
 const load=Module._load;Module._load=function(x,...args){return x==='pdfkit'?Mock:load.call(this,x,...args)};
 const {generateRecapPdf}=require('./pdfRecap');const out=path.join(process.env.HOME,'receipt-mock.pdf');
 (async()=>{fs.writeFileSync(out,'old');await assert.rejects(generateRecapPdf({}, {},out));assert.equal(fs.readFileSync(out,'utf8'),'old');await generateRecapPdf({password:'must-not-appear'},{overwrite:true},out);assert.equal(fs.readFileSync(out,'utf8'),'%PDF-mock');if(process.platform!=='win32')assert.equal(fs.statSync(out).mode & 511,384)})().catch(e=>{console.error(e);process.exitCode=2})`);
 assert.equal(r.status,0,r.stderr);
});
test('build checks version before copying files; complete fixture builds',()=>{
 const s=file('fake-repo');
 for(const d of ['scripts','core','packages/core']) fs.mkdirSync(path.join(s,d),{recursive:true});
 fs.copyFileSync(new URL('../scripts/build-core-package.mjs',import.meta.url),path.join(s,'scripts/build-core-package.mjs'));
 fs.writeFileSync(path.join(s,'packages/core/package.json'),'{"version":"1.0.0"}');
 const info=path.join(s,'packages/core/package-info.mjs');fs.writeFileSync(info,"export default {version:'0.0.0'}");
 for(const n of ['LICENSE','PERMISSIONS.md','COMMERCIAL.md','core/vault-engine.mjs','core/vault-qr.mjs'])fs.writeFileSync(path.join(s,n),n);
 const script=path.join(s,'scripts/build-core-package.mjs');
 let r=spawnSync(process.execPath,[script],{encoding:'utf8'});assert.notEqual(r.status,0);assert.equal(fs.existsSync(path.join(s,'packages/core/lib')),false);
 fs.writeFileSync(info,"export default {version:'1.0.0'}");
 r=spawnSync(process.execPath,[script],{encoding:'utf8'});assert.equal(r.status,0,r.stderr);assert.equal(fs.readFileSync(path.join(s,'packages/core/lib/vault-engine.mjs'),'utf8'),'core/vault-engine.mjs');
});
test('Core Lock never replaces one member of a pre-existing pair',async()=>{
 const source=put('core-source',b),recap=put('core-recap','existing recovery');
 await assert.rejects(act.createVaultAction({file:source,mode:'core-lock',recapPassword:pass,output:file('core-new.vault'),recapOutput:recap,overwrite:true}),/two files that belong together/);
 assert.equal(fs.readFileSync(recap,'utf8'),'existing recovery');
 assert.equal(fs.existsSync(file('core-new.vault')),false);
});
