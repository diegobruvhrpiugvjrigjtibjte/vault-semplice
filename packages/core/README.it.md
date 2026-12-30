# @vaultsemplice/core

Il motore di cifratura di [Vault Semplice](https://vaultsemplice.com) per i tuoi programmi. È lo stesso codice usato dal sito, dalle app per Windows, macOS, Linux e Android e dalla riga di comando, quindi i file che crea si aprono ovunque.

[English](README.md) · [Portale sviluppatori](https://vaultsemplice.com/developers) · [Documentazione](https://vaultsemplice.com/developers/docs) · [Licenza](https://vaultsemplice.com/license)

## Cosa fa

- **Vault con password**: Argon2id (64 MiB, 3, 6 o 10 passaggi) e AES-256-GCM. Nome, dimensione e date del file sono cifrati dentro: contenuto e metadati sono cifrati; formato e dimensione approssimativa restano visibili.
- **Vault post-quantum**: ibrido ML-KEM-1024 + X25519. Chi ha la chiave pubblica può cifrare; solo il file della chiave privata con la sua password apre il vault.
- **Core Lock**: molti strati di cifratura, aperti solo con il documento di recupero e la sua password.
- **Vault QR**: QR code il cui contenuto si apre solo con la password.
- **Controllo della licenza**: verifica la chiave della licenza commerciale senza internet, con la chiave pubblica Ed25519 inclusa qui.

Funziona con Node.js 20.19 o successivo, nei browser moderni, in Deno, Bun e Cloudflare Workers. Non si collega alla rete.

## Installazione

```sh
npm install ./vaultsemplice-core-4.4.0.tgz
```

Scarica il pacchetto dal [portale sviluppatori](https://vaultsemplice.com/developers/account#downloads), con un profilo professionale gratuito: la tua copia arriva con il suo SHA-256 e una firma personale. Non è su npm.

## Esempi

```js
import { encryptPasswordVault, decryptPasswordVault } from '@vaultsemplice/core';

const bytes = new TextEncoder().encode('Solo per te.');
const vault = await encryptPasswordVault(bytes, { name: 'nota.txt', type: 'text/plain' }, 'una password lunga', { securityLevel: 'standard' });
// salva `vault` come nota.txt.vault: le app di Vault Semplice lo aprono con la stessa password

const aperto = await decryptPasswordVault(vault, 'una password lunga');
console.log(aperto.meta.fileName, new TextDecoder().decode(aperto.bytes));
```

```js
import { createKeyFiles, encryptForPublicKey, openPostQuantum } from '@vaultsemplice/core';

const chiavi = await createKeyFiles('password della chiave privata');          // una volta, da chi riceve
const vault = await encryptForPublicKey(bytes, { fileName: 'report.pdf' }, chiavi.publicKeyText);
const aperto = await openPostQuantum(vault, chiavi.privateKeyText, 'password della chiave privata');
```

Altri esempi in [`examples/`](examples): cifrare un file sul disco, lo scambio post-quantum, Vault QR e il controllo della licenza.

Gli errori sono `VaultError` con un `code` fisso: `auth` (password sbagliata o file modificato), `unlock` (password della chiave privata sbagliata), `weakPassword`, `tooLarge`, `keyMismatch`, `unsupported`, `expired`, `maxOpens`.

## Controllo della licenza

Le aziende con licenza commerciale ricevono una chiave che comincia con `VSL1.`. Il tuo prodotto può controllarla all'avvio, senza nessuna richiesta di rete:

```js
import { verifyLicense } from '@vaultsemplice/core';

const esito = await verifyLicense(process.env.VAULT_SEMPLICE_LICENSE);
if (!esito.valid) console.warn(`Licenza Vault Semplice: ${esito.reason}`);
```

Il controllo è matematico (firma Ed25519 e date). Se una licenza è stata revocata si vede su [vaultsemplice.com/developers/verify](https://vaultsemplice.com/developers/verify).

## Licenza

Il codice è distribuito con la [PolyForm Noncommercial License 1.0.0](LICENSE) e [permessi aggiuntivi](PERMISSIONS.md):

- gratis per uso personale, studio, ricerca, didattica, enti benefici e istituzioni pubbliche, e per controllarne la sicurezza;
- metterlo in un prodotto o servizio che fa guadagnare richiede una **licenza commerciale**: vedi [COMMERCIAL.md](COMMERCIAL.md), i [prezzi indicativi](https://vaultsemplice.com/license#prices) e il [portale sviluppatori](https://vaultsemplice.com/developers), dove chiedere un preventivo.

L'assistenza riguarda solo la versione attuale. Copyright 2026 Diego Lacarbonara.

Per chiavi private precedenti, il recupero esplicito può usare `allowLegacyPasswordForms: true` se serve compatibilità Unicode. I test SDK non certificano la parità con app native e browser.
