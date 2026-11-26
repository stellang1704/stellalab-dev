# STELLALAB.DEV

**Interactive 3D · Real-Time Graphics · Computational Imaging · Spatial Computing**  
An independent graphics engineering and technical R&D lab by Stella ([@stellang1704](https://github.com/stellang1704)).

Live site: [stellalab.dev](https://stellalab.dev)  
Repository: [github.com/stellang1704/stellalab-dev](https://github.com/stellang1704/stellalab-dev)

---

## Overview

STELLALAB.DEV showcases the convergence of spatial design, real-time rendering architecture, computational imaging, and interactive graphics systems. Each project is engineered with mathematical rigor, custom shaders, and transparent numerical validation:

| No. | Project | Domain | Core Technical Highlights |
| :--- | :--- | :--- | :--- |
| **01** | **Hybrid Architectural Lighting** | Real-Time Lighting & Spatial Illumination | 6-zone $\times$ 4-keyframe `uv1` lightmap interpolation (2-texture GLSL linear blend), dynamic direct solar irradiance (`PCFShadowMap` with on-demand updates), 3-mode interactive tour (`Dollhouse` cutaway, `Click-to-Move` floor reticle, `WASD Walk` with `Collider_*` proxies), relative illuminance false-color heatmap (clay override), and linear-space $1/d^2 \cdot \cos\theta$ validation |
| **02** | **Drone Spatial Scanning & Reconstruction** | Computational Imaging & Depth Reconstruction | 60 FPS `FloatType` depth pass ($D(u,v) = -z_{\text{view}}$), 4-sector holographic X-ray dioramas, live 2D Z-depth sensor feed, OpenGL back-projection ($-Z$ fwd, $+Y$ up) with zero-allocation buffer reuse, and stride-aware calibration ($4.0 \times 3.0\text{ m}$ at $0^\circ / 30^\circ$) RMSE / $\Delta X \cdot \Delta Y$ verification |
| **03** | **Articulated Robotic Arm** | Forward Kinematics & Interactive Inspection | Studio-lit 4-DOF optical breadboard digital twin, Float64 $4 \times 4$ FK chain ($T_0^n$) cross-checked against `matrixWorld` ($\|P_{\text{FK}} - P_{\text{three}}\|_2 \le 10^{-9}\text{ m}$), toggleable X-ray kinematic skeleton & trajectory trail overlays, interactive X-axis shell cutaway clipping plane, and click-to-inspect lever-arm HUD |
| **04** | **CGI & LookDev R&D** | Commercial 3D & LookDev | Speculative hard-surface mech lookdev, spectral interior archviz, micro-horology product CGI, spatial FOOH tracking, and multi-pass ACEScg compositing |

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
│   └── favicon.svg              # Vector brand favicon
├── scripts/
│   └── copy-draco.mjs           # Automated script copying Draco assets on install
└── src/
    ├── main.js                  # Application entry point
    ├── styles.css               # Global theme & typography styles
    ├── core/
    │   ├── backToTop.js         # Responsive floating & bottom-safe back-to-top helper
    │   ├── loader.js            # Pixel-cat SVG squad preloader & HUD formatters
    │   ├── LoaderController.js  # Boot choreography & debounced route task tracking
    │   ├── notFoundView.js      # Shared 404 markup renderer
    │   ├── Router.js            # History API SPA router with GSAP transitions
    │   ├── SceneManager.js      # Shared WebGLRenderer lifecycle, DPR sync & loop
    │   ├── telemetry.js         # In-browser WebGL and numerical telemetry collector
    │   ├── theme.js             # Light/dark theme state, persistence & view transitions
    │   ├── ui.js                # Reusable case-study layout & collapsible HUD helpers
    │   └── viewport.js          # Capped DPR & rect-relative NDC pointer helpers
    ├── data/                    # Structured portfolio catalogs
    │   └── cgiProjects.js       # CGI case studies (Game, Archviz, Commercial, FOOH)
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
        ├── CgiRoute.js          # /cgi (04 · CGI & LookDev Gallery)
        ├── CgiDetailRoute.js    # /cgi/:slug (04 · Case Study Deep-Dive)
        ├── AboutRoute.js        # /about (Background & engineering focus)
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
