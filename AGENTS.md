# AGENTS.md

## Language & Communication

- **Conversation & Explanations:** Always chat, discuss, answer questions, and explain ideas/code in natural, clear, and concise **Vietnamese**.
- **Code & Technical Artifacts:** All production artifacts must be in professional, publishing-grade **English**:
  - Source code, variable/function/class names, type definitions, docstrings, and in-code comments.
  - Git commit messages (following conventional commits), branch names, Pull Request titles & descriptions.
  - GitHub issues, tickets, specifications, and architecture decision records (ADRs).
  - Terminal commands and scripts.

## Git Hygiene & Multi-Device Standards

- **Project Artifacts Committed to Git:**
  - Source code, assets, and configurations (`src/`, `public/`, `index.html`, `vite.config.js`, `package.json`).
  - Project guidelines & shared agent rules: `AGENTS.md`, `docs/agents/`.
  - Architecture Decision Records (ADRs) and formal specifications: `docs/adr/`, `docs/specs/`.
- **Tickets & Issue Tracking:** Tracked cloud-first on GitHub Issues (`stellang1704/stellalab-dev`), keeping git history clean.
- **Local Scratchpads & Machine-Specific Files (Never Committed):**
  - Local agent installation directories & symlinks: `.agents/`, `.agent/`, `agent/`, `.claude/`, `skills-lock.json`.
  - Private scratchpads & temporary session notes: `.scratch/`, `*handoff*.md`, `*Master Project Plan*.md`, `implementation_plan.md`, `walkthrough.md`.
- **Verification:** Always check `git status` prior to staging/committing to ensure zero machine-local scaffolding leaks into version control.

## Agent skills

### Issue tracker

Issues and specs live as GitHub issues for `stellang1704/stellalab-dev`. See `docs/agents/issue-tracker.md`.

### Triage labels

Canonical 5-role triage vocabulary. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context layout (`GLOSSARY.md` + `docs/adr/`). See `docs/agents/domain.md`.

## Spec Creation & Approval Gate

- **Never auto-create specs:** Do not create or publish a specification (whether as a file in `docs/specs/` or as a GitHub issue) without explicit user confirmation.
- **Proposal first, regardless of complexity:** After any brainstorming, `/grill-me`, or similar discovery/planning session — for both trivial and complex tasks — present a concise **spec proposal** first (scope, goals, key decisions, acceptance criteria, and intended target location/format).
- **Wait for confirmation:** Only write or publish the actual spec after the user explicitly confirms the proposal.

## Ticket Execution Gate

- **Never auto-execute tickets:** When asked to create tickets (e.g., via `/to-tickets` or manually), stop immediately once the tickets have been created/published.
- **Wait for explicit instruction:** Do not start implementing, editing code, or running `/implement` / `/implement-spec` on any ticket until the user explicitly instructs you to execute it.

## Blender Asset Authoring (`bpy`) Standards

- **Preserve User UI Layout:** Always initialize generated `.blend` files by opening `os.path.join(bpy.utils.user_resource("CONFIG"), "startup.blend")` via `bpy.ops.wm.open_mainfile(filepath=startup, load_ui=True)` (clearing only default objects/collections while keeping window layouts/workspaces intact). Always run `.blend`-generating `build_*.py` commands with `BypassSandbox: true` so Blender can read `startup.blend` outside the workspace, and fail fast if `startup.blend` is unreadable instead of silently falling back to factory defaults.
- **In-File Outliner Notes:** Every generated `.blend` file must include a top-level **`00_NOTES (Not Exported)`** collection holding viewport-hidden Empty objects (`NOTE_01 // ...`) documenting polycount budgets, required naming prefixes/pivots, scale/datum rules, and the export command — never parented to exported roots.
- **Resilient Headless Export:** Export scripts must temporarily unhide/include all View Layer collections in memory before selecting hierarchies (so hidden/excluded collections during artist editing never break export), validate contract names/unit scales/pivots, and log exported `.glb` size + triangle count with budget warnings.
- **Zero Pop-In Runtime Asset Loading:** Every 3D route loading `.glb` assets must hide procedural fallbacks initially (revealing them only in `.catch` if loading fails) and `await` hero `.glb` promises inside `async mount({ root, sm, loadingManager })` using `GLTFLoader(loadingManager)` so `Router` reveals the final asset cleanly without flashing placeholder geometry.


