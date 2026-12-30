<p align="center">
  <a href="https://vaultsemplice.com"><img src="assets/banner.svg" alt="Vault Semplice" width="100%"></a>
</p>

<p align="center">
  <a href="https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/actions/workflows/test.yml"><img src="https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/actions/workflows/test.yml/badge.svg" alt="Tests"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-PolyForm%20Noncommercial-2563eb" alt="PolyForm Noncommercial 1.0.0"></a>
  <a href="https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest"><img src="https://img.shields.io/github/v/release/diegobruvhrpiugvjrigjtibjte/vault-semplice?color=2563eb&label=release" alt="Latest release"></a>
  <img src="https://img.shields.io/badge/node-20.19%2B-2563eb" alt="Node.js 20.19+">
</p>

<p align="center">
  <b>English</b> · <a href="README.it.md">Italiano</a> &nbsp;|&nbsp; <a href="https://vaultsemplice.com">Try it in the browser</a> · <a href="docs/FORMAT.md">File format</a> · <a href="SECURITY.md">Security</a>
</p>

**Vault Semplice** turns any file into a `.vault` that only opens with your password or your private key. This repository has the code that creates and opens those files: read it, run it, test it, use it.

<p align="center">
  <a href="https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-1.8.4-Android.apk"><img src="https://img.shields.io/badge/Android-APK%201.8.4-3ddc84?style=for-the-badge&logo=android&logoColor=white" alt="Android APK 1.8.4"></a>
  <a href="https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-4.4.0-Windows-x64-setup.exe"><img src="https://img.shields.io/badge/Windows-x64-0078d4?style=for-the-badge" alt="Windows x64"></a>
  <a href="https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-4.4.0-macos-apple-silicon.tar.gz"><img src="https://img.shields.io/badge/macOS-Apple%20silicon-111827?style=for-the-badge&logo=apple&logoColor=white" alt="macOS Apple silicon"></a>
  <a href="https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-4.4.0-linux-x64.tar.gz"><img src="https://img.shields.io/badge/Linux-x64-fcc624?style=for-the-badge&logo=linux&logoColor=white" alt="Linux x64"></a>
  <a href="https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-CLI-4.3.0.zip"><img src="https://img.shields.io/badge/CLI-4.3.0-5b21b6?style=for-the-badge&logo=gnubash&logoColor=white" alt="CLI 4.3.0"></a>
</p>

<p align="center"><img src="assets/terminal.svg" alt="Creating and opening a vault from the terminal" width="100%"></p>

<table>
<tr>
<td align="center" width="33%"><img src="assets/icons/trial.svg" width="56" alt=""><br><b>Any file</b><br><sub>Documents, photos, archives, whole folders.</sub></td>
<td align="center" width="33%"><img src="assets/icons/privacy.svg" width="56" alt=""><br><b>On your device</b><br><sub>Encryption runs locally. The password is never sent.</sub></td>
<td align="center" width="33%"><img src="assets/icons/security.svg" width="56" alt=""><br><b>Tamper-evident</b><br><sub>Edit the name, the expiry or one byte: it no longer opens.</sub></td>
</tr>
<tr>
<td align="center" width="33%"><img src="assets/icons/pq.svg" width="56" alt=""><br><b>Post-quantum</b><br><sub>ML-KEM-1024 + X25519 vaults for a public key.</sub></td>
<td align="center" width="33%"><img src="assets/icons/cli.svg" width="56" alt=""><br><b>From the terminal</b><br><sub>Archives, search, integrity checks, EN and IT.</sub></td>
<td align="center" width="33%"><img src="assets/icons/docs.svg" width="56" alt=""><br><b>Documented format</b><br><sub>Every byte explained, with automated tests.</sub></td>
</tr>
</table>

## Quick start

You need [Git](https://git-scm.com) and [Node.js 20.19 or later](https://nodejs.org).

```bash
git clone https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice.git
cd vault-semplice
npm install
npm run example
```

The example creates and reopens a password vault and a post-quantum vault:

```text
password vault     298 bytes -> "Only for you."
post-quantum vault 1848 bytes -> "Only for you."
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
| Android | [APK 1.8.4](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-1.8.4-Android.apk) |
| Windows x64 | [setup .exe](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-4.4.0-Windows-x64-setup.exe) |
| Windows ARM64 | [setup .exe](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-4.4.0-Windows-ARM64-setup.exe) |
| macOS Apple silicon | [.tar.gz](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-4.4.0-macos-apple-silicon.tar.gz) |
| macOS Intel | [.tar.gz](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-4.4.0-macos-intel.tar.gz) |
| Linux | [x64 .tar.gz](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-4.4.0-linux-x64.tar.gz) · [ARM64 .tar.gz](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-4.4.0-linux-arm64.tar.gz) |
| Command line (Node.js 22+) | [CLI 4.3.0 .zip](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-CLI-4.3.0.zip) |
| Browser | [vaultsemplice.com](https://vaultsemplice.com) |

The programs are the same as on the [download page](https://vaultsemplice.com/download). To check a file, compare its SHA-256 with [SHA256SUMS.txt](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/SHA256SUMS.txt). A SHA-256 published next to the file shows a damaged download; it does not prove who published it. The desktop apps are version 4.4.0, in English and Italian, and work offline without an account. Since 4.3.0 the apps and the CLI can optionally connect your Vault Semplice account from the browser, to show your activity like the website dashboard; only the kind of action and of vault is sent, never files, names or passwords. On Windows the installer takes a few seconds, needs no administrator rights and can be removed from Settings > Apps. On macOS, extract the archive and double-click `INSTALLA-macOS.command`; on Linux, extract it and run `./install.sh`. The installers are not signed yet, so Windows and macOS may show a warning: the [apps guide](https://documentation.vaultsemplice.com/?guide=apps) and the [Windows guide](https://documentation.vaultsemplice.com/?guide=windows-security) explain it.

From 1 December to 8 January the website dashboard and the apps show snow that settles on the buttons; after that it turns itself off, and it can be turned on or off in Settings at any time. For a safe that keeps photos, videos and notes on the computer or the phone there is a separate app, [Vault Safe](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-safe).

## Command line

To install the program with one command (it downloads the package with its dependencies already inside, and Node.js too if it is missing, checking every SHA-256; no sudo or administrator rights):

```bash
curl --proto '=https' -fsSLo install.sh https://vaultsemplice.com/download/install.sh
# read the script before running it
bash install.sh      # macOS and Linux
```

```powershell
Invoke-WebRequest -Uri https://vaultsemplice.com/download/install.ps1 -OutFile install.ps1
# read the script before running it
powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1   # Windows
```

With Node.js 22 or later it also installs from npm, as [`@vaultsemplice/cli`](https://www.npmjs.com/package/@vaultsemplice/cli):

```bash
npm install -g @vaultsemplice/cli
```

The two scripts are in [cli/install](cli/install). From the source code:

```bash
cd cli
npm install
npm link        # makes the "vault" command available everywhere
```

Without `npm link`, write `node bin/vault.js` instead of `vault`. If you only want the program, the [download page](https://vaultsemplice.com/download) has the installers.

```console
$ vault create contract.txt --security high
✓ Vault created: contract.txt.vault (13 bytes encrypted) — security: High

$ vault open contract.txt.vault          # contract.txt is still there: nothing is overwritten
✓ File restored: contract (1).txt

$ vault open contract.txt.vault          # wrong password
✗ Wrong password or corrupted file

$ vault folder docs -o docs.vault
✓ Created docs.vault: 2 file(s)

$ vault verify docs.vault
✓ docs/a.txt
✓ docs/b.txt
✓ Integrity verified
```

The password is asked on screen and hidden. New passwords need at least 10 characters; a long phrase that you use nowhere else is better. Avoid passing secrets in command-line arguments, where shell history or other processes may expose them. Existing output files are preserved by default; use `--overwrite` only when intentionally replacing an output. Core Lock always requires two new paths: its vault and recovery document must remain a matching pair. Run `vault` with no arguments for the guided menu, in English or Italian (`vault lang en`, `vault lang it`).

<details>
<summary><b>The main commands</b></summary>

| Command | What it does |
|---|---|
| `vault create <file>` | encrypts a file; options `--security`, `--expires`, `--max-opens`, `--pdf` |
| `vault open <vault>` | decrypts and restores the file |
| `vault info <vault>` | shows the format; the name and the other details of a format 4 vault appear only when it is opened |
| `vault folder <folder>` · `vault pack <files…>` | one compressed vault with many files |
| `vault list` · `tree` · `search` · `stats` | look inside without extracting |
| `vault extract <vault>` | extracts files, refusing paths that leave the destination folder |
| `vault add` · `remove` · `rename` | change an archive |
| `vault verify <vault>` | checks the SHA-256 of every file |
| `vault rekey <vault>` | changes the password |
| `vault password -l 32` · `vault hash <file>` · `vault benchmark` | tools |
| `vault qr create` · `vault qr open` | Vault QR: a link, a note or a Wi-Fi network inside a QR code encrypted with a password ([format](docs/VAULT-QR.md)) |

The complete guide, with every option, the common errors and the privacy notes, is in [cli/README.md](cli/README.md) (also [in Italian](cli/README.it.md)).

</details>

## Library

`core/vault-engine.mjs` is the format 4 engine: the same file runs on vaultsemplice.com, in the CLI and in the macOS/Linux app, and the Windows and Android apps are ports of it. It works in browsers and in Node.js 20.19+.

```js
import { encryptPasswordVault, decryptPasswordVault } from './core/vault-engine.mjs';

const bytes = new TextEncoder().encode('Only for you.');
const vault = await encryptPasswordVault(bytes, { name: 'note.txt', type: 'text/plain' }, 'a long password', { securityLevel: 'alta' });
// vault is a Uint8Array starting with "VSVLT4PW": the name, size and dates are inside the encryption

const { bytes: plain, meta } = await decryptPasswordVault(vault, 'a long password');
console.log(meta.fileName, new TextDecoder().decode(plain)); // note.txt Only for you.
```

Post-quantum vaults are made for a public key. Anyone with the public key can create the vault; only the private key file and its password open it. The private key never leaves the engine unprotected.

```js
import { createKeyFiles, encryptForPublicKey, openPostQuantum } from './core/vault-engine.mjs';

const keys = await createKeyFiles('password of the key');   // keys.publicKeyText (.vspub), keys.privateKeyText (.vspriv)
const pqVault = await encryptForPublicKey(bytes, { fileName: 'note.txt' }, keys.publicKeyText);
const { bytes: opened } = await openPostQuantum(pqVault, keys.privateKeyText, 'password of the key');
```

`openAny(bytes, { password, privateKeyText, recapText, recapPassword })` opens any kind of vault, old formats included. `core/vault.mjs` and `core/post-quantum.mjs` are the version 2 code, kept as a reference.

## How a vault is made

<p align="center"><img src="assets/diagram-password.svg" alt="Password and random salt go through Argon2id; the key encrypts the file, its name and its details with AES-256-GCM" width="100%"></p>

Since format 4 the name, type, size, dates and opening limit are encrypted together with the file: without the password the file shows only the Argon2id settings. The content is padded, so the size of the file gives away only the approximate size of the original. If even one byte is changed, the vault does not open.

With a post-quantum vault there is no shared password:

<p align="center"><img src="assets/diagram-post-quantum.svg" alt="ML-KEM-1024 and X25519 with HKDF-SHA-512 protect a random file key, which encrypts the file with AES-256-GCM" width="100%"></p>

| | Password vault | Post-quantum vault |
|---|---|---|
| Content | AES-256-GCM | AES-256-GCM |
| Key | Argon2id, 64 MiB, 3, 6 or 10 passes (standard, alta, massima) | ML-KEM-1024 + X25519 and HKDF-SHA-512 |
| Private key protection | none needed | Argon2id (64 MiB, 3 passes) and AES-256-GCM |
| Metadata | encrypted with the file | encrypted with the file |

Every byte is described in [docs/FORMAT-4.md](docs/FORMAT-4.md); format 3 is in [docs/FORMAT-3.md](docs/FORMAT-3.md) and version 2 in [docs/FORMAT.md](docs/FORMAT.md).

## Compatibility

Since 4.0 every app writes format 4 and reads every older format:

| Vault made with | Website | CLI 4.x | Windows / macOS / Linux 4.x | Android 1.5+ |
|---|---|---|---|---|
| any app, format 4 (nothing readable, Core Lock 3) | opens | opens | opens | opens |
| format 3 (Argon2id, ML-KEM-1024 + X25519, Core Lock 2) | opens | opens | opens | opens |
| older versions (PBKDF2, ML-KEM-768, Core Lock 1) | opens | opens | opens | opens |

Apps older than 4.0 (Android 1.5) cannot open format 4 files. For someone still on an older app, choose "Compatible with older apps" (`--compat` in the CLI): it writes a version 2 vault. The samples in `tests/vectors` are opened by every app.

## Limits

- **A forgotten password cannot be recovered.** There is no copy of it.
- **A short password can be guessed.** Anyone with the file can try passwords offline. Use a long one, and the `massima` level for sensitive files.
- **Expiry and opening limits are checks made by the program, and exist only in password vaults.** They are protected against editing, but whoever knows the password can decrypt the file with other code. The openings of a format 4 vault are counted by each app on its own device. The CLI's local counter is not a global or tamper-proof limit; someone who controls the device can reset local state.
- **The name of the .vault file is chosen by you.** Format 4 hides the original name inside the file, but the app suggests the original name for the .vault file: change it if it says too much. Files in format 3 or older still show their name, type and size.
- **Version 1 vaults** do not authenticate their metadata. New password vaults use format 4 by default; the CLI's explicit legacy compatibility option writes format 2.
- **`vault secure-delete`** overwrites the file, but an SSD may keep old copies.

## Tests

```bash
npm install
npm install --prefix cli
npm test
```

The test suite covers wrong passwords, changed bytes, edited metadata, truncated files, absurd sizes, old formats, and vaults created by the CLI and opened by the library and the other way round.

## What is in this repository

```text
core/vault-engine.mjs     the format 4 engine shared by every app (password, post-quantum, Core Lock)
core/vault.mjs            version 2 password vaults (reference)
core/post-quantum.mjs     version 2 ML-KEM-768 vaults (reference)
cli/                      the "vault" command
docs/FORMAT-4.md          the format 4 specification, byte by byte
docs/FORMAT-3.md          the format 3 specification
docs/FORMAT.md            the version 2 format
examples/                 a program to start from
tests/                    tests, sample vaults and the cross-app samples in tests/vectors
```

The website interface, accounts and backups are not part of this repository.

## Screenshots

The desktop and installer pictures show version 2.2. The current version uses ML-KEM-1024 + X25519, can optionally connect an account, and has the license described [below](#license).

| Web | Desktop |
|---|---|
| <img src="assets/screenshot-web.png" alt="Create or open a vault on the website" width="420"> | <img src="assets/screenshot-desktop.png" alt="Vault Semplice 2.2 for Windows: home" width="420"> |

| Desktop: create a vault | Desktop: dark theme | Windows installer |
|---|---|---|
| <img src="assets/screenshot-desktop-create.png" alt="Creating a vault in three steps" width="280"> | <img src="assets/screenshot-desktop-dark.png" alt="Opening a vault in the dark theme" width="280"> | <img src="assets/screenshot-installer.png" alt="The Windows installer, English or Italian" width="280"> |

## Contributing

Found a security problem? Please follow [SECURITY.md](SECURITY.md) and do not open a public issue. For everything else, open an issue or a pull request: `npm test` must pass, and existing vaults must keep opening. By sending a contribution you agree that Diego Lacarbonara may distribute it under the license of this repository and under commercial licenses.

## License

Copyright 2026 Diego Lacarbonara. The code is public so that anyone can check what Vault Semplice does, but it is not open source: it is released under the [PolyForm Noncommercial License 1.0.0](LICENSE), with the [additional permissions](PERMISSIONS.md) below.

| Free, for everyone | Free, for noncommercial use | Needs a [commercial license](COMMERCIAL.md) |
|---|---|---|
| use the official apps, site, CLI and extension, also for professional work | study, change and share the code for personal, hobby, research or educational use | put the code, or code based on it, in a program, website, app or service that is sold, makes money or is used in a business |
| read, build and test the code to check its security | use it in charities, schools, public research and government institutions | use modified versions inside a company's own software |
| write your own program for the file format (format specs and sample files also under CC BY 4.0) | | |

Vault Semplice 4.3.0, CLI 4.2.1 and their earlier versions were released under the GNU AGPL v3, and keep that license. The versions released under the AGPL or MIT get no support: help, fixes and security updates cover only the current version. Indicative prices of the commercial license: [vaultsemplice.com/license](https://vaultsemplice.com/license#prices). For a commercial license open a professional profile on the [developer portal](https://vaultsemplice.com/developers), which also has packages for JavaScript, .NET and Java, or write to info@vaultsemplice.com. The Vault Semplice name and logo are not covered by the license.
