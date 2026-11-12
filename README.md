# STELLALAB.DEV

**Interactive 3D · Real-time Graphics · Computational Imaging · Spatial Lighting**  
An independent graphics and spatial computing lab.

Live site: [stellalab.dev](https://stellalab.dev)  
Repository: [github.com/stellang1704/stellalab-dev](https://github.com/stellang1704/stellalab-dev)

---

## Overview

STELLALAB.DEV demonstrates the transition from conventional 3D CGI production into real-time rendering architecture, computational imaging, and interactive spatial systems. The portfolio is structured around three core technical case studies:

| No. | Project | Academic Pillar | Focus | Allocation |
| :--- | :--- | :--- | :--- | :--- |
| **01** | **Hybrid Architectural Lighting** | Light / Spatial Environment | Precomputed indirect GI (`uv1`), dynamic direct sun, relative illuminance heatmap, and $1/d^2 \cdot \cos\theta$ linear-space validation | **60%** (Anchor) |
| **02** | **Drone Spatial Scanning & 3D Reconstruction** | Computational Imaging / Spatial Data | `FloatType` optical depth pass, OpenGL coordinate back-projection ($-Z$ fwd, $+Y$ up), metric calibration plane RMSE & span verification | **25%** (Main) |
| **03** | **Articulated Industrial Robotic Arm** | Robotics / Extended Reality | Pure JS homogeneous matrix chain ($T_0^n$) cross-checked against scene graph `matrixWorld`, dynamic clipping planes, component telemetry | **15%** (Supporting) |

---

## Technical Architecture

- **Core Engine:** Three.js (WebGL 2.0) + GSAP for camera choreography and transition interpolation.
- **Rendering & Color Pipeline:**
  - Calculations evaluated in **Linear sRGB** (`ColorManagement.enabled = true`).
  - Output display: `outputColorSpace = SRGBColorSpace` with `ACESFilmicToneMapping`.
  - All radiometric and depth readbacks use `WebGLRenderTarget` with `FloatType` in linear space prior to tone mapping.
- **Asset Pipeline:** Draco compressed geometries (`DRACOLoader` self-hosted under `/draco/` for standalone operation without CDN dependencies).
- **Architecture:** Zero-framework Single Page Application (SPA) driven by native ES Modules, History API routing, and custom WebGL scene management.
- **Deployment:** Fully configured for Vercel deployment with deep link rewrite support (`vercel.json`).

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
    │   ├── Router.js            # History API SPA router with GSAP transitions
    │   ├── SceneManager.js      # Shared WebGLRenderer lifecycle & animation loop
    │   ├── telemetry.js         # In-browser WebGL and numerical telemetry collector
    │   └── ui.js                # Reusable case-study layout components
    ├── math/                    # Pure-JS mathematical engines (Node & browser verified)
    │   ├── lightspaceMath.js    # Irradiance models, power-law fitting, trend curves
    │   ├── mat4.js              # 4x4 column-major matrix transforms (Float64Array)
    │   ├── roboticArmFK.js      # Forward kinematics chain & Euclidean error evaluation
    │   └── spatialImagingMath.js# Camera intrinsics, back-projection, calibration metrics
    └── routes/                  # 5 portfolio routes
        ├── HomeRoute.js         # / (Executive summary & project index)
        ├── LightspaceRoute.js   # /projects/lightspace (Project 01)
        ├── SpatialImagingRoute.js # /projects/spatial-imaging (Project 02)
        ├── RoboticArmRoute.js   # /projects/robotic-arm (Project 03)
        ├── AboutRoute.js        # /about (Academic & CGI background)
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

### Automated Math Verification

To verify the mathematical accuracy of all three projects (inverse-square falloff exponent $k = -2$, point-to-plane calibration plane RMSE, lateral spans $\Delta X / \Delta Y$, and forward kinematics error $\|P_{\text{FK}} - P_{\text{three}}\|_2$):

```bash
npm run verify:math
```

### Production Build

```bash
npm run build
npm run preview
```

---

## License & Credits

Designed and engineered by **Stella Ng** ([@stellang1704](https://github.com/stellang1704)).
