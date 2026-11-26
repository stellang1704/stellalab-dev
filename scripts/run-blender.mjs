import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';

const CANDIDATES = [
  process.env.BLENDER_BIN,
  'C:\\Program Files\\Blender Foundation\\Blender 5.2\\blender.exe',
  'C:\\Program Files\\Blender Foundation\\Blender 5.1\\blender.exe',
  'blender',
].filter(Boolean);

const bin = CANDIDATES.find((p) => p === 'blender' || existsSync(p));
if (!bin) {
  console.error('[run-blender] Blender executable not found. Set BLENDER_BIN or install Blender 5.x.');
  process.exit(1);
}

const scriptPath = process.argv[2];
if (!scriptPath) {
  console.error('Usage: node scripts/run-blender.mjs <script.py>');
  process.exit(1);
}

const res = spawnSync(bin, ['--background', '--python-exit-code', '1', '--python', scriptPath], {
  stdio: 'inherit',
});
if (res.error) {
  console.error(`[run-blender] Failed to launch ${bin}:`, res.error.message);
  process.exit(1);
}
process.exit(res.status ?? 1);
