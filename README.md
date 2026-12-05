<p align="center">
  <a href="https://vaultsemplice.com"><img src="assets/banner.svg" alt="Vault Semplice" width="100%"></a>
</p>

<p align="center">
  <a href="https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/actions/workflows/test.yml"><img src="https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/actions/workflows/test.yml/badge.svg" alt="Tests"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0-2563eb" alt="AGPL 3.0"></a>
  <a href="https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest"><img src="https://img.shields.io/github/v/release/diegobruvhrpiugvjrigjtibjte/vault-semplice?color=2563eb&label=release" alt="Latest release"></a>
  <img src="https://img.shields.io/badge/node-20%2B-2563eb" alt="Node.js 20+">
</p>

<p align="center">
  <b>English</b> · <a href="README.it.md">Italiano</a> &nbsp;|&nbsp; <a href="https://vaultsemplice.com">Try it in the browser</a> · <a href="docs/FORMAT.md">File format</a> · <a href="SECURITY.md">Security</a>
</p>

**Vault Semplice** turns any file into a `.vault` that only opens with your password or your private key. This repository has the code that creates and opens those files: read it, run it, test it, use it.

<p align="center">
  <a href="https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-1.3.0-Android.apk"><img src="https://img.shields.io/badge/Android-APK%201.3.0-3ddc84?style=for-the-badge&logo=android&logoColor=white" alt="Android APK 1.3.0"></a>
  <a href="https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-2.2.0-Windows-x64-setup.exe"><img src="https://img.shields.io/badge/Windows-x64-0078d4?style=for-the-badge" alt="Windows x64"></a>
  <a href="https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-2.2.0-macos-apple-silicon.tar.gz"><img src="https://img.shields.io/badge/macOS-Apple%20silicon-111827?style=for-the-badge&logo=apple&logoColor=white" alt="macOS Apple silicon"></a>
  <a href="https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-2.2.0-linux-x64.tar.gz"><img src="https://img.shields.io/badge/Linux-x64-fcc624?style=for-the-badge&logo=linux&logoColor=white" alt="Linux x64"></a>
  <a href="https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-CLI-2.1.0.zip"><img src="https://img.shields.io/badge/CLI-2.1.0-5b21b6?style=for-the-badge&logo=gnubash&logoColor=white" alt="CLI 2.1.0"></a>
</p>

<p align="center"><img src="assets/terminal.svg" alt="Creating and opening a vault from the terminal" width="100%"></p>

<table>
<tr>
<td align="center" width="33%"><img src="assets/icons/trial.svg" width="56" alt=""><br><b>Any file</b><br><sub>Documents, photos, archives, whole folders.</sub></td>
<td align="center" width="33%"><img src="assets/icons/privacy.svg" width="56" alt=""><br><b>On your device</b><br><sub>Encryption runs locally. The password is never sent.</sub></td>
<td align="center" width="33%"><img src="assets/icons/security.svg" width="56" alt=""><br><b>Tamper-evident</b><br><sub>Edit the name, the expiry or one byte: it no longer opens.</sub></td>
</tr>
<tr>
<td align="center" width="33%"><img src="assets/icons/pq.svg" width="56" alt=""><br><b>Post-quantum</b><br><sub>ML-KEM-768 vaults for a public key.</sub></td>
<td align="center" width="33%"><img src="assets/icons/cli.svg" width="56" alt=""><br><b>From the terminal</b><br><sub>Archives, search, integrity checks, EN and IT.</sub></td>
<td align="center" width="33%"><img src="assets/icons/docs.svg" width="56" alt=""><br><b>Documented format</b><br><sub>Every field explained, 36 tests.</sub></td>
</tr>
</table>

## Quick start

You need [Git](https://git-scm.com) and [Node.js 20 or later](https://nodejs.org).

```bash
git clone https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice.git
cd vault-semplice
npm install
npm run example
```

The example creates and reopens a password vault and a post-quantum vault:

```text
password vault     417 characters -> "Only for you."
post-quantum vault 1681 bytes -> "Only for you."
```

## See it refuse a forged file

Someone who gets your vault removes the limit of one opening, without knowing the password:

```js
import { encryptVault, decryptVault } from './core/vault.mjs';

const text = await encryptVault(new TextEncoder().encode('Pay 10 euro.'), { name: 'invoice.txt' }, 'a long password', { maxOpens: 1 });
const edited = JSON.stringify({ ...JSON.parse(text), maxOpens: 0 });

await decryptVault(text, 'a long password').then(() => console.log('original: opens'));
await decryptVault(edited, 'a long password').catch((e) => console.log('edited:', e.message));
```

```text
original: opens
edited: Wrong password or modified file
```

## Downloads

| System | Download |
|---|---|
| Android | [APK 1.3.0](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-1.3.0-Android.apk) |
| Windows x64 | [setup .exe](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-2.2.0-Windows-x64-setup.exe) |
| Windows ARM64 | [setup .exe](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-2.2.0-Windows-ARM64-setup.exe) |
| macOS Apple silicon | [.tar.gz](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-2.2.0-macos-apple-silicon.tar.gz) |
| macOS Intel | [.tar.gz](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-2.2.0-macos-intel.tar.gz) |
| Linux | [x64 .tar.gz](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-2.2.0-linux-x64.tar.gz) · [ARM64 .tar.gz](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-2.2.0-linux-arm64.tar.gz) |
| Command line (Node.js 18+) | [CLI 2.1.0 .zip](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-CLI-2.1.0.zip) |
| Browser | [vaultsemplice.com](https://vaultsemplice.com) |

The programs are the same as on the [download page](https://vaultsemplice.com/download). To check a file, compare its SHA-256 with [SHA256SUMS.txt](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/SHA256SUMS.txt). The desktop apps are version 2.2.0, in English and Italian, and work offline without an account. On Windows the installer takes a few seconds, needs no administrator rights and can be removed from Settings > Apps. On macOS, extract the archive and double-click `INSTALLA-macOS.command`; on Linux, extract it and run `./install.sh`. The installers are not signed yet, so Windows and macOS may show a warning: the [apps guide](https://documentation.vaultsemplice.com/?guide=apps) and the [Windows guide](https://documentation.vaultsemplice.com/?guide=windows-security) explain it.

## Command line

```bash
cd cli
npm install
npm link        # makes the "vault" command available everywhere
```

Without `npm link`, write `node bin/vault.js` instead of `vault`. If you only want the program, the [download page](https://vaultsemplice.com/download) has the installers.

```console
$ vault create contract.txt --security high
✓ Vault created: contract.txt.vault (13 bytes encrypted) — security: High

$ vault open contract.txt.vault
✓ File restored: contract.txt

$ vault open contract.txt.vault          # wrong password
✗ Wrong password or corrupted file

$ vault folder docs -o docs.vault
✓ Created docs.vault: 2 file(s)

$ vault verify docs.vault
✓ docs/a.txt
✓ docs/b.txt
✓ Integrity verified
```

The password is asked on screen and hidden. Run `vault` with no arguments for the guided menu, in English or Italian (`vault lang en`, `vault lang it`).

<details>
<summary><b>The main commands</b></summary>

| Command | What it does |
|---|---|
| `vault create <file>` | encrypts a file; options `--security`, `--expires`, `--max-opens`, `--pdf` |
| `vault open <vault>` | decrypts and restores the file |
| `vault info <vault>` | shows the metadata without the password |
| `vault folder <folder>` · `vault pack <files…>` | one compressed vault with many files |
| `vault list` · `tree` · `search` · `stats` | look inside without extracting |
| `vault extract <vault>` | extracts files, refusing paths that leave the destination folder |
| `vault add` · `remove` · `rename` | change an archive |
| `vault verify <vault>` | checks the SHA-256 of every file |
| `vault rekey <vault>` | changes the password |
| `vault password -l 32` · `vault hash <file>` · `vault benchmark` | tools |
| `vault r2 …` | uploads and downloads vaults on your own Cloudflare R2 bucket |

The complete guide, in Italian, is in [cli/README.md](cli/README.md).

</details>

## Library

`core/vault.mjs` has no dependencies and works in browsers and in Node.js.

```js
import { encryptVault, decryptVault } from './core/vault.mjs';

const bytes = new TextEncoder().encode('Only for you.');
const vaultText = await encryptVault(bytes, { name: 'note.txt', type: 'text/plain' }, 'a long password');

const { bytes: plain, vault } = await decryptVault(vaultText, 'a long password');
console.log(vault.fileName, new TextDecoder().decode(plain)); // note.txt Only for you.
```

`core/post-quantum.mjs` encrypts for a public key. Anyone with the public key can create the vault, and only the private key opens it.

```js
import { generateKeyPair, protectPrivateKey, unlockPrivateKey, encryptPostQuantum, decryptPostQuantum } from './core/post-quantum.mjs';

const { publicKey, secretKey, keyId } = await generateKeyPair();
const privateFile = await protectPrivateKey(secretKey, publicKey, keyId, 'password of the key'); // save this one

const pqVault = await encryptPostQuantum(bytes, { fileName: 'note.txt' }, publicKey, keyId);
const key = await unlockPrivateKey(privateFile, 'password of the key');
const { bytes: opened } = await decryptPostQuantum(pqVault, key.secretKey, key.keyId);
```

`decryptPostQuantum` clears the private key bytes it receives from memory: call `unlockPrivateKey` again before opening another vault.

## How a vault is made

<p align="center"><img src="assets/diagram-password.svg" alt="Diagram" width="100%"></p>

The name, the expiry and the opening limit stay readable in the file, but they are tied to the encryption. If somebody edits them, the vault no longer opens.

With a post-quantum vault there is no shared password:

<p align="center"><img src="assets/diagram-post-quantum.svg" alt="Diagram" width="100%"></p>

| | Password vault | Post-quantum vault |
|---|---|---|
| Content | AES-GCM, 256 bit (128 and 192 also supported) | AES-256-GCM |
| Key | PBKDF2-SHA-256, 250,000 iterations by default | ML-KEM-768 and HKDF-SHA-256 |
| Private key protection | none needed | Argon2id (64 MiB, 3 passes) and AES-256-GCM |
| Metadata | authenticated since version 2 | authenticated |

Every field is described in [docs/FORMAT.md](docs/FORMAT.md).

## Compatibility

Password vaults:

| Vault made with | CLI and this library | vaultsemplice.com |
|---|---|---|
| the website | opens | opens |
| the CLI, `standard` level (250,000 iterations) | opens | opens |
| the CLI, `high` (600,000) or `maximum` (1,200,000) | opens | **does not open yet** |

Post-quantum vaults open on the website and with this library, not with the CLI.

## Limits

- **A forgotten password cannot be recovered.** There is no copy of it.
- **A short password can be guessed.** Anyone with the file can try passwords offline. Use a long one, and the `high` level for sensitive files you open with the CLI.
- **Expiry and opening limits are checks made by the program.** They are protected against editing, but whoever knows the password can decrypt the file with other code. The number of openings already used is not authenticated.
- **File name, type and size are visible** without the password or the private key. Rename the file first if the name says too much.
- **Version 1 vaults** do not authenticate their metadata. New vaults are version 2.
- **`vault secure-delete`** overwrites the file, but an SSD may keep old copies.

## Tests

```bash
npm install
npm install --prefix cli
npm test
```

36 tests cover wrong passwords, changed bytes, edited metadata, truncated files, absurd sizes, old formats, and vaults created by the CLI and opened by the library and the other way round.

## What is in this repository

```text
core/vault.mjs            password vaults, the generation code of the website
core/post-quantum.mjs     ML-KEM-768 vaults and key files, the post-quantum engine of the website
cli/                      the "vault" command, version 2.1
docs/FORMAT.md            the .vault format, field by field
examples/                 a program to start from
tests/                    tests and sample vaults
```

The website interface, accounts, backups and the Core Lock mode are not part of this repository.

## Screenshots

| Web | Desktop |
|---|---|
| <img src="assets/screenshot-web.png" alt="Create or open a vault on the website" width="420"> | <img src="assets/screenshot-desktop.png" alt="Vault Semplice 2.2 for Windows: home" width="420"> |

| Desktop: create a vault | Desktop: dark theme | Windows installer |
|---|---|---|
| <img src="assets/screenshot-desktop-create.png" alt="Creating a vault in three steps" width="280"> | <img src="assets/screenshot-desktop-dark.png" alt="Opening a vault in the dark theme" width="280"> | <img src="assets/screenshot-installer.png" alt="The Windows installer, English or Italian" width="280"> |

## Contributing

Found a security problem? Please follow [SECURITY.md](SECURITY.md) and do not open a public issue. For everything else, open an issue or a pull request: `npm test` must pass, and existing vaults must keep opening.

## License

Copyright (C) 2026 Vault Semplice. The code in this repository is free software under the [GNU Affero General Public License v3](LICENSE).

| You can | You must | You cannot |
|---|---|---|
| use it for free, also for work | keep the license and the copyright notice | put it in a closed program that you distribute |
| study, change and share it | publish your changed source under the same license, also when people use it through a website | use the Vault Semplice name and logo as if your version were ours |
