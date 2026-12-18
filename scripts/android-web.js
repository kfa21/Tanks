// Stage the static web app into www/ for Capacitor (bundled Android assets).
// Works with Node or Bun. Run: node scripts/android-web.js
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'www');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const items = ['index.html', 'privacy.html', 'manifest.webmanifest', 'sw.js', 'assets', 'src', '.nojekyll'];
for (const item of items) cpSync(join(root, item), join(out, item), { recursive: true });
console.log(`Staged web assets in www/ (${items.length} items)`);
