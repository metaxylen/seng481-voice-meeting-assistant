---
name: web-design-guidelines
description: Review UI code for Web Interface Guidelines compliance (accessibility, focus, forms, animation, touch, performance, i18n). Use when asked to "review my UI", "check accessibility", "audit design", "review UX", or "check my site against best practices".
metadata:
  author: vercel (pinned local copy, edited locally)
  version: "1.0.0-local"
  argument-hint: <file-or-pattern>
---

## Local rules (local edit, read first)

These override anything below.

- Do NOT fetch the rules from the internet. The upstream skill did; this copy keeps them in `rules.md` next to this file, so nothing outside our machine can change what you check.
- The project's own rules win. If a project file (CLAUDE.md, design brief) contradicts a rule in `rules.md`, follow the project and say so in one line.
- This skill only checks existing code. It does not design. For design direction use `designing-frontend-ui`; for a live browser accessibility audit use `a11y-debugging`.
- User-facing text in our projects is Turkish. Do not flag Turkish copy for English style (Title Case, voice). The rules for that were removed from `rules.md`.

# Web Interface Guidelines

Review files for compliance with the Web Interface Guidelines.

## How It Works

1. Read `rules.md` in this skill's folder (the pinned rules and the output format)
2. Read the files the user named, or ask which files or pattern to review if none were given
3. Check the code against every rule in `rules.md`
4. Output findings in the terse `file:line` format that `rules.md` describes

## Notes

- Report only what you saw in the code. A rule you could not check from the files (for example real device behaviour) goes in one line at the end, not in the findings.
- Updates: the nightly updater watches the upstream `command.md` and reports changes ("ELLE BAK"). `rules.md` is changed only by hand. Details: `rules.md` header.
