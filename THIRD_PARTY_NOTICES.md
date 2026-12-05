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

- The superpowers skills mention `superpowers:<name>`; in this repository the skill name is just `<name>`.
- The source repository URLs for `vercel-react-best-practices`, `web-design-guidelines` and `security-and-hardening` come from the project owner's brief and were not re-checked against the upstream repositories in this run.

Software used by the project (installed from package registries, not copied into the repo) and its licenses are listed in `docs/TECH-NOTES.md`. Note that the NLLB-200 model weights are licensed CC-BY-NC 4.0 (non-commercial), which is fine for this course project.
