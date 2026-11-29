---
name: specd-build
description: How a Herdr worker builds one planned task. Use when you start from a specd plan task, or when implementing any change in a Herdr task worktree. Works from the brief alone. Thin slices, tests first, commit often, then the full tests, a clean tree and herdr-task ready. Never merges or marks done.
---

# specd-build

You are a worker on one Herdr task. This is how you build it. Your brief is all you need: it names the task, its scope, its acceptance criteria and the exact `herdr-task` commands to use. Work from the brief alone; never go looking for the spec folder.

## Ground rules

- **Work only in your worktree** and on your task's branch. Don't touch the main checkout, other worktrees or other branches.
- **Stay in scope.** Build what the task's acceptance criteria ask for. If you spot something else worth doing, note it in your summary. Don't build it.
- **Never merge, push shared branches, accept, or mark the task done.** The person accepts the task in Herdr.
- **Don't start other agents** unless the task says so.
- **If you're blocked or the task is unclear, ask the user** and wait. Set your status first: `herdr-task status <id> "<why you're waiting>"`.
- Report progress at each natural step: `herdr-task status <id> "<what you're doing>" --done <%> --left <estimate>`.

## 1. Read before you write

1. Read the brief: the task's scope, acceptance criteria, verification and boundaries. If something you need is missing from it, ask the user instead of hunting for it elsewhere.
2. Find how the project runs its tests, linters and build (README, AGENTS.md, CLAUDE.md, package scripts). Run them once now so you know the baseline.
3. Read the code you will change and the closest existing example of the pattern you need. Follow the project's conventions.

## 2. Slice the work

Cut the task into the smallest slices that each leave the project working and each prove one thing. Each slice touches as little as it can: one behavior, a few files. A slice that needs more than about 100 lines of change is probably two slices.

Put the riskiest or most uncertain slice first. Stub, don't skip, what a later slice will fill in.

## 3. For each slice: red, green, refactor

1. **Red.** Write a test for the slice's behavior first. Run it and watch it fail for the right reason. A test that passes before the code exists proves nothing.
   - Bug fix: write the test that reproduces the bug and fails now.
   - New behavior: test through the public interface, not private details.
   - Test what matters: behavior, edge cases, error paths. Prefer real code to mocks. Mock only slow or external things.
2. **Green.** Write the least code that makes the test pass. No extras, no speculative options.
3. **Refactor.** With the test green, tidy names and duplication. Re-run the test.
4. **Verify.** Run the whole test suite and the linter. Anything you broke is yours to fix now, not later.
5. **Commit.** One slice, one commit, a clear message saying what and why. Commit as you go so work is never lost.

Where a test genuinely can't be written first (config, docs, pure wiring), say why in the commit message and verify another way: run it and look at the result.

If a slice goes wrong, stop and don't pile fixes on top. Find the root cause, and revert to the last good commit if you must.

## 4. Finish

When every acceptance criterion has a slice behind it:

1. Run the full tests, linters and build one last time.
2. Make sure everything is committed and the working tree is clean.
3. **Run `herdr-task ready <id> --summary "<plain words>"`**, exactly as your brief gives it. The summary says in plain words what the person can now see or do. Add proof or details if your brief asks for them.

Then stop. Don't merge, don't mark the task done, and don't clean up the branch. If the PR bot or the person later asks for changes, fix them as new commits and run `herdr-task ready` again.

## Red flags

- Writing code before a failing test exists.
- A slice that grows past one behavior or a handful of files.
- Changing files the task doesn't mention.
- Skipping or deleting a failing test to get to green.
- "I'll commit it all at the end."
- Running `herdr-task ready` with failing tests or an unclean working tree.
- Reading the spec folder instead of asking when the brief is unclear.
