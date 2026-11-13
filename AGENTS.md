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

