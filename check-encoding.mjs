import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../src/', import.meta.url));
const bad = [];
function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const file = join(dir, entry.name);
    if (entry.isDirectory()) { walk(file); continue; }
    if (!/\.(tsx?|css)$/.test(file)) continue;
    const source = new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(file));
    if (/\uFFFD|\u00c3[\u0080-\u00bf]|\u00e1[\u00ba\u00bb]|\u00e2\u20ac/.test(source) || /\\u[0-9a-f]{4}/i.test(source)) bad.push(file);
  }
}
walk(root);
if (bad.length) { console.error('Invalid text encoding or Unicode escapes:\n' + bad.join('\n')); process.exit(1); }
console.log('UTF-8 check passed.');
