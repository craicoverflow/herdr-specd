---
type: spec
jira:
title: Per-task model and effort
status: approved
created: 2026-11-29
plan: "[[task-model-effort-plan]]"
tasks: "[[task-model-effort-tasks]]"
builds-on:
  - "[[specd-skills-spec]]"
---

# Spec: Per-task model and effort

The coordinator picks a model and an effort level for each task when it plans the work, instead
of every worker running on Shepherdr's default. Review moves from the finished task to the spec,
and Dispatch moves out of the mod so the skill is the only place tasks get created.

## Objective

### Problem

- `specd-plan` runs `herdr-task add` with no `--model` or `--effort`, so every worker gets
  Shepherdr's default. A docs rename costs the same as a cross-cutting refactor, and a hard task
  gets less thinking than it needs.
- The mod's Dispatch (about 600 lines) creates tasks too, so any rule about models would have to
  live in two places.

### Users

A developer running Claude Code agents in Herdr, using a coordinator or Assistant to plan and
dispatch work.

### What it does

1. **Tier rubric in `specd-plan`.** For each task the coordinator picks a model:

   | Tier | Model | Use for |
   |---|---|---|
   | Trivial | Haiku 5.5 | Docs, renames, config, copy changes, mechanical edits with an obvious test. |
   | Standard (default) | Sonnet 5.5 | Most feature slices and bug fixes. |
   | Complex | Opus 5.5 | Cross-cutting changes, unclear requirements, tricky refactors, concurrency, migrations. |

2. **Effort per task.** The coordinator picks `low`, `medium`, `high`, `xhigh` or `max`. Default
   is `medium`. It raises effort for ambiguity or risk and lowers it for mechanical work.
3. **Recorded and overridable.** The choice and a one-line reason are written to the plan's task
   section. The tasks file shows `model` and `effort` on each line before dispatch, so the user
   can edit them. `specd-plan` reads the tasks file, not its own earlier pick, when it dispatches.
4. **Passed to Herdr.** `specd-plan` runs `herdr-task add ... --model <model> --effort <effort>`
   for every task.
5. **Dispatch leaves the mod.** The panel stops creating tasks. It keeps the spec list, plan and
   tasks view, and live status from `herdr-task`. "Approve plan" hands off to `specd-plan`
   (Decision 5).
6. **An agent reviews the spec, not the task.** After `specd-spec` writes a spec, a fresh agent
   reviews it before the user approves it. The per-task step of `specd-review` is removed from
   `specd-build`, and the skill becomes the spec reviewer (Decisions 8 and 9).
7. **specd opens in the right panel.** `specd: Open` shows the `specd` block in the layout's
   `panel-body` stack, beside Tasks, instead of opening a new tab (Decision 10).

## Decisions

1. **Coordinator decides, user can override.** The coordinator reads the whole spec and plan, so
   it is best placed to judge difficulty. The user keeps the last word by editing the tasks file
   before dispatch (Decision 3).
2. **Three tiers, medium default.** Matches how the user already works: Sonnet 5.5 usually,
   Haiku when trivial, Opus 5.5 when hard. A default of `medium` effort means a task with no
   reason to deviate costs the usual amount.
3. **Tasks file carries the choice.** Each line is
   `- [ ] [[plan#Task n]] · <ID> · after <ID> · model sonnet · effort medium`. Model and effort are
   configuration, not progress, so this does not break "Herdr owns status" from
   [[specd-skills-spec]] Decision 2. The reason lives in the plan, not the tasks file, to keep
   the tasks file short.
4. **When unsure, go up one tier, not down.** A wrong cheap pick wastes a whole task and a
   re-run. A wrong expensive pick wastes tokens. The skill says to choose the higher tier when
   the call is close, and never to pick Haiku for a task that touches more than one module.
5. **Remove Dispatch from the mod.** The skill already does everything Dispatch does and now also
   chooses models. Keeping both means two rubrics. The mod keeps review and live status, which
   the skill cannot show. This amends [[specd-skills-spec]] Decision 2 and its dispatch
   acceptance criteria, which the plan for this spec updates.
6. **Reviewer is untouched.** Tasks still run with `review=off` (specd-skills Decision 6), so
   `--reviewer-model` and `--reviewer-effort` are not set.
7. **Model names resolve at dispatch.** `herdr-task` accepts the short aliases `haiku`, `sonnet`
   and `opus`, so the skill passes those, and the tasks file shows them. `--effort` applies to
   every model, Haiku included. If the user's worker CLI is not Claude, the skill omits `--model`
   and says so, rather than passing a model the CLI cannot run.
8. **Review the spec with a fresh agent.** A wrong spec costs every task built from it, while a
   task's diff is already checked by the GitHub PR bot. `specd-spec` ends with a review by an
   agent that has not seen the interview, so it reads the spec as a worker would. It checks:
   acceptance criteria are testable, decisions have reasons, boundaries and out of scope are
   filled, nothing contradicts another spec it builds on, and a worker could start from it
   without asking questions. It returns blockers and suggestions, under about 30 lines. The
   author fixes blockers, the user approves. The review runs on Opus 5.5 at `high` effort, since
   it is one call that gates all the work. It never edits the spec.
9. **Drop the per-task self-check, repurpose `specd-review`.** The skill keeps its name but now
   reviews a spec, and `specd-spec` calls it (Decision 8). Its per-task text is rewritten, its
   step in `specd-build` is removed, and so is the `specd-review` line in the mod's `flow.js`. Workers still test, commit and
   finish with `herdr-task ready`, and the PR bot reviews the diff. This amends
   [[specd-skills-spec]] Decision 6 and its `specd-review` criterion.
10. **Open in the panel, with no new tab button.** Opening specd in a new tab popped up and then
    moved to the right. The `specd` layout already has a `specd` block in the `panel-body`
    stack, so `specd: Open` runs `layout.select {stack: "panel-body", child: "specd"}` and
    `layout.show {id: "panel"}`. Herdr's `tabs-tasks` mod draws the Files, Changes, Tasks and
    Artifacts buttons from a fixed list and is read-only, so there is no Specs button in the
    bar. Cloning `tabs-tasks` for one button would mean keeping a fork in step with Herdr.

## Commands

```text
Add task:   herdr-task add "<title>" --prompt-file <file> --after <ref> --set review=off --model sonnet --effort medium --folder "$REPO" --json
Edit task:  herdr-task edit <ID> --model opus --effort high --folder "$REPO"
Show task:  herdr-task show <ID> --folder "$REPO" --json
Test:       npm test
Link:       npm run link
```

## Project structure

```text
mods/specd/mod.json          → `specd: Open` selects the panel instead of `tab.new`
skills/specd-plan/SKILL.md   → the rubric, the tasks-file format, the add command
skills/specd-spec/SKILL.md   → the spec-review step
skills/specd-build/SKILL.md  → the self-check step is removed
skills/specd-review/         → rewritten as the spec reviewer; no longer a task self-check
core/, io/, ui/, main.js     → mod code; Dispatch parts are removed
docs/, README.md, RECIPE.md  → updated to say Dispatch is the skill's job
specs/, plans/               → this spec, its plan and tasks
```

## Code style

Skill text stays provider-neutral (specd-skills Decision 7): "ask the user" and "run
`herdr-task ...`", with no tool names. Mod code follows the existing files' style.

## Testing strategy

- **Spec review:** run `specd-spec` on a spec with a planted flaw (an untestable criterion and an
  empty Out of scope). The review must name both.
- **Skill:** a dry run of `specd-plan` on a three-task spec: one trivial, one standard, one
  complex. Check each created task with `herdr-task show --json` for `model` and `effort`.
- **Mod:** existing unit tests for the spec list, plan and tasks readers keep passing after the
  dispatch code is removed. Add a test that a tasks file with `model` and `effort` on a line is
  still parsed (title, order, ID unchanged).
- **Live:** open the mod in Herdr and check the panel shows status and has no "Dispatch" action,
  and that `specd: Open` shows specd in the right panel with no new tab and no pop-up.

## Acceptance criteria

- [ ] `specd-plan` contains the tier rubric above, with a default of Sonnet 5.5 and `medium`.
- [ ] For a spec with one trivial, one standard and one complex task, `specd-plan` creates tasks
      whose `model` and `effort` differ accordingly, shown by `herdr-task show --json`.
- [ ] The plan records a one-line reason per task for its model and effort.
- [ ] The tasks file lists `model` and `effort` on each line before dispatch, and editing a value
      there changes what `specd-plan` passes to `herdr-task add`.
- [ ] `skills/specd-review/SKILL.md` describes reviewing a spec, and no longer mentions a task,
      `herdr-task ready` or acceptance criteria met by a diff.
- [ ] `specd-spec` ends with a fresh-agent review of the spec before approval, and the review's
      output is under about 30 lines.
- [ ] On a spec with an untestable criterion and an empty Out of scope, the review reports both.
- [ ] The review does not edit the spec, and runs on Opus 5.5 at `high` effort.
- [ ] `specd-build` has no `specd-review` step, `flow.js` has no `specd-review` finish note, and
      workers finish with `herdr-task ready` after tests pass.
- [ ] [[specd-skills-spec]] Decision 6 and its `specd-review` criterion are amended to match.
- [ ] A task with no clear reason to deviate gets Sonnet 5.5 and `medium`.
- [ ] No task that touches more than one module is given Haiku.
- [ ] `specd-plan` passes the aliases `haiku`, `sonnet` or `opus`, and `--effort` for every task,
      Haiku included.
- [ ] If the worker CLI is not Claude, `specd-plan` omits `--model` and tells the user.
- [ ] The mod has no code that creates Herdr tasks: `core/dispatch.js`, `io/herdr-task.js`
      add path, `ui/dispatch.js`, and the dispatch parts of `ui/side.js`, `core/tasks.js` and
      `main.js` are gone, and `npm test` passes.
- [ ] `specd: Open` in the `specd` layout shows specd in the right panel, beside Tasks, creates no
      new tab, and does not move or close once shown.
- [ ] The mod still shows the spec list, plan, tasks and live status from `herdr-task`.
- [ ] "Approve plan" in the panel tells the user to run `specd-plan` (or sends it to the
      Assistant), and does not create tasks itself.
- [ ] The tasks file's `model` and `effort` never disagree with what Herdr shows after dispatch
      without the user having edited Herdr: changes in Herdr are what specd shows.
- [ ] [[specd-skills-spec]] Decision 2 and its dispatch criteria are amended to match.
- [ ] README, RECIPE and the dispatch guide say Dispatch is the skill's job.

## Boundaries

- **Always:** have the spec reviewed by a fresh agent before approval; record a reason for each task's model and effort; default to Sonnet 5.5 and
  `medium`; read model and effort from the tasks file at dispatch.
- **Ask first:** choosing `max` effort for more than one task in a plan; using Opus for more than
  half of a plan's tasks (probably the slices are wrong); removing mod code beyond Dispatch.
- **Never:** let the spec reviewer edit the spec; pick Haiku for a task that touches more than one module; set the reviewer's model or
  effort; change a running task's model; merge, accept or mark done from a skill.

## Open questions

- How does the spec reviewer get a fresh context in a provider-neutral skill? Options: a subagent
  where the CLI has one, or a `herdr-task` run for the review. Decide when planning.
- Does the spec reviewer also check the plan and tasks files when they exist? Assumed spec only.
- Should the panel's "Approve plan" send the command to the Assistant, or only show it? Defaulting
  to showing it unless the Assistant handoff is cheap.
- Does the Dispatch guide need rewriting or deleting? Assumed deleting if nothing else uses it.

## Out of scope

- Setting the reviewer's model or effort on tasks, or any review of a task's diff beyond the PR bot.
- Reviewing the plan or tasks files with an agent.
- A Specs button in the tab bar (needs a fork of Herdr's `tabs-tasks`).
- Layouts other than `specd`: with no `specd` block in `panel-body`, `specd: Open` falls back to
  a new tab.
- Changing a running task's model.
- Choosing a CLI per task (Codex vs Claude).
- Cost tracking or budgets per task.
- Auto-escalating a failed task to a higher tier.
