# STELLALAB.DEV

**Interactive 3D · Real-Time Graphics · Computational Imaging · Spatial Computing**  
The personal technical R&D lab and portfolio of Stella Nguyen ([@stellang1704](https://github.com/stellang1704)), 3D/CG generalist.

Live site: [stellalab.dev](https://stellalab.dev)  
Repository: [github.com/stellang1704/stellalab-dev](https://github.com/stellang1704/stellalab-dev)

---

## Overview

STELLALAB.DEV showcases the convergence of spatial design, real-time rendering architecture, computational imaging, and interactive graphics systems. Each project is engineered with mathematical rigor, custom shaders, and transparent numerical validation:

| No. | Project | Domain | Core Technical Highlights |
| :--- | :--- | :--- | :--- |
| **01** | **Hybrid Architectural Lighting** | Real-Time Lighting & Spatial Illumination | `uv1` lightmap switching across 4 curated lighting states (`High Noon`, `Natural Daylight`, `Golden Hour`, `Night Gathering`), runtime direct solar irradiance (`PCFSoftShadowMap`) + smooth horizon fade, 3-mode interactive tour (`Cutaway`, `Raycast`, `FPS`) + WebXR `immersive-vr` teleportation, relative illuminance false-color heatmap (visualization proxy, clay override, `aoMap = null`), and linear-space $1/d^2 \cdot \cos\theta$ validation |
| **02** | **Drone Spatial Scanning & Reconstruction** | Computational Imaging & Depth Reconstruction | Real-time `FloatType` depth pass ($D(u,v) = -z_{\text{view}}$), 4-sector matte maquette dioramas, live 2D Z-depth sensor feed, OpenGL pixel-center (`+0.5`) back-projection ($-Z$ fwd, $+Y$ up) with preallocated scan buffers, and `FloatType` calibration-plane invertibility ($4.0 \times 3.0\text{ m}$ at $0^\circ / 30^\circ$) RMSE / $\Delta X \cdot \Delta Y$ verification |
| **03** | **Articulated Robotic Arm** | Forward & Inverse Kinematics | Studio-lit 4-DOF optical breadboard arm visualizer, Float64 $4 \times 4$ FK chain ($T_0^n$) & closed-form 4-DOF positional IK cross-checked against analytic poses & `matrixWorld` ($\|P_{\text{FK}} - P_{\text{three}}\|_2 \le 10^{-9}\text{ m}$), toggleable X-ray ghost-shell view with kinematic skeleton, trajectory trail overlay, and click-to-inspect horizontal reach & nominal static-moment HUD |
| **04** | **CGI & LookDev Portfolio** | CGI Portfolio · Archviz · Mixed-Reality | Curated 6-project production archive (`Core Axis` game environments, `The Glass Horizon` interior archviz, `Echoes of Nature` exterior archviz, `Synthetic Visions` commercial TVCs, `Between Worlds` mixed-reality VFX, and `Prism Synesthesia` spectral LookDev) with YouTube reels & horizontal lightbox gallery |

---

## Technical Architecture

- **Core Engine:** Three.js (WebGL 2.0) with GSAP for camera transitions and kinematic interpolation.
- **Rendering & Radiometric Pipeline:**
  - Calculations strictly evaluated in **Linear sRGB** (`ColorManagement.enabled = true`).
  - Output display: `outputColorSpace = SRGBColorSpace` with `ACESFilmicToneMapping`.
  - All radiometric and depth readbacks use `WebGLRenderTarget` with `FloatType` in linear space prior to tone mapping.
- **Asset Pipeline:** Draco compressed meshes (`DRACOLoader` self-hosted under `/draco/` for standalone, zero-CDN operation).
- **Architecture:** Zero-framework Single Page Application (SPA) built with native ES Modules, History API routing, and a unified WebGL scene lifecycle manager.
- **Deployment:** Fully configured for high-performance SPA hosting on Vercel with deep link rewrites and immutable asset caching (`vercel.json`).

---

## Repository Structure

```text
├── index.html                   # Entry HTML canvas and navigation header
├── vercel.json                  # SPA fallback rewrites & asset caching headers
├── vite.config.js               # Vite build configuration (3D assets, Draco)
├── package.json                 # Project dependencies & verification scripts
├── public/
│   ├── draco/                   # Self-hosted Three.js Draco decoders & WASM
│   ├── images/cgi/              # Curated CGI gallery drop-zone per project slug
│   ├── models/                  # Draco-compressed .glb 3D assets (spatial, robotic)
│   ├── Stella-Nguyen-CV.pdf     # Downloadable CV linked from hero CTA
│   └── favicon.svg              # Vector brand favicon
├── scripts/
│   ├── copy-draco.mjs           # Automated script copying Draco assets on install
│   ├── run-blender.mjs          # Headless Blender runner for asset build/export
│   └── verify-math.mjs          # Numerical checks behind `npm run verify:math`
├── tools/
│   └── blender/                 # Parametric bpy builders & GLB exporters (02 & 03)
└── src/
    ├── main.js                  # Application entry point
    ├── styles.css               # Global theme & typography styles
    ├── core/
    │   ├── backToTop.js         # Responsive floating & bottom-safe back-to-top helper
    │   ├── LoaderController.js  # Boot choreography & debounced route task tracking
    │   ├── loaderFormatters.js  # Preloader status & HUD progress formatters
    │   ├── notFoundView.js      # Shared 404 markup renderer
    │   ├── PixelCatRenderer.js  # Animated pixel-cat squad renderer
    │   ├── pixelCatSprites.js   # Pixel-cat sprite frames & palettes
    │   ├── Router.js            # History API SPA router with GSAP transitions
    │   ├── SceneManager.js      # Shared WebGLRenderer lifecycle, DPR sync & loop
    │   ├── svgCatTemplate.js    # SVG markup template for pixel-cat preloader
    │   ├── telemetry.js         # In-browser WebGL and numerical telemetry collector
    │   ├── theme.js             # Light/dark theme state, persistence & view transitions
    │   ├── ui.js                # Reusable case-study layout & collapsible HUD helpers
    │   └── viewport.js          # Capped DPR & rect-relative NDC pointer helpers
    ├── data/                    # Structured portfolio catalogs
    │   └── cgiProjects.js       # 6 CGI & LookDev case studies (Game, Archviz, Commercial, Mixed-Reality, LookDev)
    ├── math/                    # Pure-JS mathematical engines (Node & browser verified)
    │   ├── lightspaceMath.js    # Irradiance models, power-law fitting, trend curves
    │   ├── mat4.js              # 4x4 column-major matrix transforms (Float64Array)
    │   ├── roboticArmFK.js      # Forward kinematics chain & Euclidean error evaluation
    │   └── spatialImagingMath.js# Camera intrinsics, back-projection, calibration metrics
    └── routes/                  # Flat SPA routes
        ├── HomeRoute.js         # / (Overview & project index)
        ├── LightspaceRoute.js   # /lightspace (01 · Real-Time Lighting)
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

- Node.js (v18+ recommended)
- npm

### Installation & Setup

```bash
# Clone the repository
git clone https://github.com/stellang1704/stellalab-dev.git
cd stellalab-dev

# Install dependencies and sync Draco decoder binaries
npm install
```

### Local Development

Start the development server with Hot Module Replacement (HMR):

```bash
npm run dev
```

Open `http://localhost:5173` in your browser.

### Automated Tests & Math Verification

Run unit tests (viewport helpers, router, theme, loader, and forward kinematics) and verify the numerical models across all three 3D pillars (inverse-square falloff exponent $k = -2$, point-to-plane calibration plane RMSE, lateral spans $\Delta X / \Delta Y$, and forward kinematics error $\|P_{\text{FK}} - P_{\text{three}}\|_2$):

```bash
npm test
npm run verify:math
```

### Production Build

```bash
npm run build
npm run preview
```

---

## License & Credits

Designed and engineered by **Stella Nguyen** ([@stellang1704](https://github.com/stellang1704)).
