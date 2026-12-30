# Vault Semplice file formats, format 4

Format 4 changes one thing compared with [format 3](FORMAT-3.md): **the original file content and private metadata are encrypted**. In format 3 the name, type, size, dates, open limit, recipient key id and Core Lock
layer count were written in clear JSON next to the encrypted data (authenticated, but readable). In format 4
they are inside the encryption, the length is padded, and what remains outside is only what a reader needs
to start: a magic, the cost of Argon2 for password vaults, random values.

The reference implementation in this repository is `core/vault-engine.mjs` (website worker, command-line tool,
macOS/Linux app). The Windows app (C#) and the Android app (Java) implement the same bytes.

The format 4 specification targets compatibility with earlier formats
(see FORMAT-3.md): password formats 3, 2 and 1 and old text vaults, `VSVLT3PQ`, `VSVLT2PQ`, `VSCORELK2`,
`VSCORELK1` and their recovery documents.

| File | Written by default | Still opened |
|---|---|---|
| Password vault | `VSVLT4PW` | format 3 (JSON, Argon2id), 2 and 1 (PBKDF2), old text vaults |
| Post-quantum vault | `VSVLT4PQ` (ML-KEM-1024 + X25519) | `VSVLT3PQ`, `VSVLT2PQ` |
| Core Lock | `VSCORELK3` + recovery document 3 | `VSCORELK2`, `VSCORELK1` |
| Key files | unchanged (`.vspub` version 2, `.vspriv` version 3) | as format 3 |

Exceptions, on purpose:

- "Compatible with older apps" still writes a format 2 password vault (readable metadata, as before).
- A recipient with an old ML-KEM-768 public key still gets a `VSVLT2PQ` file, so their old app opens it.

Conventions (base64, AES-GCM, Argon2id limits, NFC passwords, error codes) are those of FORMAT-3.md.
Integers are big endian.

## Sealed payload

The inner sealed payload of each format 4 container has this structure:

```
metaLength uint32 (4) | meta JSON (metaLength bytes, UTF-8) | file bytes (meta.size) | zero bytes
```

The whole payload is zero-padded to `padme(4 + metaLength + size)`:

```
padme(L) = L                                  when L < 2
E = floor(log2 L); S = floor(log2 E) + 1      (S = bit length of E)
lastBits = E - S
padme(L) = L                                  when lastBits <= 0
padme(L) = ceil(L / 2^lastBits) * 2^lastBits  otherwise
```

(Padmé: at most about 12 % more, and only about log log bits of the length stay visible.
1 000 000 -> 1 015 808; 1 000 000 000 -> 1 006 632 960.)

A reader refuses the payload (`invalid`) unless: `2 <= metaLength <= 16384`, the meta is a JSON object with an
integer `size >= 0`, `4 + metaLength + size <= payload length`, `padme(4 + metaLength + size)` equals the
payload length, and every padding byte is 0. Unknown meta keys are ignored; the key order does not matter
(the meta is not used as associated data, it is inside the ciphertext).

## Password vault `VSVLT4PW`

```
offset  0  "VSVLT4PW" (8)
offset  8  Argon2 memory in KiB, uint32 (4)
offset 12  Argon2 iterations, uint8 (1)
offset 13  Argon2 parallelism, uint8 (1)
offset 14  salt (16)
offset 30  nonce (12)
offset 42  AES-256-GCM ciphertext of the sealed payload, tag included
```

- key = Argon2id(NFC(password), salt, memory, iterations, parallelism, 32 bytes). The Argon2 limits of
  FORMAT-3.md are checked before any work.
- associated data = the 42 bytes of the head.
- the levels are those of format 3: standard 65536 KiB / 3 / 1, alta 65536 / 6 / 1, massima 65536 / 10 / 1.
- a wrong password and a modified file both give `auth`.

Meta (inside):

```json
{"fileName":"report.pdf","mimeType":"application/pdf","size":123456,"createdAt":"2026-12-16T10:00:00.000Z",
 "expiresAt":null,"maxOpens":0,"ownerUid":null,"id":"<uuid>","securityLevel":"standard"}
```

After decryption, and before the content is returned, the reader checks `expiresAt` (`expired`) and
`maxOpens` (`maxOpens`). There is no open counter in the file and the file never changes when opened: each
app counts the opens of vaults with `maxOpens > 0` on the device, by `id` (website: local storage of the
browser; CLI: `~/.vault-semplice/open-counts.json`, folder changeable with `VAULT_SEMPLICE_HOME`; apps: their
own settings). As in format 3, an open limit is a courtesy, not a security boundary: whoever has the file and
the password can always copy it.

## Post-quantum vault `VSVLT4PQ`

```
"VSVLT4PQ" (8) | kemCiphertext (1568) | ephemeralPublicKey (32) | hkdfSalt (32)
| wrapNonce (12) | wrappedKey (48) | fileNonce (12) | ciphertext of the sealed payload
```

1. (ssK, kemCiphertext) = ML-KEM-1024.Encaps(recipient ML-KEM public key)
2. fresh X25519 key pair (e, E); ssX = X25519(e, recipient X25519 public key); all-zero ssX is refused
3. IKM = ssK || ssX || E || recipient X25519 public key || kemCiphertext
4. wrapping key = HKDF-SHA-512(IKM, hkdfSalt, info = `Vault Semplice v4 ML-KEM-1024+X25519 wrapping key`, 32 bytes)
5. associated data AD = the first 8 + 1568 + 32 + 32 = 1640 bytes (magic, capsule, ephemeral key, salt)
6. fileKey = 32 random bytes; wrappedKey = AES-256-GCM(wrapping key, wrapNonce, fileKey, AD)
7. ciphertext = AES-256-GCM(fileKey, fileNonce, sealed payload, AD)

Meta (inside): `{"fileName","mimeType","size","createdAt"}`.

There is no recipient key id: a reader tries the private key it is given. If `wrappedKey` does not open, the
key is not the recipient's: `keyMismatch`. If `wrappedKey` opens but the ciphertext does not, the file was
modified: `unlock`. A wrong password for the private key gives `unlock`, as in format 3, before the vault
is touched.

## Core Lock `VSCORELK3`

```
"VSCORELK3" (9) | containerId (16 random bytes) | body
```

The 25-byte lead (magic + containerId) is the associated data of every layer; nothing else is in clear.

- master layer (index 0): AES-256-GCM, fresh key and nonce, over the sealed payload with meta
  `{"fileName","mimeType","size","createdAt"}`.
- then `layerCount` layers (1..1000; 50..1000 at random by default), each either
  - AES-256-GCM with a fresh key and nonce, AD = lead; or
  - a hybrid layer for a fresh ML-KEM-1024 + X25519 key pair, built exactly like the `VSVLT4PQ` body
    without its magic: `kemCiphertext | E | hkdfSalt | wrapNonce | wrappedKey | fileNonce | ciphertext`, with
    AD = lead || kemCiphertext || E || hkdfSalt and HKDF info `Vault Semplice Core Lock 3 layer`.
- body = the outermost layer.

The layer keys are written in the same lines as Core Lock 2 (`LAYER i | AES-256-GCM | key=... | iv=...`,
`LAYER i | ML-KEM-1024+X25519 | secretKey=... | x25519SecretKey=... | keyId=...`), with a bilingual
explanation, the original file name, the date and the layer count. That text is only stored encrypted.

### Recovery document 3 (`.vsrecap`)

Plain text with no readable data about the file:

```
Vault Semplice - Core Lock
Documento di recupero: conservalo in un posto diverso dal file .vault. Serve anche la sua password.
Recovery document: keep it apart from the .vault file. Its password is needed too.

-----BEGIN VAULT SEMPLICE RECOVERY-----
<base64, 64 characters per line>
-----END VAULT SEMPLICE RECOVERY-----
```

The base64 block is:

```
offset  0  "VSRECAP3" (8)
offset  8  containerId (16), the same as in the vault
offset 24  Argon2 memory in KiB, uint32 (4)        writers use 65536
offset 28  Argon2 iterations, uint8 (1)            writers use 3
offset 29  Argon2 parallelism, uint8 (1)           writers use 1
offset 30  salt (16)
offset 46  nonce (12)
offset 58  AES-256-GCM ciphertext of the UTF-8 text with the layer lines
```

- key = Argon2id(NFC(document password), salt, ...); associated data = the 58-byte head. The password has
  at least 10 characters. Readers also try the trimmed forms, as for format 3 documents.
- a document whose containerId is not the vault's: `recapMismatch` (checked before Argon2). A wrong password:
  `recapPassword`. A Core Lock 2 document given for a Core Lock 3 vault, or the other way round: `recapMismatch`.
- the number of layers is the number of `LAYER` lines minus one; layers are removed from `layerCount` down to 1,
  then the master layer, then the sealed payload is checked. Any failure inside: `unlock`.

## Text armor

A format 4 file may arrive as base64 text (the website's text tool prints it in a PDF, people paste it in a
message). Readers accept a file or text that, after removing a BOM and all white space, is standard base64
starting with `VlNWTFQ0` (`VSVLT4`) or `VlNDT1JFTEsz` (`VSCORELK3`) and decodes to a format 4 file. Files
are always written in binary.

## Recognising a file

| First bytes | Kind |
|---|---|
| `VSVLT4PW` | password vault, format 4 |
| `VSVLT4PQ` | post-quantum vault, format 4 |
| `VSCORELK3` | Core Lock 3 |
| text with `-----BEGIN VAULT SEMPLICE RECOVERY-----` | recovery document 3 |
| base64 text starting with `VlNWTFQ0` or `VlNDT1JFTEsz` | armored format 4 file |
| anything else | as FORMAT-3.md |

## What is still visible

- that the file is a Vault Semplice file, and of which kind (the magic);
- for password vaults, the Argon2 cost, which tells the security level;
- the length, rounded up by Padmé (plus the fixed size of the head; for Core Lock, roughly the number of
  hybrid layers, since each adds 1 720 bytes);
- for Core Lock, a random container id that only pairs the vault with its document.

## Checking compatibility

`tests/vectors/` now has 19 manifest entries: the 13 of format 3 and older, plus `pw-v4-standard.vault`,
`pw-v4-massima.vault` (maxOpens 5), `pw-v4-nfd.vault`, `pw-v4-armored.vault` (base64 text), `pq4.vault`
(for `hyb.vspriv`) and `cl3.vault` with `cl3.vsrecap`. Password `Vettore-Prova-2026!`.
Run `node --test tests/format3.test.mjs tests/format4.test.mjs` after installing project dependencies to check the shared vectors. Native clients have their own integration tests; this command alone does not certify them.

## Reader and writer hardening (reference implementation)

New passwords require at least 10 UTF-16 code units after NFC normalization.
Opening existing vaults does not impose that minimum. Unknown explicit security
levels and invalid counts/layer counts are rejected, rather than silently replaced.
The maximum original file size is 1 GiB and metadata is limited to 16 KiB.
The encoded container bound includes padded payload and mode overhead; it is a
parser limit, not a promise that a browser has enough RAM for a 1 GiB file.
Opening counters are device-local and not tamper-proof DRM. Core Lock creates two
matching files; preserve the recovery document and password separately. Many
layers increase cost and complexity, but no multiplicative security claim follows.
The hybrid construction needs independent cryptographic review; the public magic,
length bucket, cost and Core Lock pairing id are intentionally visible.
