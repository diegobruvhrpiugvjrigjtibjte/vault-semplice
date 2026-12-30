# Vault Semplice for the terminal

Encrypt files and folders from the terminal. The same files also open on [vaultsemplice.com](https://vaultsemplice.com) and in the current Vault Semplice apps for Windows, macOS, Linux and Android.

**English** · [Italiano](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/blob/main/cli/README.it.md) · [Web page](https://vaultsemplice.com/download/cli) · [Guides](https://documentation.vaultsemplice.com/?guide=cli) · [Privacy](#privacy) · [If something goes wrong](#if-something-goes-wrong)

- Files are encrypted on your computer: no upload, and no account needed.
- Passwords: Argon2id (64 MiB) and AES-256-GCM. Post-quantum keys: ML-KEM-1024 + X25519.
- Works on Windows, macOS and Linux, in English and Italian.

## Install

You need [Node.js](https://nodejs.org) 22 or later. Check with `node --version`.

```sh
npm install -g @vaultsemplice/cli
vault
```

`vault` with no arguments opens a guided menu. If the computer already has another program called `vault`, use `vaultsemplice`: it is the same command.

To try it without installing:

```sh
npx @vaultsemplice/cli
```

### Without npm

These commands also download Node.js if it is missing, and need no administrator rights.

```powershell
# Windows (PowerShell)
Invoke-WebRequest -Uri https://vaultsemplice.com/download/install.ps1 -OutFile install.ps1
# read the script before running it
powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1
```

```sh
# macOS and Linux
curl --proto '=https' -fsSLo install.sh https://vaultsemplice.com/download/install.sh
# read the script before running it
bash install.sh
```

You can also download the files yourself. They already contain everything except Node.js: extract the archive, then double-click `start.bat` on Windows or run `./start.sh` on macOS and Linux.

| File | For | Checksum |
|---|---|---|
| [ZIP](https://vaultsemplice.com/download/vault-cli-aggiornato.zip) | Windows | [SHA-256](https://vaultsemplice.com/download/vault-cli-aggiornato.zip.sha256) |
| [tar.gz](https://vaultsemplice.com/download/vault-cli-aggiornato.tar.gz) | macOS and Linux | [SHA-256](https://vaultsemplice.com/download/vault-cli-aggiornato.tar.gz.sha256) |

### Update and remove

```sh
vault update       # with npm; otherwise it tells you how to update
vault uninstall    # or: npm uninstall -g @vaultsemplice/cli
```

`vault uninstall` also deletes the settings and the account connection saved on this computer. Your `.vault` files are never touched.

## First steps

```sh
vault create report.pdf            # asks for a password, writes report.pdf.vault
vault open report.pdf.vault        # asks for the password, restores report.pdf
vault folder Documents -o documents.vault
vault list documents.vault
```

There is no way to recover a lost password: nobody, including us, can open the file without it. Before deleting an original, open the vault once and check that the file is right.

## All commands

`vault --help` lists the commands and `vault create --help` shows the options of one command. File names with spaces go in quotes: `vault create "my file.pdf"`.

### One file

| Command | What it does |
|---|---|
| `vault create <file>` | Encrypts a file |
| `vault open <vault>` | Restores the original file, whatever the kind of vault |
| `vault info <vault>` | Shows the kind of vault without opening it. Name, size and dates stay encrypted |
| `vault security-levels` | Lists the protection levels |

Options of `vault create`:

| Option | Meaning |
|---|---|
| `-o, --output <path>` | Name of the `.vault` file |
| `-p, --password <password>` | Password in the command. It stays in the terminal history: better to leave it out and type it when asked |
| `--security <level>` | `standard` (3 passes), `high` (6) or `maximum` (10) |
| `--expires <date>` | Expiry, for example `2027-01-31T23:59:00Z` |
| `--max-opens <n>` | Maximum number of opens, counted on each computer. `0` means no limit |
| `--public-key <file.vspub>` | Post-quantum vault for the owner of that key |
| `--core-lock` | Core Lock: many layers of encryption and a recovery document |
| `--layers <n>` | Number of Core Lock layers, from 1 to 1000 |
| `--recap-password <password>` | Password of the Core Lock recovery document |
| `--recap-output <path>` | Where to save the recovery document |
| `--compat` | Older format, for apps not updated for a long time |
| `--pdf` | Also writes a summary PDF, without the password but with the name, path and size of the file readable |
| `--overwrite` | Replaces the output file if it already exists |

`--expires`, `--max-opens`, `--security`, `--compat` and `--pdf` are only for password vaults: with `--public-key` or `--core-lock` the command stops instead of ignoring them.

Options of `vault open`:

| Option | Meaning |
|---|---|
| `-o, --output <path>` | Where to write the restored file |
| `-p, --password <password>` | Password of the vault |
| `--private-key <file.vspriv>` | Private key, for post-quantum vaults |
| `--key-password <password>` | Password of the private key |
| `--recap <file>` | Recovery document, for Core Lock vaults |
| `--recap-password <password>` | Password of the recovery document |
| `--overwrite` | Replaces the file given with `-o` if it already exists |

### Folders and archives

These commands accept `-p, --password` and `-k, --key-file <path>`. A key file is a second file needed together with the password: if you lose it, the archive cannot be opened.

| Command | What it does |
|---|---|
| `vault folder <folder> -o <vault>` | Encrypts a whole folder |
| `vault pack <files...> -o <vault>` | Puts several files in one vault |
| `vault list <vault>` | Lists the contents |
| `vault tree <vault>` | Shows the folder tree |
| `vault search <vault> <text>` | Searches the file names |
| `vault stats <vault>` | Number and size of the files |
| `vault extract <vault> -o <folder>` | Extracts the files. `--filter <text>` takes only some of them, `--overwrite` replaces files already there |
| `vault add <vault> <files...>` | Adds files |
| `vault remove <vault> <name>` | Removes a file from the vault |
| `vault rename <vault> <old> <new>` | Renames a file in the vault |
| `vault verify <vault>` | Checks every file against its SHA-256 |
| `vault rekey <vault>` | Changes the password. Also `--new-password` and `--new-key-file` |

An archive holds about 380 MB at most.

### Post-quantum keys and Core Lock

```sh
vault keygen -o my-key                                  # my-key.vspub to share, my-key.vspriv to keep
vault create report.pdf --public-key my-key.vspub
vault open report.pdf.vault --private-key my-key.vspriv

vault create report.pdf --core-lock                     # also writes report.pdf-core-lock.vsrecap
vault open report.pdf.vault --recap report.pdf-core-lock.vsrecap
```

`vault keygen` also accepts `-p, --password` (password of the private key, at least 10 characters) and `--force` (overwrites existing keys).

### Vault QR

A normal QR code whose content opens only with a password.

```sh
vault qr create                                                    # guided
vault qr create --link "https://example.com/doc" --png code.png --svg code.svg
vault qr create --text "The gate code is 4815"
vault qr create --wifi "Home" --wifi-password "network password" --security WPA --file home.vaultqr
vault qr open home.vaultqr
```

`vault qr create` also accepts `-p, --password` and `--no-terminal` (does not draw the code). `vault qr open` accepts a link, a code or a `.vaultqr` file, plus `-p, --password` and `--json`.

### Tools

| Command | What it does |
|---|---|
| `vault password --length 32` | Generates a password. `--check` measures one, asking for it |
| `vault hash <file>` | SHA-256 and SHA-512 of a file |
| `vault vaults [folder]` | Lists the `.vault` files in a folder |
| `vault benchmark` | Measures the speed of your computer |
| `vault secure-delete <file> --yes` | Overwrites and deletes a file. On SSDs, and where backups exist, copies may remain |

### Program and account

| Command | What it does |
|---|---|
| `vault` or `vault start` | Guided menu |
| `vault lang en` / `vault lang it` | Language |
| `vault doctor` | Checks the installation and shows how it was installed |
| `vault status` · `vault config` | Version, folder and settings |
| `vault update` · `vault uninstall` | Updates or removes the program |
| `vault login` · `vault signup` | Connects a Vault Semplice account from the browser (optional) |
| `vault account` | Your activity. `--json` prints it as data |
| `vault whoami` · `vault logout` | Connected account; disconnects this computer |
| `vault hints off` | Stops the occasional tip about signing in. `on` brings it back |

## If something goes wrong

Start with `vault doctor`. It shows the Node.js version and which copy of the program is running.

### While installing

| Message | What to do |
|---|---|
| `npm: command not found`, `'npm' is not recognized` | Node.js is missing. Install the LTS version from [nodejs.org](https://nodejs.org) and open a new terminal, or use the command [without npm](#without-npm) |
| `EACCES: permission denied` (macOS, Linux) | npm cannot write to its folder. Do not use `sudo`: follow [these steps](#eacces-on-macos-and-linux) |
| `npm.ps1 cannot be loaded because running scripts is disabled` (Windows) | PowerShell blocks scripts. Use `npm.cmd install -g @vaultsemplice/cli`, then start the program with `vault.cmd`. The Command Prompt (`cmd`) does not have this limit |
| `EEXIST: file already exists` | Another program already owns the name `vault`, often HashiCorp Vault. Do not use `--force`, which would replace it. Use `npx @vaultsemplice/cli` |
| `EBADENGINE`, `Node.js … detected: Node.js 22 or newer is required` | Update Node.js from [nodejs.org](https://nodejs.org) |
| `E404 Not Found` | Check the name, `@vaultsemplice/cli`, and that `npm config get registry` answers `https://registry.npmjs.org/` |
| `ENOTFOUND`, `ETIMEDOUT`, `ECONNRESET` | npm cannot reach the internet. Try again; on a company network set the proxy with `npm config set https-proxy http://address:port` |
| `SELF_SIGNED_CERT_IN_CHAIN`, `UNABLE_TO_VERIFY_LEAF_SIGNATURE` | A company network or an antivirus inspects connections. Ask for its certificate and set `NODE_EXTRA_CA_CERTS=/path/certificate.pem`. Do not turn off `strict-ssl` |
| `EINTEGRITY` | Damaged download. Run `npm cache clean --force` and install again |
| `npm warn deprecated …` | Only a warning about two libraries used for the summary PDF. The installation is fine |
| `EPERM`, `EBUSY` (Windows) | A file is in use. Close the other terminals running `vault` and try again |

#### EACCES on macOS and Linux

```sh
mkdir -p ~/.npm-global
npm config set prefix ~/.npm-global
echo 'export PATH="$HOME/.npm-global/bin:$PATH"' >> ~/.profile   # on macOS: ~/.zprofile
export PATH="$HOME/.npm-global/bin:$PATH"
npm install -g @vaultsemplice/cli
```

If you use nvm, skip this: nvm already has its own folder.

### After installing

| What happens | What to do |
|---|---|
| `vault: command not found`, `'vault' is not recognized` | Open a new terminal. If it still happens, run `npm prefix -g`: that folder on Windows, or its `bin` folder on macOS and Linux, must be in your `PATH` |
| `vault` starts another program | Use `vaultsemplice` instead of `vault` |
| `vault` disappeared after changing Node.js version with nvm | Each version has its own programs: run `npm install -g @vaultsemplice/cli` again |
| `vault --version` shows an old version | There may be two copies. `vault doctor` shows the path of the one running; `where.exe vault` (Windows) or `which -a vault` (macOS, Linux) lists them all |

### While using it

| Message | What to do |
|---|---|
| `Wrong password or corrupted file` | Check capitals, keyboard layout and spaces at the end. If the password is right, the file changed: use another copy |
| `Unsupported vault format` | The file was made by a newer version: `vault update` |
| `Invalid or unrecognized .vault file` | It is not a vault, or the download or copy was cut short |
| `The vault doesn't contain a valid v2 archive` | It holds a single file: use `vault open` instead of `list`, `extract` and the like |
| `This private key is not the one the vault was made for` | Use the `.vspriv` file created together with the public key used to encrypt |
| `This vault has expired`, `Maximum number of opens reached` | Whoever created the vault set that limit: ask them for a new one |
| `Password too short` | Every new password needs at least 10 characters. Old vaults with a shorter one still open |
| `Another command is updating the count of openings` | Wait for the other command. If none is running, delete the folder shown in the message |
| `Too much data for one archive` | Split the files into more archives |
| The browser does not open with `vault login` | Copy the address shown in the terminal. The browser must be on the same computer |

Still stuck? Write to info@vaultsemplice.com or open an [issue](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/issues) with the output of `vault doctor` and the error message. Remove your email address from the output, and never send passwords, private keys or recovery documents.

## Privacy

- Files, names and passwords stay on your computer. The program has no statistics or tracking.
- Without an account, it connects to the internet only when you run `vault update` on a copy installed with npm.
- If you connect an account, it sends the kind of action (created, opened, keys) and the kind of vault, never files, names or passwords. `VAULT_NO_ACTIVITY=1` turns this off.
- When you install with npm, your computer contacts the npm registry, which has its own [privacy policy](https://docs.npmjs.com/policies/privacy). We see only the total number of downloads.

Details, saved files and how to delete them: [PRIVACY.md](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/blob/main/cli/PRIVACY.md) · [privacy.vaultsemplice.com](https://privacy.vaultsemplice.com/apps)

## Use in scripts

Commands end with code `0` when they succeed and another number when they fail. `-p` passes the password without asking, but other programs on the computer can see it while the command runs.

| Variable | Effect |
|---|---|
| `VAULT_NO_ACTIVITY=1` | Sends no activity to the connected account |
| `VAULT_ALLOW_LEGACY_PASSWORD_FORMS=1` | Only to recover a private key or a recovery document whose right password is refused: also tries accents and a final Enter as older versions saved them. Then create a new one |
| `VAULT_NO_BROWSER=1` | Prints the sign-in address without opening the browser |
| `NO_COLOR=1` | No colours, and Vault QR codes are not drawn in the terminal |

To put the encryption inside your own program there are the packages of the [developer portal](https://vaultsemplice.com/developers); for a product or service that makes money you need a [commercial license](https://vaultsemplice.com/license).

## License

This official program is free for everyone, also for work. The code is public, under the [PolyForm Noncommercial License 1.0.0](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/blob/main/LICENSE) with [additional permissions](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/blob/main/PERMISSIONS.md): putting it into a product or service that makes money needs a [commercial license](https://vaultsemplice.com/license).

Vault Semplice is not related to HashiCorp Vault. Copyright 2026 Diego Lacarbonara.
