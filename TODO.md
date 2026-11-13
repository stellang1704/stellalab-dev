# STELLALAB.DEV — Ideas & To-Do Backlog

A living backlog for spontaneous ideas, UI/3D experiments, and upcoming implementation tasks.
Tracked in Git for multi-device sync. Ready-to-build items can be promoted to formal specs (`docs/specs/`) or GitHub Issues.

---

## 🔥 Up Next (Active Focus)

- [ ] **Custom SVG Loading Animation**
  - Replace/upgrade the current procedural pixel-cat canvas with a custom user-drawn SVG (`480 × 200 px` stage, `420 × 160 px` safe area) to match exact visual style and proportions.
  - Decide animation style (e.g., frame-stepped, GSAP/CSS layer motion, or progress-linked reveal).

---

## 🎨 UI / UX & Preloader Polish

- [ ] **Loader Mode 2 — Debounced Route & Asset Loading** (see `docs/specs/pixel-cat-preloader.md`)
  - Implement `trackTask(taskPromise, label, debounceMs = 150)` in `LoaderController.js` with `420ms` minimum display duration.
  - Wire shared `THREE.LoadingManager` into `Router.js` and pass `{ loader, loadingManager }` to `route.mount(ctx)`.
- [ ] **Loader Accessibility & Alignment**
  - Sync `aria-busy="true" / "false"` on `#loader` during `show()` / `hide()`.
  - Center-align squad formation by sprite width if keeping canvas sprite renderer.

---

## 🧪 3D Scenes & R&D Ideas

- [ ] **Project 01 — Lightspace:** Replace procedural architectural scaffold with Draco-compressed `.glb` + Cycles `uv1` lightmaps.
- [ ] **Project 02 — Spatial Imaging:** Add/refine real scan datasets or interactive camera frustum controls.
- [ ] **Project 03 — Robotic Arm:** Expand kinematics presets / interactive target picking.
- [ ] **Project 04 — CGI & LookDev:** Add final renders, turntables, or breakdowns to `src/data/cgiProjects.js`.

---

## 💡 Random / Parking Lot

- [ ] **4-Pillar Iconography** — Design a distinct icon placed right above each purple pillar title so viewers can grasp what each project/pillar is about at a glance without reading the full title. _(2026-11-14)_
- [ ] **Consistent Project / Pillar Naming** — Review title and terminology consistency across the portfolio (currently Projects 01–03 vs. Pillar 04). _(2026-11-14)_
- _Drop any new random ideas here (Vietnamese or English — we'll organize and remind you as we go)._
