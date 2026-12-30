# @vaultsemplice/core

The encryption engine of [Vault Semplice](https://vaultsemplice.com) for your own programs. It is the same code used by the website, the apps for Windows, macOS, Linux and Android and the command line, so the files it makes open everywhere.

[Italiano](README.it.md) · [Developer portal](https://vaultsemplice.com/developers) · [Documentation](https://vaultsemplice.com/developers/docs) · [License](https://vaultsemplice.com/license)

## What it does

- **Password vaults**: Argon2id (64 MiB, 3, 6 or 10 passes) and AES-256-GCM. Name, size and dates of the file are encrypted inside: the contents and metadata are encrypted, but the format and approximate length remain visible.
- **Post-quantum vaults**: hybrid ML-KEM-1024 + X25519. Whoever has the public key can encrypt; only the private key file and its password open the vault.
- **Core Lock**: many layers of encryption, opened only with the recovery document and its password.
- **Vault QR**: QR codes whose content opens only with a password.
- **License check**: verifies the commercial license key offline, with the Ed25519 public key included here.

It runs on Node.js 20.19 or later, in modern browsers, Deno, Bun and Cloudflare Workers. It does not connect to the network.

## Install

```sh
npm install ./vaultsemplice-core-4.4.1.tgz
```

Download the package from the [developer portal](https://vaultsemplice.com/developers/account#downloads), with a free professional profile: your copy comes with its SHA-256 checksum and a personal signature. It is not on npm.

## Examples

```js
import { encryptPasswordVault, decryptPasswordVault } from '@vaultsemplice/core';

const bytes = new TextEncoder().encode('Only for you.');
const vault = await encryptPasswordVault(bytes, { name: 'note.txt', type: 'text/plain' }, 'a long password', { securityLevel: 'standard' });
// write `vault` to note.txt.vault: the Vault Semplice apps open it with the same password

const opened = await decryptPasswordVault(vault, 'a long password');
console.log(opened.meta.fileName, new TextDecoder().decode(opened.bytes));
```

```js
import { createKeyFiles, encryptForPublicKey, openPostQuantum } from '@vaultsemplice/core';

const keys = await createKeyFiles('password of the private key');           // once, on the recipient side
const vault = await encryptForPublicKey(bytes, { fileName: 'report.pdf' }, keys.publicKeyText);
const opened = await openPostQuantum(vault, keys.privateKeyText, 'password of the private key');
```

```js
import { openAny, detect } from '@vaultsemplice/core';

detect(fileBytes);                               // { kind: 'password' | 'post-quantum' | 'core-lock' | ..., version }
const opened = await openAny(fileBytes, { password });   // any kind of vault, versions 1 to 4
```

More in [`examples/`](examples): encrypting a file on disk, the post-quantum exchange, Vault QR and the license check.

Errors are `VaultError` with a stable `code`: `auth` (wrong password or modified file), `unlock` (wrong password of the private key), `weakPassword`, `tooLarge`, `keyMismatch`, `unsupported`, `expired`, `maxOpens`.

## License check

Companies with a commercial license receive a key that starts with `VSL1.`. Your product can check it at start-up, without any network request:

```js
import { verifyLicense } from '@vaultsemplice/core';

const result = await verifyLicense(process.env.VAULT_SEMPLICE_LICENSE);
if (!result.valid) console.warn(`Vault Semplice license: ${result.reason}`);
```

The check is mathematical (Ed25519 signature and dates). Whether a license was revoked can be seen at [vaultsemplice.com/developers/verify](https://vaultsemplice.com/developers/verify).

## License

The code is released under the [PolyForm Noncommercial License 1.0.0](LICENSE) with [additional permissions](PERMISSIONS.md):

- free for personal use, study, research, teaching, charities and public institutions, and for checking its security;
- putting it into a product or service that makes money needs a **commercial license**: see [COMMERCIAL.md](COMMERCIAL.md), the [indicative prices](https://vaultsemplice.com/license#prices) and the [developer portal](https://vaultsemplice.com/developers), where you can ask for a quotation.

Support covers only the current version. Copyright 2026 Diego Lacarbonara.

For older private keys, explicit recovery can use `allowLegacyPasswordForms: true` if normalization compatibility is needed. The SDK tests do not independently establish native or browser parity.
