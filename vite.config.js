import { defineConfig } from 'vite';

// 3D binary formats served as static assets (never inlined as base64).
const ASSET_3D = /\.(glb|gltf|hdr|exr|ktx2|bin)$/i;

export default defineConfig({
  // Treat 3D formats as assets so `import url from './scene.glb?url'` works and they get hashed.
  assetsInclude: ['**/*.glb', '**/*.gltf', '**/*.hdr', '**/*.exr', '**/*.ktx2', '**/*.bin'],
  // Files in public/ (draco decoders, large models) are copied verbatim to dist/.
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
