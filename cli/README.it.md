# Vault Semplice per il terminale

Cifra file e cartelle dal terminale. Crea gli stessi file `.vault` di [vaultsemplice.com](https://vaultsemplice.com) e delle app Vault Semplice per Windows, macOS, Linux e Android: un file cifrato qui si apre lì, e viceversa.

[English](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/blob/main/cli/README.md) · **Italiano** · [Pagina web](https://vaultsemplice.com/download/cli) · [Guide](https://documentation.vaultsemplice.com/?guide=cli) · [Privacy](#privacy) · [Se qualcosa non funziona](#se-qualcosa-non-funziona)

- I file vengono cifrati sul tuo computer: non si carica niente e non serve un account.
- Password: Argon2id (64 MiB) e AES-256-GCM. Chiavi post-quantum: ML-KEM-1024 + X25519.
- Funziona su Windows, macOS e Linux, in inglese e in italiano.

## Installazione

Serve [Node.js](https://nodejs.org) 22 o più recente. Controlla con `node --version`.

```sh
npm install -g @vaultsemplice/cli
vault lang it
vault
```

Il programma parte in inglese: `vault lang it` lo mette in italiano. `vault` senza altro apre un menu guidato. Se sul computer c'è già un altro programma chiamato `vault`, usa `vaultsemplice`: è lo stesso comando.

Per provarlo senza installarlo:

```sh
npx @vaultsemplice/cli
```

### Senza npm

Questi comandi scaricano anche Node.js se manca, e non chiedono i diritti di amministratore.

```powershell
# Windows (PowerShell)
Invoke-WebRequest -Uri https://vaultsemplice.com/download/install.ps1 -OutFile install.ps1
# leggi lo script prima di avviarlo
powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1
```

```sh
# macOS e Linux
curl --proto '=https' -fsSLo install.sh https://vaultsemplice.com/download/install.sh
# leggi lo script prima di avviarlo
bash install.sh
```

Puoi anche scaricare i file a mano. Contengono già tutto tranne Node.js: estrai l'archivio, poi fai doppio clic su `start.bat` su Windows oppure avvia `./start.sh` su macOS e Linux.

| File | Per | Impronta |
|---|---|---|
| [ZIP](https://vaultsemplice.com/download/vault-cli-aggiornato.zip) | Windows | [SHA-256](https://vaultsemplice.com/download/vault-cli-aggiornato.zip.sha256) |
| [tar.gz](https://vaultsemplice.com/download/vault-cli-aggiornato.tar.gz) | macOS e Linux | [SHA-256](https://vaultsemplice.com/download/vault-cli-aggiornato.tar.gz.sha256) |

### Aggiornare e togliere

```sh
vault update       # con npm; altrimenti ti dice come aggiornare
vault uninstall    # oppure: npm uninstall -g @vaultsemplice/cli
```

`vault uninstall` cancella anche le impostazioni e il collegamento all'account salvati su questo computer. I tuoi file `.vault` non vengono mai toccati.

## Primi passi

```sh
vault create relazione.pdf            # chiede una password, scrive relazione.pdf.vault
vault open relazione.pdf.vault        # chiede la password, ripristina relazione.pdf
vault folder Documenti -o documenti.vault
vault list documenti.vault
```

Una password persa non si recupera: nessuno, nemmeno noi, può aprire il file senza. Prima di cancellare un originale, apri una volta il vault e controlla che il file sia giusto.

## Tutti i comandi

`vault --help` elenca i comandi e `vault create --help` mostra le opzioni di un comando. I nomi con spazi vanno fra virgolette: `vault create "il mio file.pdf"`.

### Un file

| Comando | Cosa fa |
|---|---|
| `vault create <file>` | Cifra un file |
| `vault open <vault>` | Ripristina il file originale, qualunque sia il tipo di vault |
| `vault info <vault>` | Mostra il tipo di vault senza aprirlo. Nome, dimensione e date restano cifrati |
| `vault security-levels` | Elenca i livelli di protezione |

Opzioni di `vault create`:

| Opzione | Significato |
|---|---|
| `-o, --output <percorso>` | Nome del file `.vault` |
| `-p, --password <password>` | Password nel comando. Resta nella cronologia del terminale: meglio non metterla e scriverla quando viene chiesta |
| `--security <livello>` | `standard` (3 passaggi), `alta` (6) o `massima` (10) |
| `--expires <data>` | Scadenza, per esempio `2027-01-31T23:59:00Z` |
| `--max-opens <n>` | Numero massimo di aperture, contate su ogni computer. `0` vuol dire senza limite |
| `--public-key <file.vspub>` | Vault post-quantum per il proprietario di quella chiave |
| `--core-lock` | Core Lock: molti strati di cifratura e un documento di recupero |
| `--layers <n>` | Numero di strati del Core Lock, da 1 a 1000 |
| `--recap-password <password>` | Password del documento di recupero del Core Lock |
| `--recap-output <percorso>` | Dove salvare il documento di recupero |
| `--compat` | Formato vecchio, per app non aggiornate da tempo |
| `--pdf` | Scrive anche un PDF di riepilogo, senza la password ma con nome, percorso e dimensione del file leggibili |
| `--overwrite` | Sostituisce il file di destinazione se esiste già |

`--expires`, `--max-opens`, `--security`, `--compat` e `--pdf` valgono solo per i vault con password: con `--public-key` o `--core-lock` il comando si ferma invece di ignorarle.

Opzioni di `vault open`:

| Opzione | Significato |
|---|---|
| `-o, --output <percorso>` | Dove scrivere il file ripristinato |
| `-p, --password <password>` | Password del vault |
| `--private-key <file.vspriv>` | Chiave privata, per i vault post-quantum |
| `--key-password <password>` | Password della chiave privata |
| `--recap <file>` | Documento di recupero, per i vault Core Lock |
| `--recap-password <password>` | Password del documento di recupero |
| `--overwrite` | Sostituisce il file indicato con `-o` se esiste già |

### Cartelle e archivi

Questi comandi accettano `-p, --password` e `-k, --key-file <percorso>`. Un file chiave è un secondo file che serve insieme alla password: se lo perdi, l'archivio non si apre più.

| Comando | Cosa fa |
|---|---|
| `vault folder <cartella> -o <vault>` | Cifra un'intera cartella |
| `vault pack <file...> -o <vault>` | Mette più file in un solo vault |
| `vault list <vault>` | Elenca il contenuto |
| `vault tree <vault>` | Mostra l'albero delle cartelle |
| `vault search <vault> <testo>` | Cerca nei nomi dei file |
| `vault stats <vault>` | Numero e dimensione dei file |
| `vault extract <vault> -o <cartella>` | Estrae i file. `--filter <testo>` ne prende solo alcuni, `--overwrite` sostituisce i file già presenti |
| `vault add <vault> <file...>` | Aggiunge file |
| `vault remove <vault> <nome>` | Toglie un file dal vault |
| `vault rename <vault> <vecchio> <nuovo>` | Rinomina un file nel vault |
| `vault verify <vault>` | Controlla ogni file con il suo SHA-256 |
| `vault rekey <vault>` | Cambia la password. Anche `--new-password` e `--new-key-file` |

Un archivio contiene al massimo circa 380 MB.

### Chiavi post-quantum e Core Lock

```sh
vault keygen -o mia-chiave                              # mia-chiave.vspub da dare agli altri, mia-chiave.vspriv da tenere
vault create relazione.pdf --public-key mia-chiave.vspub
vault open relazione.pdf.vault --private-key mia-chiave.vspriv

vault create relazione.pdf --core-lock                  # scrive anche relazione.pdf-core-lock.vsrecap
vault open relazione.pdf.vault --recap relazione.pdf-core-lock.vsrecap
```

`vault keygen` accetta anche `-p, --password` (password della chiave privata, almeno 10 caratteri) e `--force` (sovrascrive chiavi già presenti).

### Vault QR

Un normale QR code il cui contenuto si apre solo con una password.

```sh
vault qr create                                                    # guidato
vault qr create --link "https://example.com/doc" --png codice.png --svg codice.svg
vault qr create --text "Il codice del cancello è 4815"
vault qr create --wifi "Casa" --wifi-password "password della rete" --security WPA --file casa.vaultqr
vault qr open casa.vaultqr
```

`vault qr create` accetta anche `-p, --password` e `--no-terminal` (non disegna il codice). `vault qr open` accetta un link, un codice o un file `.vaultqr`, più `-p, --password` e `--json`.

### Strumenti

| Comando | Cosa fa |
|---|---|
| `vault password --length 32` | Genera una password. `--check` ne misura una, chiedendola |
| `vault hash <file>` | SHA-256 e SHA-512 di un file |
| `vault vaults [cartella]` | Elenca i file `.vault` di una cartella |
| `vault benchmark` | Misura la velocità del computer |
| `vault secure-delete <file> --yes` | Sovrascrive ed elimina un file. Sugli SSD, e dove ci sono backup, possono restare copie |

### Programma e account

| Comando | Cosa fa |
|---|---|
| `vault` oppure `vault start` | Menu guidato |
| `vault lang en` / `vault lang it` | Lingua |
| `vault doctor` | Controlla l'installazione e mostra come è stata fatta |
| `vault status` · `vault config` | Versione, cartella e impostazioni |
| `vault update` · `vault uninstall` | Aggiorna o toglie il programma |
| `vault login` · `vault signup` | Collega un account Vault Semplice dal browser (facoltativo) |
| `vault account` | La tua attività. `--json` la scrive come dati |
| `vault whoami` · `vault logout` | Account collegato; scollega questo computer |
| `vault hints off` | Toglie il suggerimento di accedere. `on` lo rimette |

## Se qualcosa non funziona

Comincia da `vault doctor`: mostra la versione di Node.js e quale copia del programma sta girando.

### Durante l'installazione

| Messaggio | Cosa fare |
|---|---|
| `npm: command not found`, `'npm' is not recognized` | Manca Node.js. Installa la versione LTS da [nodejs.org](https://nodejs.org) e apri un nuovo terminale, oppure usa il comando [senza npm](#senza-npm) |
| `EACCES: permission denied` (macOS, Linux) | npm non può scrivere nella sua cartella. Non usare `sudo`: segui [questi passi](#eacces-su-macos-e-linux) |
| `npm.ps1 cannot be loaded because running scripts is disabled` («l'esecuzione di script è disabilitata», Windows) | PowerShell blocca gli script. Usa `npm.cmd install -g @vaultsemplice/cli`, poi avvia il programma con `vault.cmd`. Il Prompt dei comandi (`cmd`) non ha questo limite |
| `EEXIST: file already exists` | Il nome `vault` è già di un altro programma, spesso HashiCorp Vault. Non usare `--force`, che lo sostituirebbe. Usa `npx @vaultsemplice/cli` |
| `EBADENGINE`, `Node.js … rilevato: è richiesto Node.js 22 o superiore` | Aggiorna Node.js da [nodejs.org](https://nodejs.org) |
| `E404 Not Found` | Controlla il nome, `@vaultsemplice/cli`, e che `npm config get registry` risponda `https://registry.npmjs.org/` |
| `ENOTFOUND`, `ETIMEDOUT`, `ECONNRESET` | npm non raggiunge internet. Riprova; in una rete aziendale imposta il proxy con `npm config set https-proxy http://indirizzo:porta` |
| `SELF_SIGNED_CERT_IN_CHAIN`, `UNABLE_TO_VERIFY_LEAF_SIGNATURE` | Una rete aziendale o un antivirus controlla le connessioni. Chiedi il certificato e imposta `NODE_EXTRA_CA_CERTS=/percorso/certificato.pem`. Non spegnere `strict-ssl` |
| `EINTEGRITY` | Download rovinato. Lancia `npm cache clean --force` e installa di nuovo |
| `npm warn deprecated …` | È solo un avviso su due librerie usate per il PDF di riepilogo. L'installazione va bene |
| `EPERM`, `EBUSY` (Windows) | Un file è in uso. Chiudi gli altri terminali con `vault` aperto e riprova |

#### EACCES su macOS e Linux

```sh
mkdir -p ~/.npm-global
npm config set prefix ~/.npm-global
echo 'export PATH="$HOME/.npm-global/bin:$PATH"' >> ~/.profile   # su macOS: ~/.zprofile
export PATH="$HOME/.npm-global/bin:$PATH"
npm install -g @vaultsemplice/cli
```

Se usi nvm, salta questi passi: nvm ha già una cartella sua.

### Dopo l'installazione

| Cosa succede | Cosa fare |
|---|---|
| `vault: command not found`, `'vault' is not recognized` | Apri un nuovo terminale. Se succede ancora, lancia `npm prefix -g`: quella cartella su Windows, o la sua cartella `bin` su macOS e Linux, deve essere nel `PATH` |
| `vault` avvia un altro programma | Usa `vaultsemplice` al posto di `vault` |
| `vault` è sparito dopo aver cambiato versione di Node.js con nvm | Ogni versione ha i suoi programmi: rilancia `npm install -g @vaultsemplice/cli` |
| `vault --version` mostra una versione vecchia | Forse ci sono due copie. `vault doctor` mostra il percorso di quella che gira; `where.exe vault` (Windows) o `which -a vault` (macOS, Linux) le elenca tutte |

### Mentre lo usi

| Messaggio | Cosa fare |
|---|---|
| `Password errata o file corrotto` | Controlla maiuscole, lingua della tastiera e spazi in fondo. Se la password è giusta, il file è cambiato: usa un'altra copia |
| `Formato del vault non supportato` | Il file viene da una versione più nuova: `vault update` |
| `File .vault non valido o non riconosciuto` | Non è un vault, oppure il download o la copia si è interrotta |
| `Il vault non contiene un archivio v2 valido` | Contiene un solo file: usa `vault open` al posto di `list`, `extract` e simili |
| `Questa chiave privata non è quella` | Usa il file `.vspriv` creato insieme alla chiave pubblica con cui è stato cifrato |
| `Questo vault è scaduto`, `Numero massimo di aperture raggiunto` | Il limite l'ha messo chi ha creato il vault: chiedigliene uno nuovo |
| `Password troppo corta` | Ogni password nuova deve avere almeno 10 caratteri. I vault vecchi con una più corta si aprono ancora |
| `Un altro comando sta aggiornando il conteggio delle aperture` | Aspetta l'altro comando. Se non ce n'è nessuno, elimina la cartella indicata nel messaggio |
| `Troppi dati per un solo archivio` | Dividi i file in più archivi |
| Con `vault login` il browser non si apre | Copia l'indirizzo che vedi nel terminale. Il browser deve essere sullo stesso computer |

Non basta? Scrivi a info@vaultsemplice.com o apri una [segnalazione](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/issues) con quello che scrive `vault doctor` e il messaggio di errore. Togli il tuo indirizzo email dal testo e non mandare mai password, chiavi private o documenti di recupero.

## Privacy

- File, nomi e password restano sul tuo computer. Il programma non ha statistiche né tracciamento.
- Senza account si collega a internet solo quando lanci `vault update` su una copia installata con npm.
- Se colleghi un account, manda il tipo di azione (creato, aperto, chiavi) e il tipo di vault, mai file, nomi o password. `VAULT_NO_ACTIVITY=1` lo spegne.
- Quando installi con npm, il tuo computer contatta il registro di npm, che ha la sua [informativa](https://docs.npmjs.com/policies/privacy). Noi vediamo solo il numero totale di download.

Dettagli, file salvati e come cancellarli: [PRIVACY.md](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/blob/main/cli/PRIVACY.md#italiano) · [privacy.vaultsemplice.com](https://privacy.vaultsemplice.com/apps)

## Uso negli script

I comandi finiscono con codice `0` se riescono e con un altro numero se falliscono. `-p` passa la password senza chiederla, ma gli altri programmi del computer possono vederla mentre il comando gira.

| Variabile | Effetto |
|---|---|
| `VAULT_NO_ACTIVITY=1` | Non manda attività all'account collegato |
| `VAULT_ALLOW_LEGACY_PASSWORD_FORMS=1` | Solo per recuperare una chiave privata o un documento di recupero la cui password giusta viene rifiutata: prova anche accenti e invio finale come li salvavano le versioni vecchie. Poi creane uno nuovo |
| `VAULT_NO_BROWSER=1` | Scrive l'indirizzo di accesso senza aprire il browser |
| `NO_COLOR=1` | Niente colori, e i Vault QR non vengono disegnati nel terminale |

Per mettere la cifratura dentro un tuo programma ci sono i pacchetti del [portale sviluppatori](https://vaultsemplice.com/developers); per un prodotto o servizio che fa guadagnare serve una [licenza commerciale](https://vaultsemplice.com/license).

## Licenza

Questo programma ufficiale è gratis per tutti, anche per lavoro. Il codice è pubblico, con la [licenza PolyForm Noncommercial 1.0.0](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/blob/main/LICENSE) e [permessi aggiuntivi](https://github.com/diegobruvhrpiugvjrigjtibjte/vault-semplice/blob/main/PERMISSIONS.md): per metterlo in un prodotto o servizio che fa guadagnare serve una [licenza commerciale](https://vaultsemplice.com/license).

Vault Semplice non ha legami con HashiCorp Vault. Copyright 2026 Diego Lacarbonara.
