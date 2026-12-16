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
