// Runs an opt-in local Playwright profile with its enable flag set for the child process.
// Usage: node scripts/run-e2e-profile.mjs <branded|low-end> [...playwright args]
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PROFILES = {
  branded: {
    env: { E2E_BRANDED: '1' },
    projects: ['msedge-1366x768', 'msedge-1920x1080', 'chrome-1366x768', 'chrome-1920x1080'],
  },
  'low-end': {
    env: { E2E_LOW_END: '1' },
    projects: ['low-end'],
  },
};

const [profileName, ...args] = process.argv.slice(2);
const profile = PROFILES[profileName];
if (!profile) {
  console.error(`Usage: node scripts/run-e2e-profile.mjs <${Object.keys(PROFILES).join('|')}> [...playwright args]`);
  process.exit(1);
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = path.join(root, 'node_modules', '@playwright', 'test', 'cli.js');
const projectArgs = profile.projects.map((project) => `--project=${project}`);

const result = spawnSync(process.execPath, [cli, 'test', ...projectArgs, ...args], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, ...profile.env },
});
if (result.error) {
  console.error(result.error.message);
  process.exit(1);
}
process.exit(result.status ?? 1);
