# Security

## Reporting a problem

Write to **info@vaultsemplice.com** with the subject "Security". Please do not open a public issue.

Useful things to include: what an attacker could do, the steps or a small program that shows it, the version or commit, and the operating system or browser. Do not send real files or passwords: create sample vaults instead.

## In scope

- creation and opening of `.vault` files (`core/`, `cli/`)
- key derivation, key files, authenticated metadata
- reading of malformed files, extraction of archives

## Known limits

They are listed in the [README](README.md#limits): version 1 metadata, expiry and opening limits checked by the program, visible details in files older than format 4, offline guessing of weak passwords.


## Release and compatibility checks

The current binary format and the legacy JSON formats have different security properties. A legacy file without authenticated metadata is not made authenticated merely by opening it in the latest program. Re-encrypt important legacy files in the current format.

The CLI bundles must be rebuilt from the pinned dependencies: `npm ci && npm run build:cli`. CI checks the committed bundle bytes. Release archives should have an independently authenticated checksum or digital signature; a SHA-256 file from the same origin alone is not publisher authentication.

A successful static review and local test suite are not an independent cryptographic certification. Native ports, production web deployment, release packaging, signing and OS-specific behavior need their own verification.
