// Checks the commercial license key offline, for example when your product starts.
// The check never connects to the network: put the key in your configuration.
// Run: set VAULT_SEMPLICE_LICENSE, then run node examples/verify-license.mjs
import { verifyLicense } from '@vaultsemplice/core';

const key = process.env.VAULT_SEMPLICE_LICENSE;
if (!key) {
  console.error('Usage: set VAULT_SEMPLICE_LICENSE in a private environment, then run the example');
  process.exit(1);
}

const result = await verifyLicense(key);
if (result.valid) {
  const l = result.license;
  console.log(`valid license (${l.plan}), until ${l.end}`);
} else {
  console.log(`not valid: ${result.reason}`); // format, unknown_key, signature, expired, not_yet
  process.exitCode = 2;
}
