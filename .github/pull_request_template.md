## Task

Task ID: T-__  (title: ______)

## What changed

<!-- 2-4 bullet points in plain English: what you added or changed, and why. -->

-

## How it was tested

<!-- Paste the verify command from the task and the output you got. Mention anything you could not test and why. -->

```text
command:
output:
```

Manual check (browser, real models, screenshots for UI work):

## Checklist

- [ ] The task's verify command passes and the output matches the expected output
- [ ] Only the files listed in the task were changed (or the plan says otherwise)
- [ ] Definition of done boxes ticked above. `docs/PLAN.md` is not edited in this PR; after the merge, set the row to `DONE` with a direct one-row push to `main`
- [ ] No `.env` file, API key, model file or recording was committed
- [ ] Names match `docs/DESIGN.md` and the task's Interfaces block
- [ ] Backend: `python -m pytest -q` and `ruff check .` pass / Frontend: `npm run lint`, `npm test`, `npm run build` pass
- [ ] CI is green
