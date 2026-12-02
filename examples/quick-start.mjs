// Creates and opens a standard vault and a post-quantum vault. Run: npm run example
import { encryptVault, decryptVault } from '../core/vault.mjs';
import { generateKeyPair, protectPrivateKey, unlockPrivateKey, encryptPostQuantum, decryptPostQuantum } from '../core/post-quantum.mjs';

const secret = new TextEncoder().encode('Only for you.');
const text = (bytes) => new TextDecoder().decode(bytes);

// 1. Password vault
const vaultText = await encryptVault(secret, { name: 'note.txt', type: 'text/plain' }, 'a long password of yours');
const opened = await decryptVault(vaultText, 'a long password of yours');
console.log(`password vault     ${vaultText.length} characters -> "${text(opened.bytes)}"`);

// 2. Post-quantum vault: anyone with the public key can encrypt, only the private key opens
const { publicKey, secretKey, keyId } = await generateKeyPair();
const privateFile = await protectPrivateKey(secretKey, publicKey, keyId, 'password of the private key');
const pqVault = await encryptPostQuantum(secret, { fileName: 'note.txt', mimeType: 'text/plain' }, publicKey, keyId);
const key = await unlockPrivateKey(privateFile, 'password of the private key');
const result = await decryptPostQuantum(pqVault, key.secretKey, key.keyId);
console.log(`post-quantum vault ${pqVault.length} bytes -> "${text(result.bytes)}"`);
