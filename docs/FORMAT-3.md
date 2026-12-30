# Vault Semplice file formats, format 3

This is a historical specification for format 3 and earlier. The reference implementation is
`core/vault-engine.mjs`: the website (inside its Web Worker), the command-line tool and the macOS/Linux
app run that file as it is. The Windows app (C#, BouncyCastle) and the Android app (Java, BouncyCastle) are
independent implementations of the same bytes.

The table describes defaults at the time of format 3. Current default writers use format 4 (see FORMAT-4.md); compatibility is verified against the shared vectors, not assumed for every release of every app.

| File | Written by default | Still opened |
|---|---|---|
| Password vault | format 3 (Argon2id) | format 2 and 1 (PBKDF2), old text vaults |
| Post-quantum vault | `VSVLT3PQ` (ML-KEM-1024 + X25519) | `VSVLT2PQ` (ML-KEM-768, with and without authenticated header) |
| Core Lock | `VSCORELK2` (protected recovery document) | `VSCORELK1` (plain recovery document) |
| Public key `.vspub` | version 2 (hybrid) | version 1 (ML-KEM-768) |
| Private key `.vspriv` | version 3 (hybrid) | version 1 and 2 (ML-KEM-768) |

## Conventions

- Base64 is the standard alphabet with padding.
- JSON text that is used as associated data is hashed exactly as stored: readers never re-serialise it.
  Writers produce it like JavaScript's `JSON.stringify` (keys in the order given here, no spaces, only `"`,
  `\` and control characters escaped).
- Dates are `Date.prototype.toISOString()` strings (`2026-12-15T17:03:00.123Z`).
- AES-GCM uses a 96-bit nonce and a 128-bit tag appended to the ciphertext.
- Argon2id is version 0x13 with a 32-byte output. A reader accepts `memorySize` 8192..262144 KiB,
  `iterations` 1..10, `parallelism` 1..4 and `hashLength` absent or 32, and refuses anything else.
- Format 3 passwords are hashed in Unicode NFC, so the same password typed on macOS (NFD) and Windows (NFC)
  gives the same key. Files written before format 3 hashed the raw input: readers try the raw, NFC and NFD
  forms. Key files and recovery documents also try the trimmed forms.
- Error codes, identical everywhere: `invalid`, `unsupported`, `auth`, `expired`, `expiry`, `maxOpens`,
  `tooLarge`, `weakPassword`, `badPublicKey`, `badPrivateKey`, `unlock`, `keyMismatch`, `selfTest`,
  `recapPassword`, `recapMismatch`.

## Password vault, format 3

```json
{"format":"vault-semplice","version":3,"header":"<header JSON text>","openCount":0,"ciphertext":"<base64>"}
```

The header, in this order:

```json
{"format":"vault-semplice","version":3,"algorithm":"AES-256-GCM","kdf":"Argon2id",
 "argon2":{"memorySize":65536,"iterations":3,"parallelism":1},"securityLevel":"standard",
 "id":"<uuid>","fileName":"report.pdf","mimeType":"application/pdf","size":1234,
 "createdAt":"<iso>","expiresAt":null,"maxOpens":0,"ownerUid":null,"salt":"<16 bytes>","iv":"<12 bytes>"}
```

- key = Argon2id(NFC(password), salt, argon2)
- ciphertext = AES-256-GCM(key, iv, file, associated data = UTF-8 bytes of the `header` string)

Levels: `standard` 3 passes, `alta` 6, `massima` 10, always 64 MiB and one lane, so every phone can open
every level. Because the whole header is associated data, changing the name, the expiry, the open limit or
the KDF parameters makes the tag fail. `openCount` is outside the header: it is the only field an app may
rewrite. The open limit is checked against the larger of `openCount` and the opens counted on the device.

A reader refuses a `vault-semplice` file whose outer or header `version` is not 3, or whose `kdf` or
`algorithm` differ, with the code `unsupported` (a future format is never guessed).

## Password vault, formats 2 and 1 (read; written only on request)

```json
{"version":2,"format":"secure-vault-web","algorithm":"AES-GCM","keyLength":256,"requestedKeyLength":256,
 "iterations":250000,"securityLevel":"standard","id":"...","fileName":"...","mimeType":"...","size":0,
 "createdAt":"...","expiresAt":null,"maxOpens":0,"openCount":0,"ownerUid":null,"salt":"...","iv":"...","ciphertext":"..."}
```

- key = PBKDF2-HMAC-SHA-256(UTF-8 password, salt, `iterations` (250000 when absent, 1..10,000,000 accepted), `keyLength` 128/192/256)
- version 2 associated data: `JSON.stringify` of an object with these fields, in this order, skipping
  the ones that are absent: `version, format, algorithm, keyLength, requestedKeyLength, iterations,
  securityLevel, id, fileName, mimeType, size, createdAt, expiresAt, maxOpens, ownerUid, salt, iv`
- version 1: no associated data.
- `vault-semplice-text` (old text vaults): PBKDF2 250000, 256 bits, no associated data, plain text.

The "compatible with older apps" option of every app writes version 2 with 250000 iterations.

## Key files

Public key version 2 (hybrid):

```json
{"format":"vault-semplice-public-key","version":2,"algorithm":"ML-KEM-1024+X25519",
 "keyId":"<base64 SHA-256(mlkemPublic || x25519Public)>","publicKey":"<1568 bytes>","x25519PublicKey":"<32 bytes>"}
```

Version 1: `"algorithm":"ML-KEM-768"`, `keyId` = base64 SHA-256(publicKey), `publicKey` 1184 bytes, no X25519.
Readers recompute the key id and refuse a mismatch (`badPublicKey`).

Private key version 3 (hybrid):

```json
{"format":"vault-semplice-private-key","version":3,"keyType":"private-only","algorithm":"ML-KEM-1024+X25519",
 "protection":"Argon2id+AES-256-GCM","keyId":"...","argon2":{"memorySize":65536,"iterations":3,"parallelism":1,"hashLength":32},
 "salt":"<16>","nonce":"<12>","encryptedPrivateKey":"<base64>"}
```

- plaintext = ML-KEM-1024 decapsulation key (3168 bytes, FIPS 203 encoding) || X25519 secret key (32 bytes)
- key = Argon2id(NFC(password), salt, argon2); associated data = `vault-semplice-private-key|3|ML-KEM-1024+X25519|<keyId>`
- the key password has at least 10 characters.
- after decryption the reader derives both public keys and checks the key id.

Versions 1 and 2 (ML-KEM-768): same fields, 2400-byte secret key, no associated data, `ciphertext` may stand
for `encryptedPrivateKey`. Readers accept a key file pasted inside other text (the first `{` to the last `}`).

Key generation writes both files and immediately unlocks the private one to check it (`selfTest`); the
secret key is never returned to the user interface.

## Post-quantum vault `VSVLT3PQ`

```
"VSVLT3PQ" (8) | header length, uint32 big endian (4) | header JSON | kemCiphertext (1568)
| ephemeralPublicKey (32) | hkdfSalt (32) | wrapNonce (12) | wrappedKey (48) | fileNonce (12) | ciphertext
```

Header:

```json
{"version":3,"mode":"post-quantum","headerAuthentication":"AES-GCM-AAD",
 "algorithms":{"kem":"ML-KEM-1024+X25519","kdf":"HKDF-SHA-512","content":"AES-256-GCM","wrap":"AES-256-GCM"},
 "recipientKeyId":"...","fileName":"...","mimeType":"...","createdAt":"...","originalSize":1234,
 "lengths":{"kemCiphertext":1568,"ephemeralPublicKey":32,"hkdfSalt":32,"wrapNonce":12,"wrappedKey":48,"fileNonce":12,"ciphertext":1250}}
```

Encryption:

1. (ssK, kemCiphertext) = ML-KEM-1024.Encaps(recipient ML-KEM public key)
2. fresh X25519 key pair (e, E); ssX = X25519(e, recipient X25519 public key)
3. IKM = ssK || ssX || E || recipient X25519 public key || kemCiphertext (X-Wing style combiner: the
   intended hybrid security goal; not an independent proof for this protocol)
4. wrapping key = HKDF-SHA-512(IKM, hkdfSalt, info = `Vault Semplice v3 ML-KEM-1024+X25519 wrapping key`, 32 bytes)
5. fileKey = 32 random bytes; ciphertext = AES-256-GCM(fileKey, fileNonce, file, AD = header bytes)
6. wrappedKey = AES-256-GCM(wrapping key, wrapNonce, fileKey, AD = header bytes)

Readers check the magic, the header (version, mode, algorithms), that `lengths` has exactly these keys and
values, `originalSize = lengths.ciphertext - 16`, and that the total size matches. A private key whose id is
not `recipientKeyId` is refused with `keyMismatch` before its password is tried.

## Post-quantum vault `VSVLT2PQ` (read; written for ML-KEM-768 recipients)

Same layout without `ephemeralPublicKey`; ML-KEM-768 (kemCiphertext 1088 bytes); wrapping key =
HKDF-SHA-256(ssK, hkdfSalt, `Vault Semplice v2 ML-KEM-768 wrapping key`); header `version` 2 with
`"kem":"ML-KEM-768","kdf":"HKDF-SHA-256"`. The first version 2 files had no associated data: readers try with
the header as associated data first. Only markerless historical V2 files may fall back to no AAD. If the header declares AES-GCM-AAD, failed authentication is terminal. A markerless file may also have AAD; after opening, the engine returns headerAuthenticated to indicate the result of cryptographic verification. Legacy no-AAD metadata is not authenticated.

When the recipient's public key is an old ML-KEM-768 one, every app still writes `VSVLT2PQ`, so a person who
has not updated can open what is sent to them.

## Core Lock `VSCORELK2`

```
"VSCORELK2" (9) | header length, uint32 big endian (4) | header JSON | body
```

```json
{"mode":"core-lock","version":2,"containerId":"<uuid>","fileName":"...","mimeType":"...","originalSize":1234,
 "layerCount":317,"createdAt":"...","layerAuthentication":"AES-GCM-AAD","recapProtection":"Argon2id+AES-256-GCM"}
```

The file is wrapped first by a master AES-256-GCM layer (index 0), then by `layerCount` layers (1..1000;
50..1000 chosen at random by default), each either AES-256-GCM with a fresh key or a whole `VSVLT3PQ`
container for a fresh hybrid key pair. Every AES layer uses the header bytes as associated data.

The keys are written in a recovery document, one line per layer:

```
LAYER 0 (MASTER) | AES-256-GCM | key=<32> | iv=<12>
LAYER 1 | ML-KEM-1024+X25519 | secretKey=<3168> | x25519SecretKey=<32> | keyId=...
LAYER 2 | AES-256-GCM | key=... | iv=...
```

with a short bilingual explanation around the lines. That text is never saved as it is: the `.vsrecap`
file holds it encrypted.

```json
{"format":"vault-semplice-core-recap","version":2,"containerId":"...","fileName":"...","layerCount":317,
 "createdAt":"...","protection":"Argon2id+AES-256-GCM","argon2":{"memorySize":65536,"iterations":3,"parallelism":1,"hashLength":32},
 "salt":"<16>","nonce":"<12>","ciphertext":"<base64>"}
```

- key = Argon2id(NFC(document password), salt, argon2); associated data = `vault-semplice-core-recap|2|<containerId>`
- the document password has at least 10 characters.
- a document whose `containerId` differs from the vault's is refused with `recapMismatch`; a wrong password
  gives `recapPassword`.

The `.vault` alone, or the `.vsrecap` alone, reveal nothing.

## Core Lock `VSCORELK1` (read only)

Same container with magic `VSCORELK1`, header `version` 1 without `containerId`, layers of AES-256-GCM
without associated data or `VSVLT2PQ` for ML-KEM-768 (`LAYER i | ML-KEM-768 | secretKey=... | keyId=...`),
and the recovery document as plain text (`.recovery.txt`).

## Recognising a file

| First bytes / JSON `format` | Kind |
|---|---|
| `VSVLT3PQ`, `VSVLT2PQ` | post-quantum vault, version 3 or 2 |
| `VSCORELK2`, `VSCORELK1` | Core Lock, version 2 or 1 |
| `vault-semplice` | password vault, format 3 |
| `secure-vault-web` | password vault, format 2 or 1 (`version`) |
| `vault-semplice-text` | old text vault |
| `vault-semplice-public-key`, `vault-semplice-private-key` | key files |
| `vault-semplice-core-recap`, or text containing `CORE LOCK` | recovery documents 2 and 1 |

## Checking compatibility

- `tests/vectors/`: 13 files written by the engine and by the code that ran before format 3, with
  `manifest.json` (password `Vettore-Prova-2026!`). Every app has a test that opens all of them.
- `node scripts/vault-vectors.mjs verify <dir>` opens the samples written by another app with the engine:
  the Windows app writes them with `VaultSemplice.Tools vectors <dir>`, the Android tests in
  `android-app/app/build/android-vectors`.
- `VaultSemplice.Tools verify <dir>` does the opposite, with the Windows implementation.
- `VaultSemplice-Apps/interop/interop.mjs` runs the site's real bundle and worker against the Windows app.

New creation: passwords must meet the NFC-normalized 10-code-unit minimum;
new PBKDF2 writes require at least 250,000 iterations. Readers still support
historical shorter passwords and iteration counts within the documented bounds.
Metadata and KDF input bounds do not remove resource-exhaustion risks; limit
concurrent operations and use user-confirmed opens for untrusted files.
