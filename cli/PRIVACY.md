# Privacy of Vault Semplice for the terminal

[Italiano](#italiano) · Last updated: 28 December 2026

This page covers the command line program (`@vaultsemplice/cli`). The full privacy policy is at [privacy.vaultsemplice.com](https://privacy.vaultsemplice.com).

## What stays on your computer

Files are encrypted and opened on your computer. The files, their names, your passwords and your keys are not sent to us or to anyone else. The program has no statistics, no tracking and no automatic error reports.

## When the program uses the internet

| When | Where | What is sent |
|---|---|---|
| `vault update` | npm if you installed with npm, otherwise vaultsemplice.com (and nodejs.org if Node.js is missing) | The download request, with your IP address like any connection |
| `vault login`, `vault signup` | vaultsemplice.com, in your browser and from the program | The name of this computer, so that you can recognise it in your account, the operating system and a one-time code |
| `vault account` | vaultsemplice.com | The key of the connection and your time zone |
| Creating or opening a vault, or creating keys, **only with a connected account** | vaultsemplice.com | The kind of action and the kind of vault |
| `vault logout` | vaultsemplice.com | The key of the connection, to revoke it |

Requests to vaultsemplice.com also carry the version of the program and the operating system. Without an account, only `vault update` uses the internet.

To send no activity while staying connected, set `VAULT_NO_ACTIVITY=1`. A connected computer can be disconnected with `vault logout` or on the website, in Settings > Account > Sign-in and security. The connection ends by itself 180 days after the last use.

## Installing with npm

Your computer contacts the npm registry (npm, Inc., part of GitHub), which receives your IP address and the version of npm and Node.js, under [its own privacy policy](https://docs.npmjs.com/policies/privacy). npm shows us, and everyone, only the total number of downloads. The package runs no script during installation.

## Files the program saves

| File | Contents |
|---|---|
| `.vault-cli/lang` | The language you chose |
| `.vault-cli/account.json` | Only if you connected an account, or after a tip about signing in was shown: email, name, key of the connection, date of the last tip |
| `.vault-cli/config.json` | Settings of older versions, if there are any |
| `.vault-semplice/open-counts.json` | For vaults with a maximum number of opens: a random identifier and how many times each was opened. No names |

Both folders are in your home folder. `vault uninstall` deletes the first three. You can delete `.vault-semplice` yourself.

## Contacts

For questions or requests about your data: info@vaultsemplice.com. How to delete an account: [privacy.vaultsemplice.com/account](https://privacy.vaultsemplice.com/account).

---

# Italiano

Ultimo aggiornamento: 28 dicembre 2026

Questa pagina riguarda il programma da riga di comando (`@vaultsemplice/cli`). L'informativa completa è su [privacy.vaultsemplice.com](https://privacy.vaultsemplice.com).

## Cosa resta sul tuo computer

I file vengono cifrati e aperti sul tuo computer. I file, i loro nomi, le password e le chiavi non arrivano né a noi né ad altri. Il programma non ha statistiche, tracciamento o segnalazioni automatiche degli errori.

## Quando il programma usa internet

| Quando | Dove | Cosa viene mandato |
|---|---|---|
| `vault update` | npm se hai installato con npm, altrimenti vaultsemplice.com (e nodejs.org se manca Node.js) | La richiesta di download, con il tuo indirizzo IP come in ogni connessione |
| `vault login`, `vault signup` | vaultsemplice.com, nel browser e dal programma | Il nome di questo computer, per riconoscerlo nel tuo account, il sistema operativo e un codice usa e getta |
| `vault account` | vaultsemplice.com | La chiave del collegamento e il tuo fuso orario |
| Creazione o apertura di un vault, o creazione di chiavi, **solo con un account collegato** | vaultsemplice.com | Il tipo di azione e il tipo di vault |
| `vault logout` | vaultsemplice.com | La chiave del collegamento, per revocarla |

Le richieste a vaultsemplice.com portano anche la versione del programma e il sistema operativo. Senza account solo `vault update` usa internet.

Per non mandare attività restando collegato imposta `VAULT_NO_ACTIVITY=1`. Un computer collegato si scollega con `vault logout` o dal sito, in Impostazioni > Account > Accesso e sicurezza. Il collegamento finisce da solo 180 giorni dopo l'ultimo uso.

## Installazione con npm

Il tuo computer contatta il registro di npm (npm, Inc., parte di GitHub), che riceve il tuo indirizzo IP e la versione di npm e Node.js, secondo [la sua informativa](https://docs.npmjs.com/policies/privacy). npm mostra a noi, e a tutti, solo il numero totale di download. Il pacchetto non esegue script durante l'installazione.

## File salvati dal programma

| File | Contenuto |
|---|---|
| `.vault-cli/lang` | La lingua che hai scelto |
| `.vault-cli/account.json` | Solo se hai collegato un account, o dopo che è comparso il suggerimento di accedere: email, nome, chiave del collegamento, data dell'ultimo suggerimento |
| `.vault-cli/config.json` | Impostazioni di versioni vecchie, se ci sono |
| `.vault-semplice/open-counts.json` | Per i vault con un numero massimo di aperture: un identificativo casuale e quante volte ognuno è stato aperto. Nessun nome |

Le due cartelle sono nella tua cartella personale. `vault uninstall` cancella i primi tre. La cartella `.vault-semplice` la puoi cancellare tu.

## Contatti

Per domande o richieste sui tuoi dati: info@vaultsemplice.com. Come eliminare un account: [privacy.vaultsemplice.com/account](https://privacy.vaultsemplice.com/account).
