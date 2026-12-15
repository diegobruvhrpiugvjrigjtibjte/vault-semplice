// Creates and opens a password vault and a post-quantum vault with the format 3 engine. Run: npm run example
import { encryptPasswordVault, decryptPasswordVault, createKeyFiles, encryptForPublicKey, openPostQuantum } from '../core/vault-engine.mjs';

const secret = new TextEncoder().encode('Only for you.');
const text = (bytes) => new TextDecoder().decode(bytes);

// 1. Password vault (Argon2id; level standard, alta or massima)
const vaultText = await encryptPasswordVault(secret, { name: 'note.txt', type: 'text/plain' }, 'a long password of yours', { level: 'standard' });
const opened = await decryptPasswordVault(vaultText, 'a long password of yours');
console.log(`password vault     ${vaultText.length} characters -> "${text(opened.bytes)}"`);

// 2. Post-quantum vault (ML-KEM-1024 + X25519): anyone with the public key can encrypt,
//    only the private key file and its password open it
const keys = await createKeyFiles('password of the private key');
const pqVault = await encryptForPublicKey(secret, { fileName: 'note.txt', mimeType: 'text/plain' }, keys.publicKeyText);
const result = await openPostQuantum(pqVault, keys.privateKeyText, 'password of the private key');
console.log(`post-quantum vault ${pqVault.length} bytes -> "${text(result.bytes)}"`);
