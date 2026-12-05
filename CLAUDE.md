@AGENTS.md

# Claude Code specifics

Project skills live in `.claude/skills/`. Their text mentions `superpowers:<name>`; in this repo the skill name is just `<name>`.

- Load `test-driven-development` before writing backend or library code for a task.
- Load `systematic-debugging` the moment a test fails or a run misbehaves, before changing code.
- Load `verification-before-completion` before ticking a task `DONE` or opening a PR.
- Load `frontend-design` before building or restyling any screen (T-12, T-14, T-19, T-21).
- Load `web-design-guidelines` for the accessibility review at the end of UI tasks.
- Load `vercel-react-best-practices` before writing React or Next.js components and hooks.
- Load `security-and-hardening` before code that parses WebSocket input, handles audio uploads, or reads API keys (T-07, T-09, T-10, T-18, T-23).
