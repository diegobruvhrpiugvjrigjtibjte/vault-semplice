// Types of @vaultsemplice/core. The engine works on bytes (Uint8Array) and runs in Node 20.19+,
// modern browsers, Deno, Bun and Cloudflare Workers (Web Crypto).

export type Bytes = Uint8Array | ArrayBuffer;
export type SecurityLevel = 'standard' | 'alta' | 'massima';

export declare const ENGINE_VERSION: string;
export declare const MAX_FILE: number;
export declare const MIN_NEW_PASSWORD: number;
export declare const MAX_SEALED_PAYLOAD: number;
export declare const MAX_SEALED_CONTAINER: number;
export declare const ALG_HYBRID: 'ML-KEM-1024+X25519';
export declare const ALG_MLKEM768: 'ML-KEM-768';
export declare const DEFAULT_LEVEL: SecurityLevel;
export declare const SECURITY_LEVELS: Readonly<Record<SecurityLevel, { memorySize: number; iterations: number; parallelism: number }>>;

/** Error with a stable `code`: auth, unlock, weakPassword, tooLarge, keyMismatch, unsupported, expired, maxOpens, invalid, ... */
export declare class VaultError extends Error {
  code: string;
}

export interface FileInfo {
  /** File name stored inside the vault (never readable from outside). */
  name?: string;
  /** MIME type stored inside the vault. */
  type?: string;
  lastModified?: number;
}

export interface PasswordVaultOptions {
  /** Argon2id strength: standard (3 passes), alta (6), massima (10); always 64 MiB. */
  securityLevel?: SecurityLevel;
  /** @deprecated Use securityLevel instead. */
  level?: SecurityLevel;
  /** Optional expiry (ISO date) and open limit, checked when the vault is opened. */
  expiresAt?: string;
  maxOpens?: number;
}

export interface OpenedVault {
  bytes: Uint8Array;
  meta: { fileName?: string; mimeType?: string; size?: number; createdAt?: string; [k: string]: unknown };
  version: number;
  kind: string;
  /** Set after cryptographic verification for post-quantum containers. */
  headerAuthenticated?: boolean;
}

/** Creates a format 4 password vault (Argon2id + AES-256-GCM). Returns the bytes of the .vault file. */
export declare function encryptPasswordVault(bytes: Bytes, file: FileInfo, password: string, options?: PasswordVaultOptions): Promise<Uint8Array>;
export declare function encryptPasswordVaultWithMeta(bytes: Bytes, file: FileInfo, password: string, options?: PasswordVaultOptions): Promise<{ vault: Uint8Array; meta: object }>;
/** Opens a password vault of any version (1 to 4). Throws VaultError code "auth" for a wrong password. */
export declare function decryptPasswordVault(vault: Bytes | string, password: string, options?: { usedOpens?: number; usedOpensById?: Record<string, number>; now?: Date | number }): Promise<OpenedVault>;

export interface KeyFiles {
  /** Text of the public key file: share it with whoever must send you files. */
  publicKeyText: string;
  /** Text of the private key file, protected by the password (Argon2id). */
  privateKeyText: string;
  keyId: string;
  algorithm: string;
}
/** Creates a hybrid ML-KEM-1024 + X25519 key pair, with the private key protected by `password`. */
export declare function createKeyFiles(password: string, algorithm?: string): Promise<KeyFiles>;
/** Encrypts for a public key file: only the matching private key file and its password open it. */
export declare function encryptForPublicKey(bytes: Bytes, metadata: { fileName?: string; mimeType?: string }, publicKeyText: string): Promise<Uint8Array>;
/** Opens a post-quantum vault with the private key file and its password. */
export declare function openPostQuantum(vault: Bytes, privateKeyText: string, password: string, options?: { allowLegacyPasswordForms?: boolean }): Promise<{ bytes: Uint8Array; meta: { fileName?: string; mimeType?: string; [k: string]: unknown }; version: number; headerAuthenticated: boolean }>;
export declare function isPostQuantumVault(bytes: Bytes): boolean;

/** Core Lock: many layers of encryption, opened only with the recovery document and its password. */
export declare function coreLockEncrypt(bytes: Bytes, meta: { fileName?: string; mimeType?: string }, recoveryPassword: string, options?: { layerCount?: number; onProgress?: (percent: number) => void }): Promise<{ container: Uint8Array; recap: string; layerCount: number; containerId: string }>;
export declare function coreLockDecrypt(container: Bytes, recapText: string, recoveryPassword: string, options?: { onProgress?: (percent: number) => void; allowLegacyPasswordForms?: boolean }): Promise<{ bytes: Uint8Array; fileName: string; mimeType: string; meta: object; version: number }>;
export declare function isCoreLockVault(bytes: Bytes): boolean;

export type VaultKind = 'password' | 'legacy-text' | 'post-quantum' | 'core-lock' | 'public-key' | 'private-key' | 'core-recap' | 'unknown';
/** Recognises any Vault Semplice file from its bytes, without a password. */
export declare function detect(bytes: Bytes): { kind: VaultKind; version: number };
/** One entry point to open anything: password, post-quantum or Core Lock. */
export declare function openAny(bytes: Bytes, secrets: { password?: string; privateKeyText?: string; keyPassword?: string; recapText?: string; recapPassword?: string; allowLegacyPasswordForms?: boolean; usedOpens?: number; usedOpensById?: Record<string, number>; now?: Date | number; onProgress?: (percent: number) => void }): Promise<OpenedVault & { fileName: string; mimeType: string }>;

/** Fills the arrays with zeros (passwords and keys you no longer need). */
export declare function wipe(...arrays: Array<Uint8Array | null | undefined>): void;

/** Vault QR: QR codes whose content opens only with a password. */
export declare namespace VaultQr {
  const PREFIX: 'VQR1.';
  const MAX_BYTES: number;
  const MAX_CODE_BYTES: number;
  const MIN_PASSWORD: number;
  class VaultQrError extends Error { code: string }
  /** Encrypts a link, text or Wi-Fi string; returns the code "VQR1.<data>". */
  function seal(content: string, password: string): Promise<string>;
  /** Opens a code, a link or a .vaultqr file. Throws VaultQrError: not_vault_qr, damaged, unsupported, wrong_password. */
  function open(input: string, password: string): Promise<string>;
  /** https://vaultsemplice.com/qr#VQR1... (opens in the apps and on the website). */
  function link(code: string): string;
  /** SVG of a QR code for any text. */
  function qrSvg(text: string, options?: { moduleSize?: number; margin?: number }): string;
  function wifiText(ssid: string, password: string, security?: string): string;
}

export interface LicensePayload {
  v: 1;
  kid: string;
  id: string;
  licensee: string;
  country: string;
  plan: 'small' | 'business' | 'enterprise';
  products: string[];
  seats?: string;
  /** YYYY-MM-DD */
  start: string;
  /** YYYY-MM-DD */
  end: string;
  issued: string;
}
export interface LicenseCheck {
  valid: boolean;
  reason: 'ok' | 'format' | 'unknown_key' | 'signature' | 'expired' | 'not_yet';
  license?: LicensePayload;
  expired?: boolean;
  notYet?: boolean;
}
export declare const LICENSE_PUBLIC_KEYS: ReadonlyArray<{ kid: string; x: string; alg: 'Ed25519' }>;
/** Checks a commercial license key offline (Ed25519 signature and dates). Never connects to the network. */
export declare function verifyLicense(key: string, options?: { publicKeys?: Array<{ kid: string; x: string }>; today?: string }): Promise<LicenseCheck>;
export declare function normalizeLicenseKey(key: string): string;

export declare const PACKAGE_INFO: Readonly<{ name: string; version: string; format: number; license: string }>;
