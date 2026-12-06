---
status: accepted
---

# Spectrum as Pillar 01

Pillar 01 began as an architectural-lighting study built on baked lightmaps. It was reshaped into Spectrum (route `/spectrum`): a measured comparison of RGB and spectral rendering under real light sources, with independent verification layers V0 to V4. The reason is parity with Pillars 02 and 03, which each pair a pure math module and Node tests with an independent reference and a negative control. Spectrum fits that shape; the earlier direction did not produce a comparable, independently checkable result.

## Considered Options

- **Continue the lightmap approach:** rejected; the remaining work (baked lightmap sets, texture compression, a two-texture blend) adds visual fidelity but no new measurable claim.
- **Keep both:** rejected; a fourth technical pillar dilutes the set.

## Consequences

- The earlier pillar's route, modules, tests, GLB assets, specification and tickets are retired; its sources are kept outside this repository.
- The Blender kit scripts (bevel, gates, texture helpers) are reused for the Spectrum still-life scene.
- The offline reference pipeline needs Python 3.13, because `colour-science` 0.4.7 does not support Python 3.15.
- CV, About, Home and README describe only what is built.
