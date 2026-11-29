---
name: specd-review
description: Light self-check of a finished task before herdr-task ready. Use at the end of specd-build. Same session, no subagent or second CLI. Three questions - acceptance criteria met, anything out of scope touched, tests and linters pass. Output under about 20 lines. The GitHub PR bot does the heavy review.
---

# specd-review

A short self-check of your own finished work, run by you in this session just before `herdr-task ready`. A bot already reviews every GitHub PR, so don't try to be thorough. Catch the obvious misses.

**Do not** start a subagent, a second CLI or a separate reviewer. Do not write a long report. Read the diff yourself.

## Steps

1. Get the diff against the base branch (`git diff <base>...HEAD`) and the task's acceptance criteria (from the brief, or the spec and tasks file it links to).
2. Answer the three questions below, using the diff as evidence.
3. Fix anything that fails and commit. Then re-check only what you changed.
4. Print the result in the format below. Then go on to `herdr-task ready`.

## The three questions

1. **Acceptance criteria.** For each criterion, does the diff meet it? Name the file or test that shows it. A criterion you can't point at counts as not met.
2. **Scope.** Did the diff touch anything the task didn't ask for: unrelated files, drive-by refactors, formatting churn, stray debug code, files that hold secrets, files that belong to someone else's task? Revert it, or call it out.
3. **Checks.** Run the project's tests and linters now, not from memory. Do they pass? Say which commands you ran. If you can't run one, say so.

## Output

Under about 20 lines, in this shape:

```text
specd-review: <task id>
Criteria
  [x] <criterion, short>  <file or test>
  [ ] <criterion, short>  <what's missing>
Scope: clean | <files out of scope and what you did>
Checks: <command> pass | <command> FAIL (<one line>)
Verdict: ready | fixed N things, ready | not ready (<why>)
```

If the verdict is "not ready", don't run `herdr-task ready`. Fix it, or ask the user if you're blocked.

## Not your job

Security audits, performance profiling, style nitpicks and architecture debate are left to the PR bot. Only raise one of them if you see it break a criterion or lose someone's work.
