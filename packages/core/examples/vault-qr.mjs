// Vault QR: a QR code whose content (link, text, Wi-Fi) opens only with the password.
// Run: node examples/vault-qr.mjs
import { writeFile } from 'node:fs/promises';
import { VaultQr } from '@vaultsemplice/core';

const code = await VaultQr.seal('https://example.com/private-meeting', 'password for the guests');
const link = VaultQr.link(code); // opens in the Vault Semplice apps and on vaultsemplice.com/qr
await writeFile('vault-qr.svg', VaultQr.qrSvg(link), { flag: 'wx', mode: 0o600 });
console.log(`vault-qr.svg written, ${link.length} characters in the QR code`);
console.log('opened:', await VaultQr.open(link, 'password for the guests'));
