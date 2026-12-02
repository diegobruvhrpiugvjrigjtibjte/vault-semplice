<p align="center">
  <a href="https://vaultsemplice.com"><img src="assets/banner.svg" alt="Vault Semplice: cifra qualsiasi file, la chiave resta tua" width="100%"></a>
</p>

<p align="center">
  <a href="https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/actions/workflows/test.yml"><img src="https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/actions/workflows/test.yml/badge.svg" alt="Test"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/licenza-Apache--2.0-2563eb" alt="Licenza Apache 2.0"></a>
  <img src="https://img.shields.io/badge/node-20%2B-2563eb" alt="Node.js 20 o successivo">
  <a href="https://vaultsemplice.com"><img src="https://img.shields.io/badge/provalo-vaultsemplice.com-111827" alt="Provalo su vaultsemplice.com"></a>
</p>

<p align="center">
  <a href="README.md">English</a> · <b>Italiano</b>
</p>

Questo è il codice che crea e apre i file `.vault` in [Vault Semplice](https://vaultsemplice.com). Puoi leggerlo, eseguirlo, provarlo e usarlo nei tuoi programmi. La cifratura avviene sul tuo dispositivo e la password non viene mai inviata.

| Voglio… | Vai a |
|---|---|
| cifrare un file subito, senza installare niente | [vaultsemplice.com](https://vaultsemplice.com) |
| installare il programma sul telefono o sul computer | [Download](#download) |
| cifrare file e cartelle dal terminale | [Riga di comando](#riga-di-comando) |
| creare vault dal mio JavaScript | [Libreria](#libreria) |
| controllare come funziona | [Come nasce un vault](#come-nasce-un-vault) e [il formato del file](docs/FORMAT.md) |
| sapere cosa non protegge | [Limiti](#limiti) |

## Download

| Sistema | Scarica |
|---|---|
| Android | [APK 1.3.0](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-1.3.0-Android.apk) |
| Windows x64 | [setup .exe](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-0.1.0-Windows-x64-setup.exe) |
| Windows ARM64 | [setup .exe](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-0.1.0-Windows-ARM64-setup.exe) · [.msi](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-0.1.0-Windows-ARM64.msi) |
| macOS Apple silicon | [.dmg](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-0.1.0-macOS-AppleSilicon.dmg) |
| macOS Intel | [.dmg](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-0.1.0-macOS-Intel.dmg) |
| Linux x86-64 | [.AppImage](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-0.1.0-Linux-x86_64.AppImage) · [.deb](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-0.1.0-Linux-amd64.deb) · [.rpm](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-0.1.0-Linux-x86_64.rpm) |
| Riga di comando (Node.js 18+) | [CLI 2.1.0 .zip](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-CLI-2.1.0.zip) |
| Browser | [vaultsemplice.com](https://vaultsemplice.com) |

Sono gli stessi programmi della [pagina di download](https://vaultsemplice.com/download). Per controllare un file confronta il suo SHA-256 con [SHA256SUMS.txt](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/SHA256SUMS.txt). I programmi desktop sono alla versione 0.1.0 e gli installer Windows non sono firmati, quindi Windows può mostrare un avviso: lo spiega la [guida Windows](https://documentation.vaultsemplice.com/?guide=windows-security).

## Per iniziare

Servono [Git](https://git-scm.com) e [Node.js 20 o successivo](https://nodejs.org).

```bash
git clone https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice.git
cd vault-semplice
npm install
npm run example
```

L'esempio crea e riapre un vault con password e un vault post-quantistico:

```text
password vault     417 characters -> "Only for you."
post-quantum vault 1681 bytes -> "Only for you."
```

## Riga di comando

```bash
cd cli
npm install
npm link        # rende disponibile il comando "vault" ovunque
```

Senza `npm link` scrivi `node bin/vault.js` al posto di `vault`. Se vuoi solo il programma, gli installer sono nella [pagina di download](https://vaultsemplice.com/download).

```bash
vault create contratto.txt --security alta   # crea contratto.txt.vault
vault open contratto.txt.vault               # ripristina il file
vault folder documenti -o documenti.vault    # una cartella intera
vault verify documenti.vault                 # controlla ogni file
```

La password viene chiesta sullo schermo e resta nascosta. Con `vault` senza argomenti si apre il menu guidato, in italiano o in inglese (`vault lang it`, `vault lang en`).

<details>
<summary><b>I comandi principali</b></summary>

| Comando | Cosa fa |
|---|---|
| `vault create <file>` | cifra un file; opzioni `--security`, `--expires`, `--max-opens`, `--pdf` |
| `vault open <vault>` | decifra e ripristina il file |
| `vault info <vault>` | mostra i metadati senza password |
| `vault folder <cartella>` · `vault pack <file…>` | un solo vault compresso con più file |
| `vault list` · `tree` · `search` · `stats` | guarda dentro senza estrarre |
| `vault extract <vault>` | estrae i file e rifiuta i percorsi che escono dalla cartella scelta |
| `vault add` · `remove` · `rename` | modifica un archivio |
| `vault verify <vault>` | controlla lo SHA-256 di ogni file |
| `vault rekey <vault>` | cambia la password |
| `vault password -l 32` · `vault hash <file>` · `vault benchmark` | strumenti |
| `vault r2 …` | carica e scarica vault sul tuo bucket Cloudflare R2 |

La guida completa è in [cli/README.md](cli/README.md).

</details>

## Libreria

`core/vault.mjs` non ha dipendenze e funziona nei browser e in Node.js.

```js
import { encryptVault, decryptVault } from './core/vault.mjs';

const bytes = new TextEncoder().encode('Solo per te.');
const testoVault = await encryptVault(bytes, { name: 'nota.txt', type: 'text/plain' }, 'una password lunga');

const { bytes: chiaro, vault } = await decryptVault(testoVault, 'una password lunga');
console.log(vault.fileName, new TextDecoder().decode(chiaro)); // nota.txt Solo per te.
```

`core/post-quantum.mjs` cifra per una chiave pubblica. Chiunque abbia la chiave pubblica può creare il vault, solo la chiave privata lo apre.

```js
import { generateKeyPair, protectPrivateKey, unlockPrivateKey, encryptPostQuantum, decryptPostQuantum } from './core/post-quantum.mjs';

const { publicKey, secretKey, keyId } = await generateKeyPair();
const filePrivato = await protectPrivateKey(secretKey, publicKey, keyId, 'password della chiave'); // salva questo

const pqVault = await encryptPostQuantum(bytes, { fileName: 'nota.txt' }, publicKey, keyId);
const chiave = await unlockPrivateKey(filePrivato, 'password della chiave');
const { bytes: aperto } = await decryptPostQuantum(pqVault, chiave.secretKey, chiave.keyId);
```

`decryptPostQuantum` cancella dalla memoria i byte della chiave privata che riceve: richiama `unlockPrivateKey` prima di aprire un altro vault.

## Come nasce un vault

```mermaid
flowchart LR
  P[Password] --> K["PBKDF2-SHA-256<br>salt casuale da 16 byte"]
  K --> A["AES-256-GCM<br>IV casuale da 12 byte"]
  F[Il tuo file] --> A
  M["Nome, dimensione, scadenza,<br>limite di aperture"] -- autenticati --> A
  A --> V[("file .vault")]
```

Nome, scadenza e limite di aperture restano leggibili nel file, ma sono legati alla cifratura. Se qualcuno li modifica, il vault non si apre più.

Con un vault post-quantistico non c'è una password in comune:

```mermaid
flowchart LR
  PK[Chiave pubblica del destinatario] --> E[ML-KEM-768]
  E -- segreto condiviso --> H[HKDF-SHA-256]
  H --> W["AES-256-GCM<br>protegge la chiave del file"]
  R[Chiave del file casuale a 256 bit] --> W
  R --> C["AES-256-GCM<br>cifra il file"]
  F[Il tuo file] --> C
  W --> V[("file .vault")]
  C --> V
```

| | Vault con password | Vault post-quantistico |
|---|---|---|
| Contenuto | AES-GCM a 256 bit (anche 128 e 192) | AES-256-GCM |
| Chiave | PBKDF2-SHA-256, di base 250.000 iterazioni | ML-KEM-768 e HKDF-SHA-256 |
| Protezione della chiave privata | non serve | Argon2id (64 MiB, 3 passaggi) e AES-256-GCM |
| Metadati | autenticati dalla versione 2 | autenticati |

Ogni campo è descritto in [docs/FORMAT.md](docs/FORMAT.md) (in inglese).

## Compatibilità

Vault con password:

| Vault creato con | CLI e questa libreria | vaultsemplice.com |
|---|---|---|
| il sito | si apre | si apre |
| la CLI, livello `standard` (250.000 iterazioni) | si apre | si apre |
| la CLI, `alta` (600.000) o `massima` (1.200.000) | si apre | **non si apre ancora** |

I vault post-quantistici si aprono con il sito e con questa libreria, non con la CLI.

## Limiti

- **Una password dimenticata non si recupera.** Non ne esiste una copia.
- **Una password corta si può indovinare.** Chi ha il file può provare password senza essere collegato. Usane una lunga, e il livello `alta` per i file sensibili che apri con la CLI.
- **Scadenza e limite di aperture sono controlli fatti dal programma.** Sono protetti dalle modifiche, ma chi conosce la password può decifrare il file con altro codice. Il numero di aperture già usate non è autenticato.
- **Nome, tipo e dimensione del file si vedono** anche senza password o chiave privata. Se il nome dice troppo, rinomina prima il file.
- **I vault versione 1** non autenticano i metadati. Quelli nuovi sono versione 2.
- **`vault secure-delete`** sovrascrive il file, ma un SSD può conservarne copie vecchie.

## Test

```bash
npm install
npm install --prefix cli
npm test
```

36 test provano password sbagliate, byte cambiati, metadati modificati, file troncati, dimensioni assurde, formati vecchi, e vault creati dalla CLI e aperti dalla libreria e viceversa.

## Cosa c'è in questo repository

```text
core/vault.mjs            vault con password, il codice di generazione del sito
core/post-quantum.mjs     vault ML-KEM-768 e file di chiave, il motore post-quantistico del sito
cli/                      il comando "vault", versione 2.1
docs/FORMAT.md            il formato .vault, campo per campo
examples/                 un programma da cui partire
tests/                    test e vault di esempio
```

L'interfaccia del sito, gli account, i backup e la modalità Core Lock non fanno parte di questo repository.

## Schermate

| Sito | Desktop |
|---|---|
| <img src="assets/screenshot-web.png" alt="Creare o aprire un vault sul sito" width="420"> | <img src="assets/screenshot-desktop.png" alt="Il programma desktop" width="420"> |

## Sicurezza e contributi

Hai trovato un problema di sicurezza? Segui [SECURITY.md](SECURITY.md) e non aprire una issue pubblica. Per il resto apri una issue o una pull request: `npm test` deve passare e i vault esistenti devono continuare ad aprirsi.

Distribuito con [licenza Apache 2.0](LICENSE).
