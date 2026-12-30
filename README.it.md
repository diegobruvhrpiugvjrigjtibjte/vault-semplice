<p align="center">
  <a href="https://vaultsemplice.com"><img src="assets/banner.it.svg" alt="Vault Semplice" width="100%"></a>
</p>

<p align="center">
  <a href="https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/actions/workflows/test.yml"><img src="https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/actions/workflows/test.yml/badge.svg" alt="Test"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/licenza-PolyForm%20Noncommercial-2563eb" alt="PolyForm Noncommercial 1.0.0"></a>
  <a href="https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest"><img src="https://img.shields.io/github/v/release/diegobruvhrpiugvjrigjtibjte/vault-semplice?color=2563eb&label=versione" alt="Ultima versione"></a>
  <img src="https://img.shields.io/badge/node-20.19%2B-2563eb" alt="Node.js 20.19+">
</p>

<p align="center">
  <a href="README.md">English</a> · <b>Italiano</b> &nbsp;|&nbsp; <a href="https://vaultsemplice.com">Provalo nel browser</a> · <a href="docs/FORMAT.md">Formato del file</a> · <a href="SECURITY.md">Sicurezza</a>
</p>

**Vault Semplice** trasforma qualsiasi file in un `.vault` che si apre solo con la tua password o la tua chiave privata. In questo repository c’è il codice che crea e apre quei file: leggilo, eseguilo, provalo, usalo.

<p align="center">
  <a href="https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-1.8.4-Android.apk"><img src="https://img.shields.io/badge/Android-APK%201.8.4-3ddc84?style=for-the-badge&logo=android&logoColor=white" alt="Android APK 1.8.4"></a>
  <a href="https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-4.4.0-Windows-x64-setup.exe"><img src="https://img.shields.io/badge/Windows-x64-0078d4?style=for-the-badge" alt="Windows x64"></a>
  <a href="https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-4.4.0-macos-apple-silicon.tar.gz"><img src="https://img.shields.io/badge/macOS-Apple%20silicon-111827?style=for-the-badge&logo=apple&logoColor=white" alt="macOS Apple silicon"></a>
  <a href="https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-4.4.0-linux-x64.tar.gz"><img src="https://img.shields.io/badge/Linux-x64-fcc624?style=for-the-badge&logo=linux&logoColor=white" alt="Linux x64"></a>
  <a href="https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-CLI-4.3.0.zip"><img src="https://img.shields.io/badge/CLI-4.3.0-5b21b6?style=for-the-badge&logo=gnubash&logoColor=white" alt="CLI 4.3.0"></a>
</p>

<p align="center"><img src="assets/terminal.svg" alt="Creare e aprire un vault dal terminale" width="100%"></p>

<table>
<tr>
<td align="center" width="33%"><img src="assets/icons/trial.svg" width="56" alt=""><br><b>Qualsiasi file</b><br><sub>Documenti, foto, archivi, cartelle intere.</sub></td>
<td align="center" width="33%"><img src="assets/icons/privacy.svg" width="56" alt=""><br><b>Sul tuo dispositivo</b><br><sub>La cifratura è locale. La password non viene mai inviata.</sub></td>
<td align="center" width="33%"><img src="assets/icons/security.svg" width="56" alt=""><br><b>Si vede se è stato toccato</b><br><sub>Cambia il nome, la scadenza o un byte: non si apre più.</sub></td>
</tr>
<tr>
<td align="center" width="33%"><img src="assets/icons/pq.svg" width="56" alt=""><br><b>Post-quantistico</b><br><sub>Vault ML-KEM-1024 + X25519 per una chiave pubblica.</sub></td>
<td align="center" width="33%"><img src="assets/icons/cli.svg" width="56" alt=""><br><b>Dal terminale</b><br><sub>Archivi, ricerca, controlli di integrità, IT e EN.</sub></td>
<td align="center" width="33%"><img src="assets/icons/docs.svg" width="56" alt=""><br><b>Formato documentato</b><br><sub>Formato documentato e test automatici.</sub></td>
</tr>
</table>

## Per iniziare

Servono [Git](https://git-scm.com) e [Node.js 20.19 o successivo](https://nodejs.org).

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

## Guardalo rifiutare un file contraffatto

Qualcuno prende il tuo vault e toglie il limite di una sola apertura, senza conoscere la password:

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

## Download

| Sistema | Scarica |
|---|---|
| Android | [APK 1.8.4](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-1.8.4-Android.apk) |
| Windows x64 | [setup .exe](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-4.4.0-Windows-x64-setup.exe) |
| Windows ARM64 | [setup .exe](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-4.4.0-Windows-ARM64-setup.exe) |
| macOS Apple silicon | [.tar.gz](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-4.4.0-macos-apple-silicon.tar.gz) |
| macOS Intel | [.tar.gz](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-4.4.0-macos-intel.tar.gz) |
| Linux | [x64 .tar.gz](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-4.4.0-linux-x64.tar.gz) · [ARM64 .tar.gz](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-4.4.0-linux-arm64.tar.gz) |
| Riga di comando (Node.js 22+) | [CLI 4.3.0 .zip](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/VaultSemplice-CLI-4.3.0.zip) |
| Browser | [vaultsemplice.com](https://vaultsemplice.com) |

Sono gli stessi programmi della [pagina di download](https://vaultsemplice.com/download). Per controllare un file confronta il suo SHA-256 con [SHA256SUMS.txt](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/releases/latest/download/SHA256SUMS.txt). Uno SHA-256 pubblicato accanto al file mostra se il download è rovinato; non dimostra chi lo ha pubblicato. Le app desktop sono alla versione 4.4.0, in inglese e italiano, e funzionano offline senza account. Dalla 4.3.0 le app e la CLI possono, se vuoi, collegare il tuo account Vault Semplice dal browser, per vedere la tua attività come nella dashboard del sito; arriva solo il tipo di azione e di vault, mai file, nomi o password. Su Windows l'installatore impiega pochi secondi, non chiede permessi di amministratore e si rimuove da Impostazioni > App. Su macOS estrai l'archivio e fai doppio clic su `INSTALLA-macOS.command`; su Linux estrailo e avvia `./install.sh`. Gli installatori non sono ancora firmati, quindi Windows e macOS possono mostrare un avviso: lo spiegano la [guida alle app](https://documentation.vaultsemplice.com/?guide=apps) e la [guida Windows](https://documentation.vaultsemplice.com/?guide=windows-security).

Dal 1º dicembre all’8 gennaio la dashboard del sito e le app mostrano la neve che si posa sui tasti; poi si spegne da sola, e dalle Impostazioni si accende e si spegne quando vuoi. Per una cassaforte che tiene foto, video e note nel computer o nel telefono c'è un'app separata, [Vault Safe](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-safe).

## Riga di comando

Per installare il programma con un comando (scarica il pacchetto con le dipendenze già dentro, e anche Node.js se manca, controllando ogni SHA-256; senza sudo né diritti di amministratore):

```bash
curl --proto '=https' -fsSLo install.sh https://vaultsemplice.com/download/install.sh
# leggi lo script prima di avviarlo
bash install.sh      # macOS e Linux
```

```powershell
Invoke-WebRequest -Uri https://vaultsemplice.com/download/install.ps1 -OutFile install.ps1
# leggi lo script prima di avviarlo
powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1   # Windows
```

Con Node.js 22 o più recente si installa anche da npm, come [`@vaultsemplice/cli`](https://www.npmjs.com/package/@vaultsemplice/cli):

```bash
npm install -g @vaultsemplice/cli
```

I due script sono in [cli/install](cli/install). Dal codice sorgente:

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

La password viene chiesta sullo schermo e resta nascosta. Le password nuove devono avere almeno 10 caratteri; meglio una frase lunga che non usi altrove. Non scriverle nel comando: restano nella cronologia del terminale e altri programmi possono vederle. I file già presenti non vengono sostituiti: per farlo serve `--overwrite`. Core Lock scrive sempre due file nuovi, il vault e il suo documento di recupero, che vanno tenuti entrambi. Con `vault` senza argomenti si apre il menu guidato, in italiano o in inglese (`vault lang it`, `vault lang en`).

<details>
<summary><b>I comandi principali</b></summary>

| Comando | Cosa fa |
|---|---|
| `vault create <file>` | cifra un file; opzioni `--security`, `--expires`, `--max-opens`, `--pdf` |
| `vault open <vault>` | decifra e ripristina il file |
| `vault info <vault>` | mostra il formato; nome e altri dati di un vault del formato 4 si vedono solo aprendolo |
| `vault folder <cartella>` · `vault pack <file…>` | un solo vault compresso con più file |
| `vault list` · `tree` · `search` · `stats` | guarda dentro senza estrarre |
| `vault extract <vault>` | estrae i file e rifiuta i percorsi che escono dalla cartella scelta |
| `vault add` · `remove` · `rename` | modifica un archivio |
| `vault verify <vault>` | controlla lo SHA-256 di ogni file |
| `vault rekey <vault>` | cambia la password |
| `vault password -l 32` · `vault hash <file>` · `vault benchmark` | strumenti |
| `vault qr create` · `vault qr open` | Vault QR: un link, una nota o una rete Wi-Fi dentro un QR code cifrato con una password ([formato](docs/VAULT-QR.md)) |

La guida completa, con tutte le opzioni, gli errori più comuni e le note sulla privacy, è in [cli/README.it.md](cli/README.it.md).

</details>

## Libreria

`core/vault-engine.mjs` è il motore del formato 4: lo stesso file gira su vaultsemplice.com, nella CLI e nell'app macOS/Linux, e le app Windows e Android ne sono la traduzione. Funziona nei browser e in Node.js 20.19+.

```js
import { encryptPasswordVault, decryptPasswordVault } from './core/vault-engine.mjs';

const bytes = new TextEncoder().encode('Solo per te.');
const vault = await encryptPasswordVault(bytes, { name: 'nota.txt', type: 'text/plain' }, 'una password lunga', { securityLevel: 'alta' });

const { bytes: plain, meta } = await decryptPasswordVault(vault, 'una password lunga');
console.log(meta.fileName, new TextDecoder().decode(plain)); // nota.txt Solo per te.
```

I vault post-quantistici si creano per una chiave pubblica. Chiunque abbia la chiave pubblica può creare il vault; solo il file della chiave privata con la sua password lo apre. La chiave privata non esce mai dal motore senza protezione.

```js
import { createKeyFiles, encryptForPublicKey, openPostQuantum } from './core/vault-engine.mjs';

const keys = await createKeyFiles('password della chiave');   // keys.publicKeyText (.vspub), keys.privateKeyText (.vspriv)
const pqVault = await encryptForPublicKey(bytes, { fileName: 'nota.txt' }, keys.publicKeyText);
const { bytes: aperto } = await openPostQuantum(pqVault, keys.privateKeyText, 'password della chiave');
```

`openAny(bytes, { password, privateKeyText, recapText, recapPassword })` apre qualsiasi vault, compresi i formati vecchi. `core/vault.mjs` e `core/post-quantum.mjs` sono il codice della versione 2, tenuto come riferimento.

## Come nasce un vault

<p align="center"><img src="assets/diagram-password.it.svg" alt="Password e salt casuale passano da Argon2id; la chiave cifra il file, il suo nome e gli altri dati con AES-256-GCM" width="100%"></p>

Dal formato 4 nome, tipo, dimensione, date e limite di aperture sono cifrati insieme al file: senza la password il file mostra solo le impostazioni di Argon2id. Il contenuto viene allungato, così dalla dimensione del file si capisce solo quella approssimativa dell'originale. Se cambia anche un solo byte, il vault non si apre.

Con un vault post-quantistico non c'è una password in comune:

<p align="center"><img src="assets/diagram-post-quantum.it.svg" alt="ML-KEM-1024 e X25519 con HKDF-SHA-512 proteggono una chiave casuale, che cifra il file con AES-256-GCM" width="100%"></p>

| | Vault con password | Vault post-quantistico |
|---|---|---|
| Contenuto | AES-256-GCM | AES-256-GCM |
| Chiave | Argon2id, 64 MiB, 3, 6 o 10 passaggi (standard, alta, massima) | ML-KEM-1024 + X25519 e HKDF-SHA-512 |
| Protezione della chiave privata | non serve | Argon2id (64 MiB, 3 passaggi) e AES-256-GCM |
| Metadati | cifrati insieme al file | cifrati insieme al file |

Ogni byte è descritto in [docs/FORMAT-4.md](docs/FORMAT-4.md) (in inglese); il formato 3 è in [docs/FORMAT-3.md](docs/FORMAT-3.md) e la versione 2 in [docs/FORMAT.md](docs/FORMAT.md).

## Compatibilità

Dalla 4.0 tutte le app scrivono il formato 4 e leggono tutti i formati precedenti:

| Vault creato con | Sito | CLI 4.x | Windows / macOS / Linux 4.x | Android 1.5+ |
|---|---|---|---|---|
| qualsiasi app, formato 4 (niente di leggibile, Core Lock 3) | si apre | si apre | si apre | si apre |
| formato 3 (Argon2id, ML-KEM-1024 + X25519, Core Lock 2) | si apre | si apre | si apre | si apre |
| versioni precedenti (PBKDF2, ML-KEM-768, Core Lock 1) | si apre | si apre | si apre | si apre |

Le app precedenti alla 4.0 (Android 1.5) non aprono i file del formato 4. Per chi usa ancora un'app vecchia scegli "Compatibile con le app precedenti" (`--compat` nella CLI): scrive un vault di versione 2. I file campione in `tests/vectors` vengono aperti da tutte le app.

## Limiti

- **Una password dimenticata non si recupera.** Non ne esiste una copia.
- **Una password corta si può indovinare.** Chi ha il file può provare password senza essere collegato. Usane una lunga, e il livello `massima` per i file sensibili.
- **Scadenza e limite di aperture sono controlli fatti dal programma, e ci sono solo nei vault con password.** Sono protetti dalle modifiche, ma chi conosce la password può decifrare il file con altro codice. Le aperture di un vault del formato 4 le conta ogni app sul proprio dispositivo: chi controlla quel dispositivo può azzerare il conteggio.
- **Il nome del file .vault lo scegli tu.** Il formato 4 nasconde il nome originale dentro il file, ma l'app propone il nome originale anche per il file .vault: cambialo se dice troppo. I file del formato 3 o precedenti mostrano ancora nome, tipo e dimensione.
- **I vault versione 1** non autenticano i metadati. I vault nuovi con password usano il formato 4; la modalità compatibile esplicita scrive il formato 2.
- **`vault secure-delete`** sovrascrive il file, ma un SSD può conservarne copie vecchie.

## Test

```bash
npm install
npm install --prefix cli
npm test
```

I test automatici provano password sbagliate, byte cambiati, metadati modificati, file troncati, dimensioni assurde, formati vecchi, e vault creati dalla CLI e aperti dalla libreria e viceversa.

## Cosa c'è in questo repository

```text
core/vault-engine.mjs     il motore del formato 4 comune a tutte le app (password, post-quantum, Core Lock)
core/vault.mjs            vault con password della versione 2 (riferimento)
core/post-quantum.mjs     vault ML-KEM-768 della versione 2 (riferimento)
cli/                      il comando "vault"
docs/FORMAT-4.md          la specifica del formato 4, byte per byte
docs/FORMAT-3.md          la specifica del formato 3
docs/FORMAT.md            il formato della versione 2
examples/                 un programma da cui partire
tests/                    test, vault di esempio e i campioni comuni a tutte le app in tests/vectors
```

L'interfaccia del sito, gli account e i backup non fanno parte di questo repository.

## Schermate

Le immagini del programma desktop e dell'installatore sono della versione 2.2. La versione attuale usa ML-KEM-1024 + X25519, può collegare un account (facoltativo) e ha la licenza descritta [sotto](#licenza).

| Sito | Desktop |
|---|---|
| <img src="assets/screenshot-web.png" alt="Creare o aprire un vault sul sito" width="420"> | <img src="assets/screenshot-desktop-it.png" alt="Vault Semplice 2.2 per Windows: home" width="420"> |

| Desktop: crea un vault | Desktop: tema scuro | Installatore Windows |
|---|---|---|
| <img src="assets/screenshot-desktop-create-it.png" alt="Creare un vault in tre passi" width="280"> | <img src="assets/screenshot-desktop-dark.png" alt="Aprire un vault con il tema scuro" width="280"> | <img src="assets/screenshot-installer-it.png" alt="L'installatore Windows, in inglese o italiano" width="280"> |

## Contribuire

Hai trovato un problema di sicurezza? Segui [SECURITY.md](SECURITY.md) e non aprire una issue pubblica. Per il resto apri una issue o una pull request: `npm test` deve passare e i vault esistenti devono continuare ad aprirsi. Inviando un contributo accetti che Diego Lacarbonara possa distribuirlo con la licenza di questo repository e con licenze commerciali.

## Licenza

Copyright 2026 Diego Lacarbonara. Il codice è pubblico perché chiunque possa controllare cosa fa Vault Semplice, ma non è open source: è distribuito con la [licenza PolyForm Noncommercial 1.0.0](LICENSE), con i [permessi aggiuntivi](PERMISSIONS.md) riassunti qui sotto.

| Gratis, per tutti | Gratis, per uso non commerciale | Serve una [licenza commerciale](COMMERCIAL.md) |
|---|---|---|
| usare app, sito, CLI ed estensione ufficiali, anche per lavoro | studiare, modificare e condividere il codice per uso personale, hobby, ricerca o didattica | mettere il codice, o codice basato su di esso, in un programma, sito, app o servizio che si vende, fa guadagnare o si usa in un'attività economica |
| leggere, compilare e provare il codice per controllarne la sicurezza | usarlo in enti benefici, scuole, ricerca pubblica e istituzioni pubbliche | usarne versioni modificate dentro il software di un'azienda |
| scrivere un proprio programma per il formato dei file (specifiche e file campione anche con CC BY 4.0) | | |

Vault Semplice 4.3.0, la CLI 4.2.1 e le loro versioni precedenti sono state rilasciate con la GNU AGPL v3 e la mantengono. Le versioni rilasciate con la AGPL o la MIT non hanno assistenza: aiuto, correzioni e aggiornamenti di sicurezza riguardano solo la versione attuale. Prezzi indicativi della licenza commerciale: [vaultsemplice.com/license](https://vaultsemplice.com/license#prices). Per una licenza commerciale apri un profilo professionale sul [portale sviluppatori](https://vaultsemplice.com/developers), dove ci sono anche i pacchetti per JavaScript, .NET e Java, oppure scrivi a info@vaultsemplice.com. Nome e logo Vault Semplice non sono coperti dalla licenza.
