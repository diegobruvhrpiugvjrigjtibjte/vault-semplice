// @vaultsemplice/core: the Vault Semplice engine for your own programs.
// Password vaults (Argon2id + AES-256-GCM), hybrid post-quantum vaults (ML-KEM-1024 + X25519),
// Core Lock, Vault QR and the offline check of the commercial license key.
export * from './lib/vault-engine.mjs';
export * as VaultQr from './lib/vault-qr.mjs';
export { verifyLicense, normalizeLicenseKey, LICENSE_PUBLIC_KEYS } from './license.mjs';
export { default as PACKAGE_INFO } from './package-info.mjs';
