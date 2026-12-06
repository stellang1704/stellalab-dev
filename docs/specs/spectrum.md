# Pillar 01: Spectrum

Status: accepted. Supersedes `time-of-day-lightmap-interpolation.md` (Lightspace) and issues #1 to #6 and #24. See `docs/adr/0001-replace-lightspace-with-spectrum.md` and `GLOSSARY.md` for terms.

## Goal

A route `/spectrum` that measures how far three-number (RGB) rendering is from spectral rendering under real light sources, with every number checked against an independent reference. It matches the shape of Pillars 02 and 03: a pure math module, Node tests, a negative control, and a Three.js route.

## Scope (v1)

- Route `/spectrum`, nav label SPECTRUM, no redirect from the old route.
- Math module in `src/math/`, hand-written JS: CIE 1931 2° observer, band integration, XYZ to linear sRGB, Bradford adaptation to D65 (Adapted mode) and no adaptation (Unadapted mode), CIEDE2000, Equal luminance scaling.
- Render grid over 380 to 780 nm with N in {4, 8, 16, 20, 40}; reference grid 5 nm over the same range. Raw CIE/CVRL CSV data committed.
- Light sources: A, D50, D65, F2, F11, LED-B3, LED-RGB1, plus the Daylight path.
- Measured materials: ColorChecker 24 (Ohta dataset primary, BabelColor average as a sensitivity check). Upsampled materials: Jakob-Hanika sigmoid-polynomial reflectance via a 64^3 LUT in the shader, RGB textures.
- Still life scene (`docs/specs` Q17): glazed ceramic, linen, citrus, glass bottle with liquid, brass object, two metamer cloths, ColorChecker chart. Budget under 150k triangles, at most 12 materials, textures baked to sRGB PNG inside the sRGB gamut. Built by scripts in `tools/blender/` run through Blender MCP; the scripts are the source of the `.blend`.
- Metamer cloth: the ColorChecker blue patch, headline source LED-RGB1, secondary source A.
- Verification layers V0 to V4, each with an independent reference and a numeric pass criterion. Offline reference: `colour-science` 0.4.7 on Python 3.13 (uv, pinned requirements, venv not committed) generating `data/reference.json`.
- Hypotheses are written as question, then the G0 spike result, then V4 confirmation, and labelled exploratory.
- Each hard concept gets an "explain in 1 minute" box.
- `scripts/verify-math.mjs`: the P01 block is replaced by Spectrum checks (matrix inverse, Planck and D-series, CIEDE2000 against the Sharma test data, V0 and V1a against `data/reference.json`). `reference.json` is generated ahead of time so Node needs no Python. The P02 and P03 blocks stay. The `verify-3d-math` skill is updated to match.

## Out of scope (v2+)

XR, CRI, and any remaining Lightspace work (horizon, golden/night keyframes, bake).

## Key decisions

- Content quality and parity with Pillars 02 and 03 over schedule.
- Lightspace stays live on `main` until one final PR swaps the route, claims and archive.
- The penthouse is archived to the private repo before anything is deleted; this is the first ticket.
- Hand-written JS colorimetry; libraries are used only offline as the second implementation.

## Acceptance criteria

1. `node scripts/verify-math.mjs` passes: V0 and V1a match `reference.json` within the tolerances fixed in the V-layer tickets, and CIEDE2000 matches the Sharma data.
2. Under LED-RGB1 the two metamer cloths differ on the spectral path while the RGB baseline renders them the same (negative control); numbers are consistent with the G0 spike.
3. Colour error versus N is reported for every N in the lattice, in Adapted and Unadapted mode.
4. `/spectrum` renders with no WebGL or console errors; GLB and textures are within the stated budget.
5. After the swap PR, CV, About, Home, README and the Master Plan make no claim about Lightspace, and its code, tests and `verify-math` P01 block are gone.

## Delivery

One GitHub issue per ticket on `stellang1704/stellalab-dev`, one PR each, squash merge with evidence. Tickets are created next and then work stops until explicitly started.

## Open checks

- Licence terms of the Ohta and ColorChecker data files.
