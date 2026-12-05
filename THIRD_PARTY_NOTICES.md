# Third-party notices

This repository includes copies of agent skills under `.claude/skills/`. They are unmodified third-party works unless noted, used under their original licenses. Each skill folder keeps its own license file where the source provided one.

| Skill folder | Source repository | License | Copyright |
| --- | --- | --- | --- |
| `.claude/skills/systematic-debugging/` | https://github.com/obra/superpowers | MIT | Jesse Vincent |
| `.claude/skills/test-driven-development/` | https://github.com/obra/superpowers | MIT | Jesse Vincent |
| `.claude/skills/verification-before-completion/` | https://github.com/obra/superpowers | MIT | Jesse Vincent |
| `.claude/skills/vercel-react-best-practices/` | https://github.com/vercel-labs/agent-skills | MIT (declared in the skill's `SKILL.md` front matter; the copy has no separate `LICENSE` file) | Vercel |
| `.claude/skills/web-design-guidelines/` | https://github.com/vercel-labs/agent-skills | MIT (pinned local copy, edited locally) | Vercel Labs |
| `.claude/skills/frontend-design/` | https://github.com/anthropics/skills | Apache-2.0 (`LICENSE.txt` in the folder) | Anthropic |
| `.claude/skills/security-and-hardening/` | https://github.com/addyosmani/agent-skills | MIT | Addy Osmani |

Notes:

- Upstream folders (checked on GitHub, 2026-12-05): `vercel-react-best-practices` is `skills/react-best-practices` in `vercel-labs/agent-skills`; `web-design-guidelines` is `skills/web-design-guidelines` in the same repository; `frontend-design` is `skills/frontend-design` in `anthropics/skills`. GitHub reports no repository-level license for `vercel-labs/agent-skills` and `anthropics/skills`; the licenses in the table come from the license files and front matter of the copied folders. `obra/superpowers` and `addyosmani/agent-skills` are MIT repositories.
- The superpowers skills mention `superpowers:<name>`; in this repository the skill name is just `<name>`.

Software used by the project (installed from package registries, not copied into the repo) and its licenses are listed in `docs/TECH-NOTES.md`. Note that the NLLB-200 model weights are licensed CC-BY-NC 4.0 (non-commercial), which is fine for this course project.
