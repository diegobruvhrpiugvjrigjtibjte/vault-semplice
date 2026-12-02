<p align="center">
  <a href="https://vaultsemplice.com"><img src="assets/banner.svg" alt="Vault Semplice: encrypt any file, the key stays yours" width="100%"></a>
</p>

<p align="center">
  <a href="https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/actions/workflows/test.yml"><img src="https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/actions/workflows/test.yml/badge.svg" alt="Tests"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-2563eb" alt="Apache 2.0 license"></a>
  <img src="https://img.shields.io/badge/node-20%2B-2563eb" alt="Node.js 20 or later">
  <a href="https://vaultsemplice.com"><img src="https://img.shields.io/badge/try%20it-vaultsemplice.com-111827" alt="Try it on vaultsemplice.com"></a>
</p>

<p align="center">
  <b>English</b> · <a href="README.it.md">Italiano</a>
</p>

This is the code that creates and opens `.vault` files in [Vault Semplice](https://vaultsemplice.com). You can read it, run it, test it and use it in your own programs. Encryption happens on your device, and the password is never sent anywhere.

| I want to… | Go to |
|---|---|
| encrypt a file now, without installing anything | [vaultsemplice.com](https://vaultsemplice.com) |
| install the program on my phone or computer | [Downloads](#downloads) |
| encrypt files and folders from the terminal | [Command line](#command-line) |
| create vaults from my own JavaScript | [Library](#library) |
| check how it works | [How a vault is made](#how-a-vault-is-made) and [the file format](docs/FORMAT.md) |
| know what it does not protect | [Limits](#limits) |

## Downloads

| System | Download |
|---|---|
| Android | [APK 1.3.0](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-1.3.0-Android.apk) |
| Windows x64 | [setup .exe](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-0.1.0-Windows-x64-setup.exe) |
| Windows ARM64 | [setup .exe](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-0.1.0-Windows-ARM64-setup.exe) · [.msi](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-0.1.0-Windows-ARM64.msi) |
| macOS Apple silicon | [.dmg](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-0.1.0-macOS-AppleSilicon.dmg) |
| macOS Intel | [.dmg](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-0.1.0-macOS-Intel.dmg) |
| Linux x86-64 | [.AppImage](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-0.1.0-Linux-x86_64.AppImage) · [.deb](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-0.1.0-Linux-amd64.deb) · [.rpm](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-0.1.0-Linux-x86_64.rpm) |
| Command line (Node.js 18+) | [CLI 2.1.0 .zip](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-CLI-2.1.0.zip) |
| Browser | [vaultsemplice.com](https://vaultsemplice.com) |

These are the same programs as on the [download page](https://vaultsemplice.com/download). To check a file, compare its SHA-256 with [SHA256SUMS.txt](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/SHA256SUMS.txt). The desktop programs are version 0.1.0 and the Windows installers are not signed, so Windows may show a warning: the [Windows guide](https://documentation.vaultsemplice.com/?guide=windows-security) explains it.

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

```mermaid
flowchart LR
  P[Password] --> K["PBKDF2-SHA-256<br>random 16-byte salt"]
  K --> A["AES-256-GCM<br>random 12-byte IV"]
  F[Your file] --> A
  M["Name, size, expiry,<br>opening limit"] -- authenticated --> A
  A --> V[(".vault file")]
```

The name, the expiry and the opening limit stay readable in the file, but they are tied to the encryption. If somebody edits them, the vault no longer opens.

With a post-quantum vault there is no shared password:

```mermaid
flowchart LR
  PK["Recipient's public key"] --> E[ML-KEM-768]
  E -- shared secret --> H[HKDF-SHA-256]
  H --> W["AES-256-GCM<br>wraps the file key"]
  R[Random 256-bit file key] --> W
  R --> C["AES-256-GCM<br>encrypts the file"]
  F[Your file] --> C
  W --> V[(".vault file")]
  C --> V
```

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
| <img src="assets/screenshot-web.png" alt="Create or open a vault on the website" width="420"> | <img src="assets/screenshot-desktop.png" alt="The desktop program" width="420"> |

## Security and contributing

Found a security problem? Please follow [SECURITY.md](SECURITY.md) and do not open a public issue. For everything else, open an issue or a pull request: `npm test` must pass, and existing vaults must keep opening.

Released under the [Apache License 2.0](LICENSE).
