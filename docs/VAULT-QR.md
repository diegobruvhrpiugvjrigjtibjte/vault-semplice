# Vault QR, version 1

A Vault QR is an ordinary QR code whose content (a link, a short text, a Wi-Fi network) is
encrypted with a password. Any phone camera reads it; only someone who knows the password
can see what it contains.

## What the QR code holds

```
https://vaultsemplice.com/qr#VQR1.<data>
```

- `<data>` is base64url without padding (RFC 4648, alphabet `A-Z a-z 0-9 - _`).
- The part after `#` is the URL fragment: browsers keep it on the device and do not send it
  to the server. The page at `/qr` decrypts it in the browser.
- On Android the Vault Semplice app is registered for `https://vaultsemplice.com/qr`
  (Android App Links, `/.well-known/assetlinks.json`): when the app is installed the camera
  opens the app directly; otherwise the browser opens the `/qr` page, which decrypts the code
  and offers the app download.
- Apps accept the link, the bare code `VQR1.<data>`, or a `.vaultqr` file (a text file that
  contains the code).

## Layout of `<data>`

| Offset | Size | Field |
|---|---|---|
| 0 | 1 | version, `1` |
| 1 | 1 | Argon2id memory as log2 of KiB (`16` = 64 MiB); readers accept 15 to 18 |
| 2 | 1 | Argon2id passes (`3`); readers accept 2 to 10 |
| 3 | 16 | salt, random |
| 19 | 12 | AES-GCM nonce, random |
| 31 | n + 16 | AES-256-GCM ciphertext and 16-byte tag |

- Key: `Argon2id(password, salt, memory, passes, parallelism 1, 32 bytes)`. The password is
  normalised to Unicode NFC and encoded as UTF-8. The parameters equal the "Standard" level
  of Vault Semplice password vaults.
- Additional authenticated data: bytes 0 to 30 (version, parameters, salt, nonce), so none of
  them can be changed without the decryption failing.
- Plaintext: the content as UTF-8, followed by zero bytes up to the next multiple of 16 (at
  least one zero byte). Readers verify canonical padding length, a nonempty UTF-8 body, no embedded zero bytes and the 2000-byte reading limit, then remove the trailing zero bytes. The content itself must not
  contain a zero byte. Maximum content: the apps create codes of up to
  500 bytes, which phones scan easily; QR Art Studio creates up to 2000. Every reader must accept 2000.
- Writers require at least 10 UTF-16 code units after NFC normalization. Existing codes are not subject to the creation minimum.

## Showing the content

Every app shows the decrypted content the same way:

- `http://` or `https://` URL without spaces or embedded user credentials: show the host name in large type and the full
  address, warn when it is not HTTPS, and open it only when the person asks. The password says
  who may read the link; it does not say the site is safe.
- Text starting with `WIFI:` (the format phone cameras understand,
  `WIFI:S:<name>;T:<WPA|WEP|nopass>;P:<password>;;` with `\` escapes): show network name,
  password and security.
- Anything else: plain text, never interpreted as HTML.

## Errors

| Code | Meaning |
|---|---|
| `not_vault_qr` | no `VQR1.` code in the input |
| `damaged` | the code is cut short or not valid base64url |
| `unsupported` | another version, or parameters outside the accepted ranges |
| `wrong_password` | the tag does not verify: wrong password or a changed code |

## Limits

The QR code can be copied by anyone who sees it, and the password can then be guessed offline
for as long as the attacker wants. Argon2id makes each guess slow, but only a long password
(a phrase of four or more words) keeps the content safe. Send the password separately from the
QR code.

Test vectors: `tests/vectors/vault-qr.json`. Engine: `core/vault-qr.mjs`.

Reference parser bounds: 512 bytes padded plaintext, 559 bytes total binary,
at most 746 unpadded Base64url characters and 64 KiB of input text. Reject
invalid encoded lengths before starting Argon2id. Userinfo URLs are displayed
as text, and numeric QR SVG rendering parameters are validated; neither
authentication nor successful classification implies that a link is safe.
