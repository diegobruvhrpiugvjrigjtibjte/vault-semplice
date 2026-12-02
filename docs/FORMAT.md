# The `.vault` format

A `.vault` file is one of two things: a JSON text (password vault) or a binary container (post-quantum vault). The first 8 bytes tell them apart: binary containers start with `VSVLT2PQ`.

## Password vault (JSON)

| Field | Meaning | Authenticated (version 2) |
|---|---|---|
| `version` | `2`; `1` in old files | yes |
| `format` | `secure-vault-web` | yes |
| `algorithm` | `AES-GCM` | yes |
| `keyLength` | `128`, `192` or `256` | yes |
| `requestedKeyLength` | length chosen by the user; absent in CLI vaults | yes |
| `iterations` | PBKDF2 iterations; absent in web vaults, which use 250,000 | yes |
| `securityLevel` | `standard`, `alta` or `massima`; CLI only | yes |
| `id` | unique identifier | yes |
| `fileName`, `mimeType`, `size` | original file | yes |
| `createdAt`, `expiresAt` | ISO dates; `expiresAt` can be `null` | yes |
| `maxOpens` | opening limit, `0` for none | yes |
| `ownerUid` | account identifier, or `null` | yes |
| `salt` | 16 random bytes, Base64 | yes |
| `iv` | 12 random bytes, Base64 | yes |
| `openCount` | openings already used; it changes after creation | **no** |
| `archiveVersion`, `entryCount` | CLI archives only | **no** |
| `ciphertext` | AES-GCM output with the 16-byte tag at the end, Base64 | it is the ciphertext |

### Creating one

1. Derive the key: `PBKDF2(password in UTF-8, salt, iterations, SHA-256)`.
2. Build the header: a JSON object with the authenticated fields **in this exact order**, leaving out the absent ones:
   `version, format, algorithm, keyLength, requestedKeyLength, iterations, securityLevel, id, fileName, mimeType, size, createdAt, expiresAt, maxOpens, ownerUid, salt, iv`.
3. Encrypt the file with AES-GCM, using the UTF-8 bytes of that JSON as associated data.

A different order or an extra space changes the associated data and the vault will not open. Version 1 files have no associated data. Files with `format: "vault-semplice-text"` are old text vaults: 256-bit key, no associated data.

### Archives (CLI)

`vault folder` and `vault pack` encrypt a GZIP-compressed JSON as if it were a file with type `application/x-vault-archive`:

```json
{ "format": "vault-semplice-archive", "version": 2, "entries": [{ "name": "docs/a.txt", "size": 2, "modifiedAt": "…", "sha256": "…", "data": "<Base64>" }], "metadata": {} }
```

With a key file (`-k`), the secret given to PBKDF2 is `password + "\0keyfile:" + SHA-512 of the key file in hex`.

## Post-quantum vault (binary)

| Bytes | Content |
|---|---|
| 8 | `VSVLT2PQ` |
| 4 | header length, big endian, at most 65,536 |
| header length | UTF-8 JSON header |
| 1088 | ML-KEM-768 ciphertext |
| 32 | HKDF salt |
| 12 | nonce of the wrapped key |
| 48 | wrapped file key (32 bytes and the 16-byte tag) |
| 12 | nonce of the file |
| original size + 16 | encrypted file with its tag |

1. `ML-KEM-768.Encapsulate(public key)` gives the ciphertext and a shared secret.
2. `HKDF-SHA-256(shared secret, salt, info = "Vault Semplice v2 ML-KEM-768 wrapping key")` gives the wrapping key.
3. A random 32-byte file key encrypts the file with AES-256-GCM, and the wrapping key encrypts the file key with AES-256-GCM. Both use the header bytes as associated data.

The header holds the file name, type, size, date, the identifier of the recipient's key and the length of every part. Readers check all the lengths against the file size before using them. The first version 2 containers had no associated data and are still readable.

## Key files

**Public key** (`vault-semplice-public-key`, version 1): `keyId` and `publicKey`, where `keyId` is the Base64 SHA-256 of the public key.

**Private key** (`vault-semplice-private-key`, version 2): the private key encrypted with AES-256-GCM, using a key from Argon2id (64 MiB, 3 iterations, parallelism 1, 32 bytes) over the password and a 16-byte salt.
