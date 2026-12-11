import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { CGI_PROJECTS, getAdjacentCgiProjects } from '../src/data/cgiProjects.js';

const publicFile = (path) => new URL(`../public${path}`, import.meta.url);

test('every gallery entry has an image and every local image exists', () => {
  for (const project of CGI_PROJECTS) {
    const entries = [...project.gallery, ...(project.hero ? [project.hero] : [])];
    assert.ok(project.videoUrl || project.hero, `${project.slug} has nothing for the main viewport`);
    for (const entry of entries) {
      assert.ok(entry.imageUrl, `${project.slug} ${entry.id} has no image`);
      for (const url of [entry.imageUrl, entry.darkImageUrl].filter((u) => u?.startsWith('/'))) {
        assert.ok(existsSync(publicFile(url)), `missing ${url}`);
      }
      // Plain local stills also need the small copy the gallery strip loads.
      if (entry.imageUrl.startsWith('/') && !entry.darkImageUrl && project.gallery.includes(entry)) {
        const thumb = entry.imageUrl.replace(/\/([^/]+)$/, '/thumbs/$1');
        assert.ok(existsSync(publicFile(thumb)), `missing ${thumb}`);
      }
    }
  }
});

test('the asset budget figures match the shipped model files', () => {
  const assets = CGI_PROJECTS.flatMap((p) => p.assets ?? []);
  assert.ok(assets.length > 0);
  const exporter = readFileSync(new URL('../tools/blender/export_spatial_glb.py', import.meta.url), 'utf8');
  for (const asset of assets) {
    const file = readFileSync(publicFile(asset.file));
    // GLB layout: 12-byte header, then the JSON chunk (length, type, data).
    const gltf = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString('utf8'));
    const primitives = gltf.nodes.filter((n) => n.mesh !== undefined).flatMap((n) => gltf.meshes[n.mesh].primitives);
    const triangles = primitives.reduce((sum, p) => sum + gltf.accessors[p.indices].count / 3, 0);
    assert.deepEqual(
      { triangles: asset.triangles, drawCalls: asset.drawCalls, sizeKB: asset.sizeKB },
      { triangles, drawCalls: primitives.length, sizeKB: Math.round(statSync(publicFile(asset.file)).size / 1024) },
      asset.file,
    );
    // Detail-first assets (no numeric budget) are listed with their measured figures only.
    if (!asset.budget) continue;
    assert.ok(triangles <= asset.budget, `${asset.file} is over its triangle budget`);
    assert.match(exporter, new RegExp(`max_tris=${asset.budget}`), `${asset.file}: the export script has no ${asset.budget} budget`);
  }
});

test('previous and next projects follow catalog order and stop at both ends', () => {
  const first = CGI_PROJECTS[0];
  const last = CGI_PROJECTS.at(-1);
  assert.deepEqual(getAdjacentCgiProjects(first.slug), { prev: undefined, next: CGI_PROJECTS[1] });
  assert.deepEqual(getAdjacentCgiProjects(last.slug), { prev: CGI_PROJECTS.at(-2), next: undefined });
});

test('the pre-paint slug list in index.html matches the catalog', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const slugs = [...html.match(/var slugs = \[([^\]]*)\]/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(slugs, CGI_PROJECTS.map((p) => p.slug));
});
