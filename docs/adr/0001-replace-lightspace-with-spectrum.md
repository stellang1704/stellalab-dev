---
status: accepted
---

# Replace Lightspace with Spectrum as Pillar 01

Pillar 01 "Hybrid Architectural Lighting" (Lightspace) never delivered its stated baked-GI blending or held-out benchmark (the only mention of a benchmark in `src/` is the About page text), and its penthouse asset was a multi-week model with no verifiable output. We replace it entirely with Spectrum (route `/spectrum`): a measured comparison of RGB and spectral rendering, with independent verification layers V0 to V4. The choice was made on content quality and parity with Pillars 02 and 03 (a pure math module with tests, an independent reference, a negative control), not on schedule.

## Considered Options

- **Finish Lightspace:** rejected; its remaining work (24 baked lightmaps, KTX2, two-texture blend, benchmark) produces visuals but no new measurable claim, unlike Pillars 02 and 03.
- **Keep both:** rejected; a fourth technical pillar dilutes the set, and Lightspace's public claims already exceed what exists.

## Consequences

- Lightspace code, tests, `verify-math` P01 checks, the time-of-day spec and issues #1 to #6 and #24 are removed or closed as superseded in a single late change; Lightspace stays live until Spectrum is ready to swap in.
- The penthouse sources (`assets_src/`, `bake_sources/`, Blender scripts) are archived privately and never committed; the Blender kit scripts are reused for the still life.
- The offline pipeline needs Python 3.13, because `colour-science` 0.4.7 does not support Python 3.15.
- CV, About, Home, README and the Master Plan documents must be updated together with the route swap.
