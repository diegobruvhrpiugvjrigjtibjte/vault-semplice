// Copies the engine and the license texts into packages/core before `npm pack` / `npm publish`.
// The source of truth stays in core/ and in the root license files: the package only carries copies.
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import packageInfo from '../packages/core/package-info.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = join(root, 'packages', 'core');

// the version written in package-info.mjs must match package.json
const version = JSON.parse(readFileSync(join(pkg, 'package.json'), 'utf8')).version;
if (packageInfo.version !== version) {
  throw new Error(`package-info.mjs does not say version ${version}`);
}
mkdirSync(join(pkg, 'lib'), { recursive: true });
for (const f of ['vault-engine.mjs', 'vault-qr.mjs']) copyFileSync(join(root, 'core', f), join(pkg, 'lib', f));
for (const f of ['LICENSE', 'PERMISSIONS.md', 'COMMERCIAL.md']) copyFileSync(join(root, f), join(pkg, f));
console.log(`packages/core ready (${version})`);
