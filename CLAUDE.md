# Madison County, VA Real Estate

Start with `README.md` (what the site is for, what belongs on it, where everything lives). For build or update work, follow
`.claude/skills/madison-watch/SKILL.md` (`/madison-watch build`, `/madison-watch update`).
Adding content or code: `docs/CONTENT.md`. Upkeep calendar, refresh and deploy: `docs/OPERATIONS.md`. Search and analytics accounts: `docs/SETUP.md`. Sources: `SOURCES.md`.
Backlog: GitHub issues. Read docs only when a task needs them.

Content: the site is a hub. Add content as data (`src/content/`, `data/manual/`), never as new files under
`src/pages/` (`docs/CONTENT.md`; enforced by `tests/pages-guard.test.ts`). Pages only render: logic goes in a
loader in `src/lib/pages/`, calculations in `src/lib/figures/`, file reads in `src/lib/data/`.

Rules: never commit secrets or raw source payloads; keep the pipeline (`pipeline/`) independent of the
site (`src/`); every change to `main` goes through a pull request with green CI.
