# STELLALAB.DEV — Ideas & To-Do Backlog

A living backlog for spontaneous ideas, UI/3D experiments, and upcoming implementation tasks.
Tracked in Git for multi-device sync. Ready-to-build items can be promoted to formal specs (`docs/specs/`) or GitHub Issues.

---

## 🔥 Up Next (Active Focus)

- [x] **Consistent Project / Pillar Naming** — Unified all four pillars to `Pillar 01`–`Pillar 04` across route headers. _(2026-11-17)_
- [ ] **Upload Final CV PDF** — Replace the `CV (Soon)` placeholder on Home & About with `public/cv.pdf` once ready. _(2026-11-14)_
- [ ] **[IMPORTANT] Final Portfolio Wording Review** — Perform a full copy & wording check across the entire portfolio during the final QA/verification pass (must be reminded and executed before launch). Fix wording on README file as well _(2026-11-25)_

---

## 🧪 3D Scenes & R&D Ideas

- [ ] **Pillar 01 — Lightspace (Production Assets & Optimization Checklist):** Replace procedural architectural scaffold with Draco-compressed `.glb` + Cycles `uv1` lightmaps. _(2026-11-17)_
  - **Optimization reminders when uploading heavy model & maps:**
    - Use **KTX2 / Basis Universal** texture compression to cut VRAM 4–6× for multiple 1K–2K lightmaps/PBR maps.
    - Apply **Draco compression** + **merge static meshes** by material/lightmap atlas to minimize draw calls.
    - Enable `castShadow = true` selectively (major walls, columns, key furniture only; disable on small decor) and tighten `sun.shadow.camera` frustum around the penthouse.
    - Optional: inject GLSL `mix(lightMapA, lightMapB, uBlend)` via `onBeforeCompile` if cross-fading indirect GI lightmaps between scenarios.
- [ ] **Project 02 — Spatial Imaging:** Add/refine real scan datasets or interactive camera frustum controls.
- [ ] **Project 03 — Robotic Arm:** Expand kinematics presets / interactive target picking.
- [ ] **Project 04 — CGI & LookDev:** Add final renders, turntables, or breakdowns to `src/data/cgiProjects.js`.
- [ ] **Home Interactive 3D Hover Preview** — Switch the Home main 3D space into a corresponding descriptive 3D system when hovering a project card, and return to the mouse-interactive default state when idle. _(2026-11-17)_

---

## 💡 Random / Parking Lot

- _Drop any new random ideas here (Vietnamese or English — we'll organize and remind you as we go)._
