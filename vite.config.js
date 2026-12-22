import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig } from 'vite';

// A deploy that only changes files in public/ (a re-exported .glb, an AO map) keeps the hashed entry script, so the freshness check
// also compares this stamp: a hash over every public/ file's path, size and mtime, written into index.html at build time.
function publicStamp(dir = 'public') {
  const hash = createHash('sha1');
  const walk = (d) => readdirSync(d, { withFileTypes: true }).forEach((e) => {
    const full = join(d, e.name);
    if (e.isDirectory()) return walk(full);
    const { size, mtimeMs } = statSync(full);
    hash.update(`${full}:${size}:${Math.round(mtimeMs)}`);
  });
  walk(dir);
  return hash.digest('hex').slice(0, 12);
}

const assetStamp = () => ({
  name: 'asset-stamp',
  transformIndexHtml: (html) => html.replace('</head>', `<meta name="asset-stamp" content="${publicStamp()}" />
  </head>`),
});

// Printed in the PDF report so that its numbers can be traced to a revision.
function commitHash() {
  try {
    return execSync('git rev-parse --short HEAD').toString().trim();
  } catch {
    return 'unknown';
  }
}

// 3D binary formats served as static assets (never inlined as base64).
const ASSET_3D = /\.(glb|gltf|hdr|exr|ktx2|bin)$/i;

export default defineConfig({
  plugins: [assetStamp()],
  define: { __COMMIT__: JSON.stringify(commitHash()) },
  // Treat 3D formats as assets so `import url from './scene.glb?url'` works and they get hashed.
  assetsInclude: ['**/*.glb', '**/*.gltf', '**/*.hdr', '**/*.exr', '**/*.ktx2', '**/*.bin'],
  // Files in public/ (models, CV, favicon) are copied verbatim to dist/.
  publicDir: 'public',
  appType: 'spa', // dev/preview server falls back to index.html for all 5 routes
  server: {
    port: 5173,
    strictPort: false,
    watch: {
      // Prevent Windows EBUSY file-lock errors on agent tooling & markdown docs.
      ignored: ['**/.agents/**', '**/.claude/**', '**/.scratch/**', '**/docs/**'],
    },
  },
  preview: {
    port: 4173,
  },
  build: {
    target: 'es2022',
    outDir: 'dist',
    sourcemap: true,
    chunkSizeWarningLimit: 1200,
    // Never inline 3D binaries; keep default 4 KB limit for everything else.
    assetsInlineLimit: (filePath) => (ASSET_3D.test(filePath) ? false : undefined),
  },
});
