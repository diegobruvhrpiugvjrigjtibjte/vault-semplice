# Vault CLI 4.1 — Explorer & Archive Edition

## Novità v4.1: Vault QR

- **`vault qr create`**: mette un link, un testo breve o una rete Wi-Fi dentro un
  normale QR code, cifrato con una password (Argon2id 64 MiB e AES-256-GCM, come i
  vault con password). Il QR code viene disegnato nel terminale e si può salvare
  come SVG, PNG o file `.vaultqr`.
- **`vault qr open`**: apre un Vault QR dal suo link, dal codice o da un file
  `.vaultqr`. Gli stessi codici si aprono nel sito, nelle app desktop e nell'app
  Android (che si apre da sola quando inquadri il QR code).
- Tolto il comando per caricare e scaricare file da un bucket cloud: non serviva e
  si portava dietro una dipendenza grande. Le credenziali salvate da versioni
  vecchie restano nel file di configurazione ma non vengono più usate né mostrate.
- L'estrazione degli archivi non segue più collegamenti simbolici o junction nella
  cartella di destinazione (correzione di sicurezza).

## Novità v4.0: formato 4, niente di leggibile nei file

- **Vault con password, formato 4 (VSVLT4PW)**: nome, tipo, dimensione, date di
  creazione e scadenza, aperture massime e livello sono **dentro la cifratura**.
  Chi ha solo il file vede il tipo di vault e il costo di Argon2id, nient'altro.
  Il contenuto è riempito fino alla misura Padmé (al massimo circa +12%), così
  nemmeno la dimensione esatta è leggibile.
- **Post-quantum formato 4 (VSVLT4PQ)**: anche il destinatario (l'impronta della
  chiave) è cifrato. Una chiave sbagliata viene riconosciuta quando la sua capsula
  non si apre.
- **Core Lock 3**: il contenitore mostra solo un identificativo casuale; il
  documento di recupero è un blocco cifrato senza nome del file, data o numero di
  strati leggibili.
- Il limite di aperture dei vault formato 4 si conta su questo computer
  (`~/.vault-semplice/open-counts.json`): il file non viene mai riscritto.
- `vault info` su un file formato 4 mostra il formato e "metadati cifrati".
- **Apre tutti i formati precedenti**: formato 3, 2 e 1, VSVLT2PQ/VSVLT3PQ,
  Core Lock 1 e 2. Le app uscite prima del formato 4 non aprono i file nuovi: vanno
  aggiornate, oppure si crea il vault con `--compat` (formato 2).

## Novità v3.0: formato 3, stesso motore del sito

La CLI usa ora lo stesso motore di cifratura del sito e delle app (`src/engine.cjs`,
generato da `src/engine/vault-engine.mjs` del sito con `npm run build:cli-engine`).

- **Vault con password, formato 3**: AES-256-GCM con chiave derivata da **Argon2id**
  (64 MiB di memoria, 3/6/10 passaggi per standard/alta/massima). Tutti i metadati
  (nome, scadenza, aperture massime, livello) sono autenticati: modificarne uno
  rende il file non apribile.
- **Apre tutti i formati**: formato 3, formato 2 e 1 di sito, CLI, app Windows,
  desktop e Android (rispettando le iterazioni PBKDF2 scritte nel file: prima i vault
  "alta" e "massima" della CLI 2.x non si aprivano sul sito), vecchi vault di testo,
  vault **post-quantum** VSVLT2PQ (ML-KEM-768) e VSVLT3PQ (ML-KEM-1024 + X25519),
  **Core Lock** 1 e 2.
- **Post-quantum ibrido**: `vault keygen` crea una coppia di chiavi ML-KEM-1024 +
  X25519; `vault create file --public-key chiave.vspub` cifra per quella chiave;
  la chiave privata `.vspriv` è protetta da password (Argon2id).
- **Core Lock 2**: `vault create file --core-lock` crea da 50 a 1000 strati scelti a
  caso; il documento di recupero `.vsrecap` è cifrato con una password, quindi non
  contiene più chiavi leggibili.
- `--compat` crea un vault di formato 2 (PBKDF2 250.000 iterazioni), apribile anche
  con le app installate prima del formato 3.
- `vault open` non scrive più fuori dalla cartella corrente se il nome di file
  dentro un vault ricevuto contiene percorsi (`../`).
- Le app precedenti al formato 3 rispondono "file non riconosciuto" ai vault nuovi:
  vanno aggiornate, oppure si crea il vault con `--compat`.

## Novità v2.1

- **Bilingue (English/Italiano)**: `vault lang en` / `vault lang it` cambia la lingua di
  ogni comando, messaggio di errore e del PDF di riepilogo (prima solo una parte dei
  comandi la rispettava). `--security` accetta anche gli alias inglesi (`high`,
  `maximum`/`max`) oltre a `alta`/`massima`.
- **Dashboard interattiva completa** (`vault` senza argomenti): "Vault Explorer" e
  "Sicurezza e strumenti" non si limitano più a stampare un suggerimento — apri un
  vault una sola volta (una password) e poi naviga, cerca, estrai, aggiungi/rinomina/
  elimina file e verifichi l'integrità dal menu, con conferma prima di salvare le
  modifiche; "Sicurezza e strumenti" genera password, calcola hash, lancia il
  benchmark e cambia password a un vault direttamente dal menu.
- `vault --version` ora legge sempre `package.json`: prima poteva mostrare un numero
  diverso da quello reale del pacchetto installato.
- Comandi come `vault hash`/`vault vaults` su un percorso inesistente ora mostrano un
  errore chiaro invece di un errore tecnico di Node.

## Nuovi comandi v2

Tutti i comandi mantengono AES-256-GCM e aggiungono archivi compressi multi-file:

```bash
vault folder Documenti -o documenti.vault       # cifra una cartella intera
vault pack foto.jpg contratto.pdf -o dati.vault # più file nello stesso vault
vault list dati.vault                            # lista senza estrarre
vault tree dati.vault                            # albero cartelle
vault search dati.vault fattura                  # ricerca istantanea
vault extract dati.vault -o ./ripristinati       # estrazione sicura
vault add dati.vault altro.pdf                    # aggiunge file
vault remove dati.vault Documenti/vecchio.txt    # elimina dal vault
vault rename dati.vault vecchio.txt nuovo.txt    # rinomina nel vault
vault verify dati.vault                           # verifica SHA-256 interna
vault stats dati.vault                            # statistiche
vault rekey dati.vault                            # cambia password
vault folder Documenti -k chiave.key              # password + key file
vault password -l 32                              # password avanzata
vault hash documento.pdf                          # SHA-256 e SHA-512
vault benchmark                                   # velocità AES/GZIP
vault vaults .                                    # trova i vault
vault secure-delete originale.pdf --yes           # cancellazione sicura
```

I vault singolo-file v1 restano apribili con `vault open`. I nuovi archivi v2
usano compressione GZIP prima della cifratura, salvano hash individuali e
bloccano percorsi di estrazione non sicuri.

CLI da terminale per Vault Semplice, compatibile con i file `.vault` creati dal
sito e dalle app (stesso motore, stesso formato). Un file creato sul sito si apre
da terminale e viceversa.

## Novità di questa versione

- **Interfaccia interattiva** all'avvio (`vault` senza argomenti, o `vault start`):
  banner grande "Vault Semplice" + menu a scelta numerica.
- **Installazione senza requisiti** (4.2.2): il pacchetto contiene già le dipendenze e lo script di installazione scarica Node.js da solo se manca; aggiornando, l'accesso all'account resta.
- **Account facoltativo** (4.2.0): la CLI funziona senza account. Con `vault login`
  colleghi il tuo account Vault Semplice dal browser e `vault account` mostra la tua
  attività come la dashboard del sito.
- **Aperture massime configurabili**: illimitate, 1, 2, 3, 4 o un numero
  personalizzato.
- **Scadenza** del vault (nessuna, 1/7/30 giorni o data personalizzata).
- **Livelli di sicurezza** selezionabili: Standard, Alta, Massima (cambia i
  passaggi di Argon2id). Ogni vault salva il proprio livello, quindi resta
  apribile anche se in futuro i default cambiano.
- **PDF di riepilogo** generabile alla fine della creazione di un vault (mai
  con la password dentro, per sicurezza).
- **Controllo automatico di Node.js**: gli script `start.sh` / `start.bat`
  verificano che Node.js sia installato prima di avviare il programma; se
  manca, aprono automaticamente la pagina di download.

## Installazione

Con un comando, senza installare altro prima:

```bash
# macOS e Linux (servono solo curl e tar, già presenti)
curl -fsSL https://vaultsemplice.com/download/install.sh | bash
```

```powershell
# Windows (PowerShell)
irm https://vaultsemplice.com/download/install.ps1 | iex
```

Lo script:

- scarica il pacchetto con le dipendenze già dentro (niente `npm install`, niente download da npm) e ne controlla lo SHA-256;
- se Node.js 18 o più recente non c'è, scarica la versione LTS ufficiale da nodejs.org, ne controlla lo SHA-256 e la tiene in `~/.vault-cli/runtime`, solo per Vault CLI;
- crea il comando `vault` senza sudo né diritti di amministratore (`~/.local/bin/vault` su macOS e Linux, `%USERPROFILE%\.vault-cli\vault.cmd` su Windows) e lo aggiunge al PATH;
- quando aggiorni (`vault update`) sostituisce solo i file del programma: l'accesso all'account e le impostazioni restano.

### Dal codice sorgente

```bash
cd vault-cli
npm install
npm link        # rende disponibile il comando "vault" ovunque nel terminale
```

Senza `npm link` puoi comunque usarlo con `node bin/vault.js ...`.

### Avvio "doppio-click"

Dallo ZIP estratto (che contiene già le dipendenze):

- **macOS/Linux**: `./start.sh`
- **Windows**: doppio-click su `start.bat`

Questi script controllano se Node.js è presente (e se la versione è >= 18):
se manca, aprono il browser sulla pagina di download ufficiale
(`https://nodejs.org`) e si fermano, invece di andare in errore.

## Interfaccia interattiva

Lanciando `vault` senza argomenti (o `vault start`) parte il menu principale
con un banner grande e un menu a scelta numerica: Crea un nuovo vault, Apri
un vault, Info su un vault, Vault Explorer, Sicurezza e strumenti, Vault QR,
Diagnostica sistema, Lingua, Esci.

La creazione guidata (opzione 1) chiede in sequenza: file da cifrare,
password, numero massimo di a## Account (facoltativo)

La CLI funziona senza account: cifrare e aprire file non richiede nessun accesso.
Se vuoi, puoi collegare il tuo account Vault Semplice:

```bash
vault login       # apre vaultsemplice.com nel browser: accedi e premi "Collega"
vault signup      # come sopra, partendo da "Crea un account"
vault account     # attività di oggi, 7 e 30 giorni, serie, calendario, livello, app collegate
vault account --json
vault whoami      # con che account è collegata la CLI
vault logout      # scollega questo computer (il token viene revocato)
vault hints off   # non suggerire più di accedere
```

Come funziona: la CLI apre un piccolo server su 127.0.0.1 per una sola richiesta e
il browser su `vaultsemplice.com/connect` con l'impronta di un segreto (PKCE). Dopo
"Collega" il sito rimanda a quel server un codice usa e getta, che la CLI scambia con
un token salvato in `~/.vault-cli/account.json` (leggibile solo dal tuo utente).
All'account arrivano solo il tipo di azione (vault creato, aperto, chiavi) e il tipo
di vault: mai file, nomi o password. Le app collegate si vedono e si scollegano anche
dal sito, in Impostazioni > Account > Accesso e sicurezza.

Variabili utili: `VAULT_NO_ACTIVITY=1` non manda l'attività; `VAULT_NO_BROWSER=1`
stampa solo l'indirizzo da aprire (per i computer senza browser).

ito di login o callback: la CLI lavora
semplicemente in modalità gratuita.

## Livelli di sicurezza

```bash
vault security-levels
```

| Livello  | Argon2id                  | Note                                         |
|----------|---------------------------|----------------------------------------------|
| standard | 64 MiB, 3 passaggi        | Uso quotidiano                               |
| alta     | 64 MiB, 6 passaggi        | Doppio lavoro per ogni tentativo             |
| massima  | 64 MiB, 10 passaggi       | Il più lento da aprire, massima resistenza   |

La memoria resta a 64 MiB in tutti i livelli, così anche un telefono apre i vault
di qualsiasi livello.

```bash
vault create documento.pdf --security alta
```

## Comandi vault (locali)

```bash
# Crea un .vault cifrato da un file qualsiasi
vault create documento.pdf
# -> chiede la password, produce documento.pdf.vault

vault create documento.pdf -o segreto.vault -p "MiaPassword123!"
vault create documento.pdf --expires 2026-12-31T23:59:00Z --max-opens 3
vault create documento.pdf --security massima --pdf   # + PDF di riepilogo

# Vedi i metadati di un .vault senza decifrarlo
vault info segreto.vault

# Decifra e ripristina il file originale (riconosce da solo il tipo di vault)
vault open segreto.vault
vault open segreto.vault -o /percorso/output.pdf -p "MiaPassword123!"

# Vault compatibile con le app precedenti al formato 3
vault create documento.pdf --compat

# Post-quantum (ML-KEM-1024 + X25519)
vault keygen -o mia-chiave                    # mia-chiave.vspub + mia-chiave.vspriv
vault create documento.pdf --public-key mia-chiave.vspub
vault open documento.pdf.vault --private-key mia-chiave.vspriv

# Core Lock 2 (documento di recupero protetto da password)
vault create documento.pdf --core-lock         # + documento.pdf-core-lock.vsrecap
vault open documento.pdf.vault --recap documento.pdf-core-lock.vsrecap
```

Se non passi `-p`, la password viene chiesta a terminale in modo nascosto
(mascherata con `*`), non finisce mai negli history/log della shell.

## Vault QR

Un Vault QR è un normale QR code con dentro un link, un testo breve o una rete
Wi-Fi cifrati con una password. Chiunque può inquadrarlo; solo chi conosce la
password vede cosa contiene. Formato: `VAULT-QR.md` nel motore di Vault Semplice.

```bash
# Crea (chiede cosa proteggere e la password, senza mostrarla)
vault qr create

# Oppure tutto da riga di comando
vault qr create --link "https://esempio.it/documento" --png qr.png --svg qr.svg
vault qr create --text "Il codice del cancello è 4815"
vault qr create --wifi "Casa Rossi" --wifi-password "password-della-rete" --file casa.vaultqr

# Apri: link, codice VQR1... o file .vaultqr
vault qr open casa.vaultqr
vault qr open "https://vaultsemplice.com/qr#VQR1...."
vault qr open casa.vaultqr --json
```

- Il QR code contiene `https://vaultsemplice.com/qr#VQR1.<dati>`: la parte dopo
  `#` non viene mai mandata a nessun server. Su Android con Vault Semplice installata
  la fotocamera apre direttamente l'app.
- Contenuto fino a 500 byte; password di almeno 10 caratteri. Chi fotografa il QR
  code può provare password per tutto il tempo che vuole: usa una frase lunga e
  dalla a parte, non insieme al QR code.
- Un link viene mostrato con il nome del sito e l'indirizzo completo, senza
  aprirlo: la password dice chi può leggerlo, non se il sito è sicuro.
