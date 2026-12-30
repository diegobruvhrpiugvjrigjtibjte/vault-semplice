// Post-quantum exchange: the recipient creates a key pair once and publishes the public key;
// anyone can encrypt for it, only the private key file and its password open the vault.
// Run: node examples/post-quantum.mjs
import { createKeyFiles, encryptForPublicKey, openPostQuantum, detect } from '@vaultsemplice/core';

// Synthetic demo password and report; never reuse these in production.
// 1. The recipient (for example your server) creates the keys and keeps the private one.
const keys = await createKeyFiles('password of the private key, at least 10 characters');
console.log(`key pair ${keys.algorithm}, id ${keys.keyId.slice(0, 16)}...`);

// 2. A client encrypts with the public key only.
const report = new TextEncoder().encode('Quarterly report: confidential.');
const vault = await encryptForPublicKey(report, { fileName: 'report.txt', mimeType: 'text/plain' }, keys.publicKeyText);
console.log(`vault: ${vault.length} bytes, recognised as`, detect(vault));

// 3. The recipient opens it.
const opened = await openPostQuantum(vault, keys.privateKeyText, 'password of the private key, at least 10 characters');
console.log(`${opened.meta.fileName}: "${new TextDecoder().decode(opened.bytes)}"`);
