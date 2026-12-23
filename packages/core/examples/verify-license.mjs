// Checks the commercial license key offline, for example when your product starts.
// The check never connects to the network: put the key in your configuration.
// Run: node examples/verify-license.mjs "VSL1...."
import { verifyLicense } from '@vaultsemplice/core';

const key = process.argv[2] || process.env.VAULT_SEMPLICE_LICENSE;
if (!key) {
  console.error('Usage: node examples/verify-license.mjs "<license key>"  (or set VAULT_SEMPLICE_LICENSE)');
  process.exit(1);
}

const result = await verifyLicense(key);
if (result.valid) {
  const l = result.license;
  console.log(`valid license ${l.id} for ${l.licensee} (${l.plan}), until ${l.end}, products: ${l.products.join(', ')}`);
} else {
  console.log(`not valid: ${result.reason}`); // format, unknown_key, signature, expired, not_yet
  process.exitCode = 2;
}
