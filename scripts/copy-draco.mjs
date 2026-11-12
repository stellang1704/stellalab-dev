// Copies the Three.js Draco decoders into public/draco/ so compressed .glb assets
// load from our own origin on Vercel (no external CDN dependency).
import { cpSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'node_modules', 'three', 'examples', 'jsm', 'libs', 'draco');
const dest = join(root, 'public', 'draco');

if (!existsSync(src)) {
  console.warn('[copy-draco] three is not installed yet, skipping.');
  process.exit(0);
}

mkdirSync(dest, { recursive: true });
cpSync(src, dest, { recursive: true });
console.log(`[copy-draco] copied ${readdirSync(dest).length} entries -> public/draco/`);
