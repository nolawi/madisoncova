# Madison VA Watch

Start with `STATUS.md` (last verified phase, gaps, merge links). For build or update work, follow
`.claude/skills/madison-watch/SKILL.md` (`/madison-watch build`, `/madison-watch update`).
Long spec: `REQUIREMENTS.md`. Source log: `SOURCES.md`. Read those only when a task needs them.

Content: the site is a hub. Add content as data (`src/content/`, `data/manual/`), never as new files under
`src/pages/` (`docs/CONTENT.md`; enforced by `tests/pages-guard.test.ts`).

Rules: never commit secrets or raw source payloads; keep adapters (`pipeline/`) independent of the
site (`src/`); every change to `main` goes through a pull request with green CI.
