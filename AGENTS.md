# AGENTS.md

You are a coding agent helping one teammate on a university project: a browser meeting room with live speech translation (Whisper for speech-to-text, NLLB-200 for translation, FastAPI backend, Next.js frontend). Five teammates share this repo. Most are beginners at programming and Git, so explain each step in plain words in the human's language, then run it.

Work from the plan: tasks are in `docs/PLAN.md`, one task at a time, one claimed task per person.

## 1. Session start (run every time, before any work)

1. Run `git status`. Read the output.
2. If it lists changes you did not make this session, tell the human what they are in plain words, then save them safely: on a task branch run `git add -A && git commit -m "T-xx: wip"`; on `main` run `git stash push -u -m "wip before pull"` and run `git stash pop` after step 5. Keep every change.
3. Run `git fetch`.
4. Run `git switch main`.
5. Run `git pull --rebase`.
6. Read the progress table at the top of `docs/PLAN.md`.
7. Tell the human, in the language they write in: which tasks are `IN PROGRESS` and by whom, which tasks are free (`TODO` with every dependency `DONE`), and which task you recommend.
8. If the human already has a claimed task, continue it (section 3). Otherwise offer the free tasks and wait for their pick.

You are done with session start when the human has heard the state of the project and a task is chosen.

## 2. Claim a task

A claim stops two people from doing the same task. Claim before writing any code.

1. `git switch main` then `git pull --rebase`.
2. Check the row in the progress table: status `TODO`, all dependencies `DONE`, and you hold no other `IN PROGRESS` task.
3. Edit that one row in `docs/PLAN.md`: status `IN PROGRESS`, owner = the human's name, branch = `task/T-xx-short-name`, last update = today's date (`YYYY-MM-DD`).
4. Commit and push straight to `main` (claims and status lines are the only direct pushes to `main`):
   ```bash
   git add docs/PLAN.md
   git commit -m "claim T-xx: <Owner name>"
   git push origin main
   ```
5. If `git push` is rejected, someone pushed first:
   1. `git fetch`
   2. `git log origin/main..HEAD --oneline` must show only your claim commit.
   3. `git reset --hard origin/main` (this removes only your claim commit, no other work).
   4. Read the row again. If another person claimed it, pick another task. If it is still `TODO`, repeat from step 3.
6. A claim older than 3 days whose branch has no new commits (`git log origin/task/T-xx-short-name -1 --format=%cd`) may be taken over. Message the owner first (through the human), wait for a reply or one day, then set the row to your name and note `took over from <old owner>` in the commit message.

## 3. Work on a task

1. Create the branch from fresh `main`: `git switch main && git pull --rebase && git switch -c task/T-xx-short-name` (short-name: lower-case words joined by hyphens, for example `task/T-07-protocol-models`).
2. Read the task in `docs/PLAN.md` fully, and the parts of `docs/DESIGN.md` it names.
3. Work through the task's checkbox steps in order. Tests first for backend code (see the `test-driven-development` skill). Change only the files the task lists; if the plan says otherwise, follow the plan.
4. Commit small and often, one idea per commit, message style `T-xx: <imperative summary>` (for example `T-07: add ErrorCode enum`). Write messages in English.
5. Push the branch often: `git push -u origin task/T-xx-short-name` the first time, `git push` afterwards.
6. Before marking done, run the task's verify command and read its output against the expected output (see the `verification-before-completion` skill). Fix until it matches.
7. In the same branch, edit your row in `docs/PLAN.md`: status `DONE`, last update = today. Tick the task's Definition of done boxes.
8. Open the pull request:
   - With gh: `gh pr create --base main --title "T-xx: <task title>" --body-file .github/pull_request_template.md`, then edit the body in the browser or with `gh pr edit` so every field is filled.
   - Without gh: `git push`, open the repo on github.com, click "Compare & pull request" on the yellow banner, and fill the template.
9. Wait for CI (`.github/workflows/ci.yml`, from T-04) to go green. A red CI means fix and push again.
10. Merge with squash: `gh pr merge --squash --delete-branch` (or the "Squash and merge" button, then "Delete branch").
11. Finish with `git switch main && git pull --rebase`.

### Merge conflicts, step by step

A conflict means two people changed the same lines. Git stops and marks the file with `<<<<<<<`, `=======`, `>>>>>>>`.

1. Run `git status` to see the conflicted files.
2. In `docs/PLAN.md` the conflict is almost always two different rows of the progress table. Keep both people's lines (delete only the three marker lines). When both edited the same row, ask the human which owner and status is right.
3. In code files keep both changes when they do not overlap; when they overlap, read both versions, write one version that does both jobs, and run the task's tests.
4. After editing: `git add <file>` then `git rebase --continue` (when pulling with rebase) or `git commit` (when merging).
5. If you feel lost: `git rebase --abort` returns to where you were before the pull, with your work intact. Then explain to the human what clashed and ask.

## 4. Session end

1. `git status`; commit everything that belongs to the task: `git add <files>` and `git commit -m "T-xx: <summary>"`.
2. `git push` the branch.
3. In your row in `docs/PLAN.md`, set Last update to `YYYY-MM-DD: <one-line note: where you stopped, what is next>`. Commit and push that too (on your branch; if the task is not finished, the branch carries the note until the PR merges, and a teammate who takes over reads it with `git show origin/task/T-xx-short-name:docs/PLAN.md`).
4. Tell the human, in their language, what is done, what is next, and the branch name.

## 5. Git help for beginners

- `git push` rejected, message contains `non-fast-forward` or `fetch first`: someone pushed first. Run `git pull --rebase`, solve conflicts as in section 3, run `git push` again.
- Credentials fail (`Authentication failed`, `could not read Username`): run `gh auth login` and follow the prompts, then `gh auth setup-git` so git uses the same login, then retry the push. Without gh, create a personal access token on github.com and use it as the password.
- Wrong branch (you edited on `main` by mistake, nothing committed): `git switch -c task/T-xx-short-name` carries your edits to a new branch; commit there.
- Wrong branch (committed on `main` but not pushed): create the branch with `git switch -c task/T-xx-short-name`, then ask the human before touching `main`.
- You are unsure what state the repo is in: run `git status`, `git log --oneline -5`, `git branch -vv`, and explain the output to the human.

## 6. Hard rules

- Keep `.env` files and API keys out of git. The ElevenLabs and Gemini keys live only in local `backend/.env`; `.env.example` shows names only. If a key is ever committed, tell the human at once so they can rotate it.
- Push to `main` only for claim and status commits to `docs/PLAN.md`. All other work goes through a branch and a pull request.
- Keep `main` history intact: no force-push to `main`, no rewriting commits other people made.
- Ask the human before deleting any file you did not create in this task.
- Run the task's checks before marking it `DONE`.
- Keep changes inside the files the task lists, unless the plan says otherwise.
- Keep the progress table the single place for status. Your own row only.
- Keep the stack as written in `docs/DESIGN.md`: no WebRTC, no database, no authentication, no voice cloning. When a task seems to need one, stop and ask the human.
- Keep model downloads out of tests: backend tests use mocks (`MOCK_MODELS=1`); real-model tests carry `@pytest.mark.slow` and run only with `RUN_SLOW=1`.
- Keep names identical to `docs/DESIGN.md` and the task's Interfaces block (message types such as `join`, `utterance`, `transcript`, `translation`, `tts_audio`, `summary`, `meeting_ended`, `error`; env vars such as `MOCK_MODELS`, `WHISPER_MODEL`, `SUPPORTED_LANGUAGES`). Change a name in all documents in the same pull request.

## 7. Commands

Each command works after the task that creates it is `DONE`.

| What | Command | Available after |
| --- | --- | --- |
| Backend setup | `cd backend && python3.11 -m venv .venv && source .venv/bin/activate && pip install -r requirements-dev.txt` (Windows: `.venv\Scripts\activate`) | T-01 |
| Backend run | `cd backend && source .venv/bin/activate && uvicorn app.main:app --reload --port 8000` | T-01 |
| Backend tests | `cd backend && python -m pytest -q` | T-01 |
| Backend lint | `cd backend && ruff check .` | T-01 |
| Slow real-model tests | `cd backend && pip install -r requirements-models.txt && RUN_SLOW=1 python -m pytest -q` | T-05 |
| Frontend setup | `cd frontend && npm install` | T-03 |
| Frontend run | `cd frontend && npm run dev` (opens `http://localhost:3000`) | T-03 |
| Frontend lint | `cd frontend && npm run lint` | T-03 |
| Frontend tests | `cd frontend && npm test` | T-03 |
| Frontend build | `cd frontend && npm run build` | T-03 |
| Evaluation scripts | `cd backend && pip install -r requirements-eval.txt && python -m eval.run_wer --models base small` (also `eval.run_bleu`, `eval.run_latency`) | T-26, T-27, T-28 |

Backend tests read `MOCK_MODELS=1` from `backend/tests/conftest.py` (after T-02). For a real-model run set `MOCK_MODELS=0` in `backend/.env`.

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
