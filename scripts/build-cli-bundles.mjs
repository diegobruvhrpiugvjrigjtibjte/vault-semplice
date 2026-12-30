/** Build the distributed CommonJS bundles from the pinned npm dependency tree. */
import { build } from 'esbuild';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root = fileURLToPath(new URL('../', import.meta.url));
const check = process.argv.includes('--check');
const targets = [
  ['core/vault-engine.mjs', 'cli/src/engine.cjs'],
  ['core/vault-qr.mjs', 'cli/src/vaultqr.cjs'],
];
const outputs = [];
for (const [source, dest] of targets) {
  const built = await build({
    absWorkingDir: root, entryPoints: [source], bundle: true,
    platform: 'node', format: 'cjs', target: 'node22', write: false,
    legalComments: 'inline', logLevel: 'warning',
    banner: { js: "'use strict';" },
  });
  outputs.push([dest, built.outputFiles[0].contents]);
}
for (const [dest, bytes] of outputs) {
  if (check) {
    if (!Buffer.from(bytes).equals(await readFile(path.join(root, dest)))) {
      console.error('Outdated bundle:', dest);
      process.exitCode = 1;
    }
  } else await writeFile(path.join(root, dest), bytes);
}
