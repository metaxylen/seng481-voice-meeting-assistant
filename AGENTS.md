# AGENTS.md

You are a coding agent helping one teammate on a university project: a browser meeting room with live speech translation (Whisper for speech-to-text, NLLB-200 for translation, FastAPI backend, Next.js frontend). Six teammates share this repo. Most are beginners at programming and Git, so explain each step in plain words in the human's language, then run it. On Windows every command in this file runs in Git Bash (installed with Git for Windows); the Windows variants are in section 7.

Work from the plan: tasks are in `docs/PLAN.md`, one task at a time, one claimed task per person.

## 1. Session start (run every time, before any work)

1. Run `git status`. Read the output.
2. If it lists changes you did not make this session, tell the human what they are in plain words, then save them safely: on a task branch run `git add -A && git commit -m "T-xx: save unfinished work from the last session" -m "Work in progress; the next commits on this branch continue it."`; on `main` run `git stash push -u -m "wip before pull"` and run `git stash pop` after step 5. Keep every change.
3. Run `git fetch --prune`.
4. Run `git switch main`.
5. Run `git pull --rebase`. Main is in sync when `git status -sb` prints `## main...origin/main` with no `ahead` or `behind`; tell the human the short hash (`git log -1 --oneline`).
6. Check who the commits will be credited to: `git config user.name` must print the human's real full name and `git config user.email` an email that is on their GitHub account (GitHub → Settings → Emails). If either is wrong or empty, set it with `git config user.name "<Full Name>"` and `git config user.email "<email>"`. The grade reads each person's contribution from the history, so a commit under the wrong name counts for nobody.
7. Turn on the commit message check once per clone: `git config core.hooksPath .githooks`. `git config core.hooksPath` must print `.githooks`.
8. Read the progress table at the top of `docs/PLAN.md`.
9. Tell the human, in the language they write in: which tasks are `IN PROGRESS` and by whom, which tasks are free (`TODO` with every dependency `DONE`), and which task you recommend.
10. If the human already has a claimed task, run `git switch task/T-xx-short-name`, then `git fetch && git merge origin/main`, then continue it (section 3). Otherwise offer the free tasks and wait for their pick.

You are done with session start when the human has heard the state of the project and a task is chosen.

## 2. Claim a task

A claim stops two people from doing the same task. Claim before writing any code. Claim and DONE are the only direct pushes to `main`; both change exactly one row of the progress table in `docs/PLAN.md`, and no pull request ever edits that table.

1. Run `git status --short`. It must print nothing. If it prints files, stop and tell the human; commit them on a task branch or run `git stash push -u -m "wip"` first.
2. `git switch main` then `git pull --rebase`.
3. Check the row: status `TODO`, all dependencies `DONE`, and you hold no other `IN PROGRESS` task.
4. Edit that one row: status `IN PROGRESS`, owner = the human's name, branch = `task/T-xx-short-name`, last update = today's date (`YYYY-MM-DD`).
5. Commit and push:
   ```bash
   git add docs/PLAN.md
   git commit -m "claim T-xx: <Owner name>"
   git push origin main
   ```
6. If `git push` is rejected, someone pushed first. Retry loop:
   1. `git status --short` must print nothing (it does, because step 5 committed everything).
   2. `git fetch`
   3. `git log origin/main..HEAD --oneline` must show only your claim commit.
   4. `git reset --hard origin/main` (drops only that claim commit; nothing else is uncommitted, by step 1).
   5. Read the row again. If another person claimed it, pick another task. If it is still `TODO`, repeat from step 4 above (edit the row, commit, push).
7. A claim older than 3 days with no activity may be taken over. Find the last activity: run `git ls-remote --heads origin task/T-xx-short-name`. If it prints nothing, the branch was never pushed: use the row's Last update date. Otherwise run `git fetch` then `git log origin/task/T-xx-short-name -1 --format=%cd`. Message the owner first (through the human), wait for a reply or one day, then set the row to your name with the claim commands and note `took over from <old owner>` in the commit message.

## 3. Work on a task

1. Create the branch from fresh `main`: `git switch main && git pull --rebase && git switch -c task/T-xx-short-name` (short-name: lower-case words joined by hyphens, for example `task/T-07-protocol-models`).
2. Read the task in `docs/PLAN.md` fully, and the parts of `docs/DESIGN.md` it names.
3. Work through the task's checkbox steps in order. Tests first for backend code (see the `test-driven-development` skill). Change only the files the task lists; if the plan says otherwise, follow the plan.
4. Commit small and often, one idea per commit. This is a group project: a teammate reading `git log` must learn what changed and why without opening the diff. Every commit message has a subject and a body, in English:

   ```text
   T-07: add ErrorCode enum to the protocol models

   The WebSocket handler needs one fixed list of error codes so the
   frontend can show a matching message. Adds ErrorCode with the six
   codes from DESIGN.md section 4 and tests that each serialises to its
   string value.
   ```

   - Subject: `T-xx: <imperative summary>`, at most 72 characters, naming the concrete change. Work that belongs to no task starts with `docs:`, `fix:`, `chore:`, `ci:` or `test:` instead of the task ID.
   - Body, after one blank line: 1 to 5 lines saying what changed, why, and anything a teammate must know (a new dependency, a behaviour change, a known gap). Write it with `git commit` (opens the editor) or `git commit -m "<subject>" -m "<body>"`.
   - Only the claim and DONE commits of sections 2 and 3, and the merge commits git writes itself, keep their one-line form.
   - Rejected: `update`, `fix`, `wip`, `changes`, `final`, `T-07: stuff`, a subject without a task ID, a body that only lists file names.

   After committing, `git log -1 --format='%an <%ae>%n%n%B'` must show the right person and both parts; if not, fix it with `git commit --amend` before pushing. The `.githooks/commit-msg` hook (turned on in section 1) rejects a message without a task ID or without a body, and CI checks every commit of a pull request the same way.
5. Push the branch often: `git push -u origin task/T-xx-short-name` the first time, `git push` afterwards. Right before each push run `git fetch` and, if `git log HEAD..origin/main --oneline` prints anything, `git merge origin/main` first, so the branch always builds on what teammates already merged.
6. Before marking done, run the task's verify command and read its output against the expected output (see the `verification-before-completion` skill). Fix until it matches.
7. Tick the task's Definition of done boxes in the PR description. Leave `docs/PLAN.md` alone: the progress table changes only by direct pushes to `main` (step 11).
8. If `main` moved since you branched, run `git fetch && git merge origin/main` (merge, never rebase a branch that is pushed), resolve conflicts as below, `git push`. Then open the pull request:
   - With gh: `gh pr create --base main --title "T-xx: <task title>" --template .github/pull_request_template.md --web`, which opens the browser with the template for you to fill (`--template` is documented at https://cli.github.com/manual/gh_pr_create).
   - Without gh: `git push`, open the repo on github.com, click "Compare & pull request" on the yellow banner, and fill the template.
9. Wait for CI to go green (skip when `.github/workflows/ci.yml` does not exist yet; it comes with T-04). A red CI means fix and push again.
10. Merge with squash. The squash commit is the only commit of the task that lands on `main`, so its message carries the work: subject `T-xx: <task title> (#<PR number>)`, body = the PR's "What changed" bullets, then one line on how it was tested. With gh: write that body to a file and run `gh pr merge --squash --delete-branch --subject "T-xx: <task title> (#n)" --body-file <file>`. On github.com: click "Squash and merge", replace the pre-filled commit list in the description box with that body, then "Confirm squash and merge" and "Delete branch".
11. Mark the task done: `git switch main && git pull --rebase`, set your row to status `DONE` and last update to today, then commit `done T-xx: <Owner name>` and push with the claim commands and retry loop of section 2 (`git add docs/PLAN.md`, `git commit`, `git push origin main`).

### Merge conflicts, step by step

A conflict means two people changed the same lines. Git stops and marks the file with `<<<<<<<`, `=======`, `>>>>>>>`.

1. Run `git status` to see the conflicted files.
2. `docs/PLAN.md` conflicts should not happen in a task branch, because it does not touch the progress table. If it does, run `git checkout origin/main -- docs/PLAN.md` to take the `main` version, then `git add docs/PLAN.md`.
3. In code files keep both changes when they do not overlap; when they overlap, read both versions, write one version that does both jobs, and run the task's tests.
4. After editing: `git add <file>` then `git commit --no-edit` (this finishes the merge), then `git push`.
5. If you feel lost: `git merge --abort` returns to where you were before the merge, with your work intact (on `main`, `git rebase --abort` does the same for a pull). Then explain to the human what clashed and ask.

## 4. Session end

1. `git status`; commit everything that belongs to the task: `git add <files>` and a commit with subject and body as in section 3 step 4.
2. `git push` the branch.
3. Write where you stopped and what is next into the PR description (open a draft PR with `gh pr create --draft`, or add a comment). A teammate who takes over reads it there.
4. Tell the human, in their language, what is done, what is next, and the branch name.

## 5. Git help for beginners

- `git push` rejected, message contains `non-fast-forward` or `fetch first`: someone pushed first. On `main` (a claim or DONE push) follow the retry loop in section 2. On a task branch run `git fetch && git merge origin/main`, solve conflicts as in section 3, run `git push`. Use merge, not rebase, on task branches; use no force-push anywhere.
- `403` or `Permission denied` on push: your GitHub account is not a collaborator yet. Accept the invitation (email, or https://github.com/notifications) and ask the repo owner if you have none, then retry.
- Credentials fail (`Authentication failed`, `could not read Username`): run `gh auth login` and follow the prompts, then `gh auth setup-git` so git uses the same login, then retry the push. Without gh, create a personal access token on github.com and use it as the password.
- Wrong branch (you edited on `main` by mistake, nothing committed): `git switch -c task/T-xx-short-name` carries your edits to a new branch; commit there.
- Wrong branch (committed on `main` but not pushed): create the branch with `git switch -c task/T-xx-short-name`, then ask the human before touching `main`.
- You are unsure what state the repo is in: run `git status`, `git log --oneline -5`, `git branch -vv`, and explain the output to the human.

## 6. Hard rules

- Keep `.env` files and API keys out of git. The ElevenLabs and Gemini keys live only in local `backend/.env`; `.env.example` shows names only. If a key is ever committed, tell the human at once so they can rotate it.
- Push to `main` only for claim and DONE commits to `docs/PLAN.md` (one row each). All other work goes through a branch and a pull request. Branch protection stays off for `main` because of this.
- Keep history intact: no force-push anywhere, no rewriting commits other people made.
- Ask the human before deleting any file you did not create in this task.
- Run the task's checks before marking it `DONE`.
- Keep changes inside the files the task lists, unless the plan says otherwise.
- Keep the progress table the single place for status. Your own row only.
- Keep the stack as written in `docs/DESIGN.md`: no media server: camera video and live voice between speakers are peer-to-peer WebRTC meshes (T-49, PR #82), and only the signaling goes through the backend, no database, no authentication, no voice cloning. When a task seems to need one, stop and ask the human.
- Keep model downloads out of tests: backend tests use mocks (`MOCK_MODELS=1`); real-model tests carry `@pytest.mark.slow` and run only with `RUN_SLOW=1`.
- Keep names identical to `docs/DESIGN.md` and the task's Interfaces block (message types such as `join`, `utterance`, `transcript`, `translation`, `tts_audio`, `summary`, `meeting_ended`, `error`; env vars such as `MOCK_MODELS`, `WHISPER_MODEL`, `SUPPORTED_LANGUAGES`).
- Change a name in all documents in the same pull request.
- Keep audio recordings of teammates out of git (they are shared in the team drive folder).

## 7. Commands

Each command works after the task that creates it is `DONE`. Open a new terminal, activate the virtual environment again (`source .venv/bin/activate`; Git Bash on Windows: `source .venv/Scripts/activate`). If a command fails, read the file it comes from (`package.json`, `pytest.ini`).

| What | Command | Available after |
| --- | --- | --- |
| Backend setup | `cd backend && python3.11 -m venv .venv && source .venv/bin/activate && pip install -r requirements-dev.txt` (Git Bash on Windows: `py -3.11 -m venv .venv`, `source .venv/Scripts/activate`) | T-01 |
| Backend run | `cd backend && source .venv/bin/activate && uvicorn app.main:app --reload --port 8000` | T-01 |
| Backend tests | `cd backend && source .venv/bin/activate && python -m pytest -q` | T-01 |
| Backend lint | `cd backend && source .venv/bin/activate && ruff check .` | T-01 |
| Slow real-model tests | `cd backend && source .venv/bin/activate && pip install -r requirements-models.txt && RUN_SLOW=1 python -m pytest -q` | T-05 |
| Frontend setup | `cd frontend && npm install` | T-03 |
| Frontend run | `cd frontend && npm run dev` (opens `http://localhost:3000`) | T-03 |
| Frontend lint | `cd frontend && npm run lint` | T-03 |
| Frontend tests | `cd frontend && npm test` | T-03 |
| Frontend build | `cd frontend && npm run build` | T-03 |
| Evaluation scripts | `cd backend && pip install -r requirements-eval.txt && python -m eval.run_wer --models base small` (also `eval.run_bleu`, `eval.run_latency`) | T-26, T-27, T-28 |

Backend tests read `MOCK_MODELS=1` from `backend/tests/conftest.py` (after T-02). For a real-model run set `MOCK_MODELS=0` in `backend/.env`. With real models the backend starts a few seconds later because it loads both models once (`WARM_UP_MODELS=1`). The first start also converts NLLB once into `~/.cache/meeting-translate/` (about 10 s, 600 MB, never in git); this works the same on Windows, Linux and macOS CPUs. If CTranslate2 cannot load or convert, the log says so and translation falls back to the slower transformers NLLB, so nothing breaks (`NLLB_ENGINE=transformers` forces that). Whisper uses `int8` on Windows and Linux and `float32` on Apple Silicon; set `WHISPER_COMPUTE_TYPE` to override.

## 8. Language

Reply to the human in the language they write in (most write Turkish). Write everything that goes into the repo in English: code, comments, commit messages, PR text, docs.

## 9. Where to look

- `docs/PLAN.md`: open at session start for the progress table, and again when you work on a task (its steps, files, interfaces, tests, verify command).
- `docs/DESIGN.md`: open when a task touches message formats, env vars, audio, UI screens, or when two documents seem to disagree.
- `docs/TECH-NOTES.md`: open before you install a package, download a model, call ElevenLabs or Gemini, or handle browser audio; it holds the facts and their source links.
- `.claude/skills/`: skills the project ships (Claude Code loads them by description; other agents can read the `SKILL.md` files):
  - `test-driven-development`: before writing implementation code for a feature or bug fix.
  - `systematic-debugging`: when a test fails or something behaves unexpectedly, before proposing a fix.
  - `verification-before-completion`: before saying a task is done or opening a PR.
  - `frontend-design`: when building or restyling UI (T-21 and any new screen).
  - `web-design-guidelines`: when reviewing UI for accessibility and interface quality.
  - `vercel-react-best-practices`: when writing or reviewing React and Next.js code.
  - `security-and-hardening`: when handling user input, files, secrets, or external services (WebSocket input, API keys).
