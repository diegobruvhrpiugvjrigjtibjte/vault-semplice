// Encrypts a file on disk with a password and opens it again.
// Run: node examples/encrypt-file.mjs <file> "<password>"
import { readFile, writeFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { encryptPasswordVault, decryptPasswordVault } from '@vaultsemplice/core';

const [file, password] = process.argv.slice(2);
if (!file || !password) {
  console.error('Usage: node examples/encrypt-file.mjs <file> "<password>"');
  process.exit(1);
}

const bytes = await readFile(file);
const vault = await encryptPasswordVault(bytes, { name: basename(file), type: 'application/octet-stream' }, password, { securityLevel: 'standard' });
await writeFile(`${file}.vault`, vault);
console.log(`${file}.vault written (${vault.length} bytes): the name, size and dates are inside, encrypted.`);

const opened = await decryptPasswordVault(vault, password);
console.log(`opened again: ${opened.meta.fileName}, ${opened.bytes.length} bytes, identical: ${Buffer.compare(opened.bytes, bytes) === 0}`);
