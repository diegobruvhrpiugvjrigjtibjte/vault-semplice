# Vault CLI 4.0 — Explorer & Archive Edition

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
- **Nessun login obbligatorio**: la CLI parte in modalità gratuita e non richiede
  autorizzazione tramite sito o browser nascosto.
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

```bash
cd vault-cli
npm install
npm link        # rende disponibile il comando "vault" ovunque nel terminale
```

Senza `npm link` puoi comunque usarlo con `node bin/vault.js ...`.

### Avvio "doppio-click" (con controllo Node.js incluso)

Per distribuire il programma a utenti che potrebbero non avere Node.js
installato, usa gli script di avvio inclusi invece del comando `vault`
diretto:

- **macOS/Linux**: `./start.sh`
- **Windows**: doppio-click su `start.bat`

Questi script controllano se Node.js è presente (e se la versione è >= 18):
se manca, aprono automaticamente il browser sulla pagina di download
ufficiale (`https://nodejs.org`) e si fermano, invece di andare in errore.

## Interfaccia interattiva

Lanciando `vault` senza argomenti (o `vault start`) parte il menu principale
con un banner grande e un menu a scelta numerica: Crea un nuovo vault, Apri
un vault, Info su un vault, Cloud R2, Diagnostica sistema, Account, Esci.

La creazione guidata (opzione 1) chiede in sequenza: file da cifrare,
password, numero massimo di aperture, scadenza, livello di sicurezza e se
generare il PDF di riepilogo.

## Modalità gratuita

La CLI è pensata per partire senza account o autenticazione. Se esegui `vault start`,
`vault login`, `vault whoami` o `vault logout`, vedrai che la modalità gratuita è
attiva e non viene aperta alcuna finestra di browser o pagina di accesso.

```bash
vault login     # mostra che la modalità gratuita è attiva
vault whoami    # mostra che la CLI è in modalità gratuita
vault logout    # conferma che non esiste un login da disconnettere
```

Per testare localmente non serve alcun sito di login o callback: la CLI lavora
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

## Comandi per Cloudflare R2

Il comando scarica/carica file **direttamente dal tuo bucket R2** usando
l'API S3-compatibile di Cloudflare (nessun tool esterno necessario, tutto
integrato nel CLI).

### 1. Configura le credenziali

Crea le API key R2 dalla dashboard Cloudflare: **R2 → Manage R2 API Tokens →
Create API Token** (permessi Object Read & Write sul bucket che ti serve).

Poi esporta le variabili d'ambiente (o mettile in un file `.env` e caricale
con `export $(cat .env | xargs)`, oppure con `dotenv-cli`):

```bash
export R2_ACCOUNT_ID="il-tuo-account-id-cloudflare"
export R2_ACCESS_KEY_ID="xxxxxxxxxxxxxxxx"
export R2_SECRET_ACCESS_KEY="xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
export R2_BUCKET="nome-del-bucket"
```

`R2_ACCOUNT_ID` lo trovi nell'URL della dashboard Cloudflare o nella sezione
R2 (è lo stesso account ID usato per l'endpoint
`https://<account_id>.r2.cloudflarestorage.com`).

### 2. Comandi disponibili

```bash
# Carica un file (es. un .vault già cifrato) sul bucket
vault r2 push segreto.vault
vault r2 push segreto.vault cartella/segreto.vault   # con un percorso/chiave remota custom

# Scarica un file dal bucket
vault r2 pull cartella/segreto.vault
vault r2 pull cartella/segreto.vault -o /tmp/segreto.vault

# Elenca i file nel bucket (opzionalmente filtrati per prefisso)
vault r2 ls
vault r2 ls cartella/

# Elimina un file dal bucket
vault r2 rm cartella/segreto.vault
```

### Flusso tipico: cifra in locale → carica su R2 → scarica altrove

```bash
vault create report.pdf -p "Password123!"          # crea report.pdf.vault
vault r2 push report.pdf.vault backup/report.vault   # carica cifrato su R2

# --- su un'altra macchina ---
vault r2 pull backup/report.vault -o report.vault    # scarica
vault open report.vault -p "Password123!"             # decifra in locale
```

Il file viaggia e resta su R2 **sempre cifrato**: chi ha accesso al bucket
senza la password non può leggerne il contenuto.

## Alternative da riga di comando per R2 (senza questo CLI)

Se in futuro ti serve scaricare file da R2 senza questo tool, altre opzioni
compatibili S3 sono:

```bash
# Con AWS CLI configurato sull'endpoint R2
aws s3 cp s3://<bucket>/<chiave> ./locale --endpoint-url https://<account_id>.r2.cloudflarestorage.com

# Con rclone (dopo aver configurato un remote "r2" nel file rclone.conf)
rclone copy r2:<bucket>/<chiave> ./locale

# Con Wrangler (CLI ufficiale Cloudflare)
wrangler r2 object get <bucket>/<chiave> --file ./locale
```
