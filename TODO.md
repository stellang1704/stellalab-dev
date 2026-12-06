# STELLALAB.DEV — Ideas & To-Do Backlog

A living backlog for spontaneous ideas, UI/3D experiments, and upcoming implementation tasks.
Tracked in Git for multi-device sync. Ready-to-build items can be promoted to formal specs (`docs/specs/`) or GitHub Issues.

---

## 🔥 Up Next (Active Focus)

- [x] **Consistent Project / Pillar Naming** — Unified all four pillars to `Pillar 01`–`Pillar 04` across route headers. _(2026-11-17)_
- [x] **Upload Final CV PDF** — Published as `public/Stella-Nguyen-CV.pdf` and linked from Home & About. _(2026-11-30)_
- [ ] **[IMPORTANT] Final Portfolio Wording Review** — Perform a full copy & wording check across the entire portfolio during the final QA/verification pass (must be reminded and executed before launch). Fix wording on README file as well _(2026-11-25)_

---

## 🧪 3D Scenes & R&D Ideas

- [ ] **Pillar 01 — Spectrum (RGB vs spectral rendering):** math core, light sources, ColorChecker + LUT, V0–V4 and the 2D `/spectrum` page are done; next is the window-lit still-life scene (Blender → Draco `.glb`, ≤ 150k triangles, ≤ 12 materials, textures in sRGB gamut) and a 3D `/spectrum` stage, then the CV/About/Master Plan copy. Spec: `docs/specs/spectrum.md`; tickets #71, #72, #76. _(2026-12-06)_
  - Keep the page honest: disabled controls stay labelled "In development" until built; report the measured results (N = 40, illuminant A fails H1) as they are.
- [ ] **Project 02 — Spatial Imaging:** Add/refine real scan datasets or interactive camera frustum controls.
- [ ] **Project 03 — Robotic Arm:** Expand kinematics presets / interactive target picking.
- [ ] **Project 04 — CGI & LookDev:** Add final renders, turntables, or breakdowns to `src/data/cgiProjects.js`.
- [ ] **Home Interactive 3D Hover Preview** — Switch the Home main 3D space into a corresponding descriptive 3D system when hovering a project card, and return to the mouse-interactive default state when idle. _(2026-11-17)_

---

## 💡 Random / Parking Lot

- _Drop any new random ideas here (Vietnamese or English — we'll organize and remind you as we go)._
