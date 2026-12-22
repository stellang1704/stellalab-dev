# STELLALAB.DEV

**Interactive 3D · Real-Time Graphics · Computational Imaging · Spatial Computing**  
The personal technical R&D lab and portfolio of Stella Nguyen ([@stellang1704](https://github.com/stellang1704)), 3D/CG generalist.

Live site: [stellalab.dev](https://stellalab.dev)  
Repository: [github.com/stellang1704/stellalab-dev](https://github.com/stellang1704/stellalab-dev)

---

## Overview

STELLALAB.DEV showcases the convergence of spatial design, real-time rendering architecture, computational imaging, and interactive graphics systems. Each project is engineered with mathematical rigor, custom shaders, and transparent numerical validation. They were built with AI coding assistants; I defined the problems, directed the design and reviewed the results against numerical checks.


| No. | Project | Domain | Core Technical Highlights |
| :--- | :--- | :--- | :--- |
| **01** | **RGB vs Spectral Evaluation** | Spectrum | RGB baseline versus spectral path on the 24 measured ColorChecker materials under seven tabulated light sources (A, D50, D65, F2, F11, LED-B3, LED-RGB1) plus a CIE daylight model with a color-temperature slider, band-integrated CIE 1931 colorimetry with linear Bradford matrix adaptation, CIEDE2000 color error, a designed near-metamer pair through a Jakob-Hanika reflectance LUT, a 3D still life with a split view, D65 comparison and ΔE00 heatmap, and V0-V4 in-page verification (one independent `colour-science` cross-check, V1a; internal band-convergence, baseline and round-trip checks) |
| **02** | **Drone Spatial Scanning & Reconstruction** | Spatial Imaging | Real-time `FloatType` depth pass ($D(u,v) = -z_{\text{view}}$), 4-sector matte maquette dioramas, live 2D Z-depth sensor feed, OpenGL pixel-center (`+0.5`) back-projection ($-Z$ fwd, $+Y$ up) with preallocated scan buffers, and `FloatType` calibration-plane invertibility ($4.0 \times 3.0\text{ m}$ at $0^\circ / 30^\circ$) RMSE / $\Delta X \cdot \Delta Y$ verification |
| **03** | **Articulated Robotic Arm** | Robotic Arm | Studio-lit 4-DOF arm visualizer on a workbench with a 0.10 m grid: self-defined geometry, Float64 $4 \times 4$ FK chain ($T_0^n$) & closed-form 4-DOF positional IK, cross-checked against analytic poses and a Three.js implementation consistency check; collision-checked motion chosen from fixed candidate paths between draggable stations, cutaway view with kinematic skeleton, trajectory trail overlay, and click-to-inspect horizontal reach & nominal static-moment HUD |
| **04** | **CGI & LookDev Portfolio** | CGI Portfolio · Archviz · Mixed-Reality | Curated 6-project production archive (`Core Axis` game environments, `The Glass Horizon` interior archviz, `Echoes of Nature` exterior archviz, `Synthetic Visions` commercial TVCs, `Between Worlds` mixed-reality VFX, and `Beneath the Surface` real-time asset breakdown) with YouTube reels & horizontal lightbox gallery |

---

## Technical Architecture

- **Core Engine:** Three.js (WebGL 2.0) with GSAP for camera transitions and kinematic interpolation.
- **Rendering & Radiometric Pipeline:**
  - Calculations strictly evaluated in **Linear sRGB** (`ColorManagement.enabled = true`).
  - Output display: `outputColorSpace = SRGBColorSpace` with `ACESFilmicToneMapping`.
  - All radiometric and depth readbacks use `WebGLRenderTarget` with `FloatType` in linear space prior to tone mapping.
- **Asset Pipeline:** Draco compressed meshes (the decoder bundled with Three.js ships with the build, so no CDN is involved).
- **Architecture:** Zero-framework Single Page Application (SPA) built with native ES Modules, History API routing, and a unified WebGL scene lifecycle manager.
- **Deployment:** Fully configured for high-performance SPA hosting on Vercel with deep link rewrites and immutable asset caching (`vercel.json`).

---

## Repository Structure

```text
├── index.html                   # Entry HTML canvas and navigation header
├── vercel.json                  # SPA fallback rewrites & asset caching headers
├── vite.config.js               # Vite build configuration (3D assets)
├── package.json                 # Project dependencies & verification scripts
├── public/
│   ├── images/cgi/              # Curated CGI gallery drop-zone per project slug
│   ├── models/                  # Draco-compressed .glb 3D assets (spectrum, spatial, robotic)
│   ├── Stella-Nguyen-CV.pdf     # Downloadable CV linked from hero CTA
│   └── favicon.svg              # Vector brand favicon
├── scripts/
│   ├── measure-load.mjs         # First-load transfer and time-to-ready per route
│   ├── run-blender.mjs          # Headless Blender runner for asset build/export
│   └── verify-math.mjs          # Numerical checks behind `npm run verify:math`
├── tools/
│   ├── blender/                 # Parametric bpy builders & GLB exporters (01–03) + _common.py
│   ├── spectrum/                # Offline generators for the spectral reference data
│   └── optimize_glb_textures.py # Per-texture WebP pass run after the GLB exports
└── src/
    ├── main.js                  # Application entry point
    ├── styles.css               # Global theme & typography styles
    ├── core/
    │   ├── assets.js            # GLB loading with retry and the retry banner
    │   ├── backToTop.js         # Responsive floating & bottom-safe back-to-top helper
    │   ├── compass.js           # WASD compass and touch virtual joystick
    │   ├── freshness.js         # Reloads tabs still running an older deployment
    │   ├── heldKeys.js          # Held-key tracking that releases on focus loss
    │   ├── hudShell.js          # HUD shell layout and viewport framing
    │   ├── LoaderController.js  # Boot choreography & debounced route task tracking
    │   ├── loaderFormatters.js  # Preloader status & HUD progress formatters
    │   ├── notFoundView.js      # Shared 404 and route-error markup
    │   ├── paperKit.js          # Figures, tables, equations and charts for the written reports
    │   ├── report.js            # "Download report (PDF)" page built from the live HUD
    │   ├── routeManifest.js     # Route metadata, titles and nav labels
    │   ├── Router.js            # History API SPA router with GSAP transitions
    │   ├── SceneManager.js      # Shared WebGLRenderer lifecycle, DPR sync & loop
    │   ├── telemetry.js         # In-browser WebGL and numerical telemetry collector
    │   ├── theme.js             # Light/dark theme state, persistence & view transitions
    │   ├── tooltips.js          # Global tooltips and touch long-press
    │   ├── ui.js                # Reusable case-study layout & collapsible HUD helpers
    │   └── viewport.js          # Capped DPR & rect-relative NDC pointer helpers
    ├── three/                   # Shared Three.js helpers: GLTF/Draco loader, floor grid, surface maps
    ├── data/                    # Structured portfolio catalogs
    │   └── cgiProjects.js       # 6 CGI & LookDev case studies (Game, Archviz, Commercial, Mixed-Reality, Real-Time Assets)
    ├── math/                    # Pure-JS mathematical engines (Node & browser verified)
    │   ├── mat4.js              # 4x4 column-major matrix transforms (Float64Array)
    │   ├── roboticArmFK.js      # Forward kinematics chain & Euclidean error evaluation
    │   ├── spectral.js          # CIE 1931 colorimetry on the 5 nm grid and N bands, sRGB, Equal luminance
    │   ├── colorimetry.js       # Light sources, daylight path, Bradford adaptation, Lab, CIEDE2000
    │   ├── jakob.js             # Jakob-Hanika reflectance LUT lookup
    │   ├── colorCheckerData.js  # Generated ColorChecker N Ohta spectra
    │   └── spatialImagingMath.js# Camera intrinsics, back-projection, calibration metrics
    └── routes/                  # One entry per route; 3D routes keep their modules in a folder
        ├── spectrum/            # Pillar 01 modules (model, scene, markup, report)
        ├── spatial/             # Pillar 02 modules (drone rig, depth scanner, dioramas, flight, report, ...)
        ├── robotic/             # Pillar 03 modules (arm, stations, motion, pointer, inspector, report, ...)
        ├── HomeRoute.js         # / (Overview & project index)
        ├── SpectrumRoute.js     # /spectrum (01 · Spectrum)
        ├── SpatialImagingRoute.js # /spatial-imaging (02 · Spatial Imaging)
        ├── RoboticArmRoute.js   # /robotic-arm (03 · Robotic Kinematics)
        ├── CgiRoute.js          # /cgi (04 · CGI & LookDev Portfolio)
        ├── CgiDetailRoute.js    # /cgi/:slug (04 · Case Study, YouTube Reel & Lightbox Gallery)
        ├── AboutRoute.js        # /about (Profile, skills, experience & education)
        └── NotFoundRoute.js     # 404 fallback route
```

---

## Getting Started

### Prerequisites

- Node.js 20.19+ or 22.12+ (CI uses 24)
- npm
- Only for re-exporting 3D assets: Blender, and Python with Pillow for the texture pass

### Installation & Setup

```bash
# Clone the repository
git clone https://github.com/stellang1704/stellalab-dev.git
cd stellalab-dev

# Install dependencies
npm install
```

### Local Development

Start the development server with Hot Module Replacement (HMR):

```bash
npm run dev
```

Open `http://localhost:5173` in your browser.

### Automated Tests & Math Verification

Run unit tests (router, loader, viewport, theme, input, catalog, and the pillar math) and verify the numerical models across the three pillars (Spectrum: ColorChecker color error, chromaticity, band convergence and the RGB-baseline negative control; point-to-plane calibration plane RMSE, lateral spans $\Delta X / \Delta Y$, and forward kinematics error $\|P_{\text{FK}} - P_{\text{three}}\|_2$):

```bash
npm test
npm run verify:math
```

Both run in GitHub Actions on every push to `main` and on pull requests, together with the production build.

### Production Build

```bash
npm run build
npm run preview
```

### Spectrum Reference Data

The spectral math in `src/math/spectral.js` is checked against `data/reference.json`, generated offline with `colour-science` (Python 3.13):

```bash
uv venv --python 3.13 tools/spectrum/.venv
uv pip install --python tools/spectrum/.venv/Scripts/python.exe -r tools/spectrum/requirements.txt
tools/spectrum/.venv/Scripts/python.exe tools/spectrum/generate_reference.py
```

The CIE 1931 observer data (`data/cie/ciexyz31_1.csv`) comes from CVRL (http://cvrl.ioo.ucl.ac.uk); `d65_5nm.csv`, `illuminants_5nm.csv` (A, D50, F2, F11, LED-B3, LED-RGB1) and `d_series_s.csv` (S0, S1, S2) are the CIE tables as shipped in colour-science 0.4.7. Run `generate_colorchecker.py` after it. The Jakob-Hanika LUT (`data/spectrum/jakob_srgb.bin`, size 32, about 40 minutes to generate) comes from `generate_lut.py`. ColorChecker spectra: Ohta (1997) via colour-science; the BabelColor average (credit: BabelColor ColorChecker data, Copyright 2004-2012 Danny Pascale, used with permission by colour-science) is used only for a sensitivity check and is not committed. Node tests need no Python.

---

## License & Credits

Designed and engineered by **Stella Nguyen** ([@stellang1704](https://github.com/stellang1704)).
