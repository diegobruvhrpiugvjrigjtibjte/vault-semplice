# Changelog · Novità

## 4.2.3

- **English**: also on npm as `@vaultsemplice/cli` (`npm install -g @vaultsemplice/cli`). `vault update` and `vault uninstall` recognise how the program was installed (npm, install script, npx) and `vault doctor` shows it. New second name for the command, `vaultsemplice`, for computers that already have another program called `vault`. Full guide in English and Italian, with a list of common errors, and a privacy document.
- **Italiano**: anche su npm come `@vaultsemplice/cli` (`npm install -g @vaultsemplice/cli`). `vault update` e `vault uninstall` riconoscono come è stato installato il programma (npm, script, npx) e `vault doctor` lo mostra. Secondo nome del comando, `vaultsemplice`, per i computer che hanno già un altro programma chiamato `vault`. Guida completa in inglese e italiano, con l'elenco degli errori più comuni, e documento sulla privacy.

## 4.2.0 - 4.2.2 (Italiano)

- Account facoltativo: `vault login` collega l'account dal browser, `vault account` mostra la tua attività.
- Installazione senza requisiti: il pacchetto del sito contiene già le dipendenze e lo script scarica Node.js se manca.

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
