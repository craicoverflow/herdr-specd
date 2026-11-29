---
name: specd-plan
description: Turns a specd spec into a plan and a tasks file, then creates and starts the Herdr tasks. Use when specs/<name>-spec.md exists and the work needs breaking into vertical slices that workers build in order. Writes plans/<name>-plan.md and plans/<name>-tasks.md with a model, effort and repo per task, runs herdr-task add with --after edges, and writes each task ID back into the tasks file.
---

# specd-plan

Fork of `planning-and-task-breakdown`. It reads one spec, slices the work vertically, chooses a
model, an effort and a repo for each task, writes the plan and tasks files, creates the Herdr tasks
itself, and records each task ID in the tasks file. Tasks are Herdr tasks: after dispatch Herdr owns
status, and the files never record it.

## When to use

- `specs/<name>-spec.md` exists and the work needs breaking into tasks.
- A task feels too big to start, or parts of the work can run in parallel.

Not for a one-file change with obvious scope. No spec yet: use `specd-spec` first.

## Where files live

- The spec folder is where you run. It holds `specs/` and `plans/`. It need not be a git repo.
- Spec, plan and tasks files stay in the spec folder. Never commit them to a code repo.
- Each task names the repo its worker builds in, as a `repo` path: absolute, or relative to the
  spec folder (`../app`). A task with no repo uses the spec folder when it is a git repo. When it
  is not, ask the user for the repo; that task waits (see "Waiting tasks").
- A worker runs in its own worktree of that repo and cannot read the spec folder. Its brief must
  stand alone (see "The task brief").

## Layout and naming

The three files share one prefix, the spec's file name without `-spec.md`. The prefix is
`<JIRA-ID>-<brief-description>`, or just `<brief-description>` when there is no Jira ID.

```text
specs/HS2-18-clean-home-guides-spec.md
plans/HS2-18-clean-home-guides-plan.md
plans/HS2-18-clean-home-guides-tasks.md
```

- Take the prefix, and the Jira ID in it, from the spec's file name, and never ask the user about a
  Jira ID. Never rename the spec or invent an ID. If the name has none, don't add one: leave `jira:`
  empty. If the file name and the spec's `jira:` frontmatter disagree, the file name wins: use its
  ID in the plan's and tasks file's `jira:` and say so in your reply. Ask the user first before
  renaming a spec that already has dispatched tasks.
- Create `plans/` if it is missing.
- Every file has Obsidian frontmatter (`type`, `jira`, `title`, `status`, `created`) and links to
  its neighbours with `[[wikilinks]]` by file name, no path or extension: spec to plan to tasks, and
  back. Names are unique, so links resolve by file name.
- Add `plan:` and `tasks:` links to the spec's frontmatter if they are missing. That is the only
  edit to the spec this skill makes.

## Model and effort

Choose a tier and an effort for every task, and write a one-line reason in the plan.

| Tier | Model | Alias | Use for |
|---|---|---|---|
| Trivial | Haiku | `haiku` | docs, renames, config, copy, mechanical edits with an obvious test |
| Standard (default) | Sonnet 5.5 | `sonnet` | most tasks |
| Complex | Opus 5.5 | `opus` | cross-cutting changes, unclear requirements, tricky refactors, concurrency, migrations |

- Effort is one of `low`, `medium`, `high`, `xhigh`, `max`. The default is `medium`. Raise it for
  ambiguity or risk; lower it for mechanical work. Effort applies to every model.
- When the call is close, go up one tier.
- Never Haiku for a task that touches more than one module.
- Ask the user first before giving `max` to more than one task, or Opus to more than half of the
  plan's tasks.

## Process

### 1. Read, read-only

Read the spec in full: objective, decisions, acceptance criteria, boundaries, open questions. Read
the AGENTS.md or CLAUDE.md of each repo the work touches, and the code it touches. Write no code. If
an open question blocks the slicing, ask the user. Otherwise carry on.

### 2. Map dependencies

Note what must exist before what: schema before API, contract before consumers. Foundations come
first. Two tasks that touch the same files can't run side by side (one goes `--after` the other).

### 3. Slice vertically

Build one complete, working path at a time, not one layer at a time.

- Bad: "all the schema", "all the endpoints", "all the UI", "wire it up".
- Good: "user can create an account (schema, API, UI)", then "user can log in".

Each slice leaves the system working and can be verified alone. Put high-risk slices first.

Size each task: XS (1 file), S (1-2), M (3-5), L (5-8), XL (8+). Break up anything L or bigger.
Break a task up when it needs more than one focused session, has more than three acceptance
criteria, touches two independent subsystems, or has "and" in its title. Add a checkpoint after
every two or three tasks: tests pass, it builds, the core flow works.

Then give each task its repo, model and effort (see "Where files live" and "Model and effort").

### 4. Write the plan file

Write `plans/<prefix>-plan.md` from the template below. It holds the architecture decisions, the
task sections, the checkpoints, the risks and the open questions. Each `### Task <n>` section (the heading is exactly that, with the title on a `**Title:**` line
below it, so `[[<prefix>-plan#Task <n>]]` links resolve) is the
full detail of one slice, with its model, effort and reason, and is what the tasks file links to.

### 5. Write the tasks file

Write `plans/<prefix>-tasks.md` from the template below, one line per task, with `repo`, `model`
and `effort` segments and no IDs yet.

When specd's plan agent runs this skill (specd's first message tells you where to save the plan
and the task list), stop here. The person reviews and edits both files in specd; "Approve plan"
then asks you to run step 6. Otherwise carry on, unless "Auto mode" says to ask first.

### 6. Create the Herdr tasks

You do this yourself, with no one to hand it to. Follow the coordinator rules:

- Re-read the tasks file now, and take each task's `repo`, `model` and `effort` from its line,
  never from memory: the person may have changed them. Use the grammar in "Tasks-line grammar".
  A line with no `model` or `effort` segment (an older tasks file): leave that flag off, so the
  folder's worker default applies, and tell the user.
- Resolve each `repo` to a folder. A relative path is relative to the spec folder. No `repo`
  segment: use the spec folder if it is a git repo; otherwise ask the user for the repo and do not
  create that task until they answer (see "Waiting tasks").
- Before the FIRST `herdr-task add`, check that EVERY prompt file is non-empty
  (`test -s "$TMP/task-<n>.md"`), because `--prompt-file` accepts an empty file without complaint.
  If any is empty, stop, say which, and create nothing. Checking all of them first means a re-run
  never adds a task twice.
- Check `herdr-task config --json` once per folder. If the project has no readable prefix set,
  mention it to the user. Never change settings without being asked.
- If the worker CLI (`settings.worker.agent` in that config) is not Claude, leave out `--model`
  and tell the user the tasks run on that CLI's own default model. Still pass `--effort`.
- Add every task first, in dependency order, then start them all. Never start a task twice. A
  queued task starts by itself later.
- Write each task's brief to its own file (a scratch location outside any repo) and pass it with
  `--prompt-file`. See "The task brief".
- Always add `--set review=off`. The PR bot reviews the pull request.
- Pass `--after <ref>` for each dependency, using the ref `herdr-task add` printed. Several are
  comma-separated: `--after HS2-3,HS2-4`. For a task in another folder, use the ID form herdr-task
  accepts for that folder (`WEB-2`, or `vm-b:HAT-12` for another machine).
- Capture each ref from the JSON result.

```sh
SPEC_DIR=$PWD
REPO=$(cd "$SPEC_DIR/../app" && pwd)    # from the line's `repo ../app`
A=$(herdr-task add "Show the spec list" --prompt-file "$TMP/task-1.md" \
      --set review=off --model sonnet --effort medium --folder "$REPO" --json | jq -r .ref)
B=$(herdr-task add "Show plan and tasks" --prompt-file "$TMP/task-2.md" --after "$A" \
      --set review=off --model haiku --effort low --folder "$REPO" --json | jq -r .ref)
for ID in $A $B; do
  herdr-task start "$ID" --folder "$REPO" --space "$SPACE" --parent "$HC_TERMINAL_ID" --json
done
# result: {ref, terminal, branch} when it started, or {ref, queued: true, reason: "after HS2-3"}
```

`$SPACE` and `$HC_TERMINAL_ID` come from the coordinator context (`hc get $HC_TERMINAL_ID`, labels
`herdr.space` or `herdr.coordinator.space`). If you don't run in one, add the tasks only, leave
starting them to the user, and say so.

Don't bypass the queue: Herdr runs a few tasks per folder at once and starts the rest itself. Use
`start --now` only if the user asks. If a start result says the first message wasn't sent, read
the terminal before doing anything, and never send the prompt twice blind.

In a terminal in auto mode there is no edit window: to change a queued task's model or effort, run
`herdr-task edit <ID> --model <alias> --effort <level>`.

#### Waiting tasks

A task with no repo, when the spec folder is not a git repo, is not created until the user answers.
Meanwhile:

- its plan section's `**Repo:**` field reads `needs repo`;
- its tasks line has the segment `needs repo` (after `repo` in the segment list) and no ID;
- tasks that come `after` it are held, because `--after` needs its ref; the other tasks are added
  and started as usual.

When the user answers: put the repo in the plan field and on the line, drop the `needs repo`
segment, create the task, write its ID back, and then create the tasks held behind it.

### 7. Write the IDs back

After the tasks exist, edit the tasks file so each line carries its ID and `after` edges, keeping
its `repo`, `model` and `effort`:

```text
- [ ] [[HS2-18-clean-home-guides-plan#Task 2]] · HS2-22 · after HS2-21 · repo ../app · model sonnet · effort medium
```

Set `status: dispatched` in the plan's and tasks file's frontmatter. That records that the tasks
exist, not how they are going. Then tell the user, in a line or two, which tasks run now and which
wait, by ID, and any task whose `--model` you left out. Don't commit, merge, push or accept
anything.

## Auto mode

By default, don't ask the user to confirm each task. Show the plan in your reply and create the
tasks. Ask first only in these cases:

- the user explicitly asks to approve each task, or the plan, before dispatch;
- an open question in the spec changes which tasks exist;
- a task has no repo and the spec folder is not a git repo;
- the plan gives `max` to more than one task, or Opus to more than half its tasks.

## After dispatch: Herdr is authoritative

- The tasks file records the title, the `after` edges, the repo, model and effort, and the Herdr
  task ID. It never records status: don't tick the checkbox, don't write "done" or "blocked".
- Look at status with `herdr-task list --folder "$REPO" --json` or `herdr-task show HS2-22`. If the
  file and Herdr disagree, Herdr is right.
- Never merge, accept or mark a task done. That is the user's call (`herdr-task accept`).
- Adding a task later: add it to both files and run `herdr-task add` again. Don't renumber existing
  tasks or IDs.

## The task brief

Every brief stands alone: the worker runs in its own worktree of the task's repo, has not read this
plan, and cannot read the spec folder. Put everything it needs in the brief. It must:

1. Say what the task is, in one paragraph, and name the files in scope and out of scope.
2. Tell the worker to follow the `specd-build` skill.
3. Inline the task's plan section: description, acceptance criteria, verification commands, and
   the spec's boundaries that apply to this task.
4. Include the repo rules that matter (from that repo's AGENTS.md or CLAUDE.md).
5. Name the spec and plan paths only as "source, not readable from your worktree". Never tell the
   worker to open them.
6. End with: "Commit as you go. Don't merge, push or start other agents. When the work is done and
   the checks pass, finish with `herdr-task ready`. Never merge or mark the task done."

Don't paste herdr-task's own ready command or Settings block: Herdr appends them to the brief.

Brief template:

````markdown
# <Task title>

<One paragraph: what this task delivers and why.>

Follow the `specd-build` skill.

## Scope
- In: <files and areas>
- Out: <what not to touch>

## Details
<The task's plan section, inlined: description, decisions and anything the worker needs.>

## Acceptance criteria
- [ ] <specific, testable condition>

## Verification
- [ ] `<command>`: <what passing means>

## Boundaries
- Always: <spec boundaries that apply>
- Never: <spec boundaries that apply>

## Repo rules
- <rules from AGENTS.md / CLAUDE.md that apply>

Source, not readable from your worktree: `specs/<prefix>-spec.md` and `plans/<prefix>-plan.md`,
section "Task <n>". This brief is the authority.

Commit as you go. Don't merge, push or start other agents. When the work is done and the checks
pass, finish with `herdr-task ready`. Never merge or mark the task done.
````

## Templates

### Plan file: `plans/<prefix>-plan.md`

````markdown
---
type: plan
jira: <JIRA-ID or empty>
title: <title>
status: draft
created: <YYYY-MM-DD>
spec: "[[<prefix>-spec]]"
tasks: "[[<prefix>-tasks]]"
---

# Plan: <title>

Spec: [[<prefix>-spec]] · Tasks: [[<prefix>-tasks]]

## Overview
<One paragraph on what is being built.>

## Architecture decisions
- <Decision and rationale>

## Tasks

### Task 1
**Title:** <title>
**Description:** <one paragraph>
**Acceptance criteria:**
- [ ] <testable condition>
**Verification:**
- [ ] <command or manual check>
**After:** <Task numbers, or None>
**Repo:** `<path, absolute or relative to the spec folder>`
**Files likely touched:** `<path>`
**Size:** XS | S | M
**Model:** haiku | sonnet | opus: <one-line reason>
**Effort:** low | medium | high | xhigh | max: <one-line reason>

### Checkpoint: after Tasks 1-3
- [ ] Tests pass and it builds
- [ ] Core flow works end to end

## Risks and mitigations
| Risk | Impact | Mitigation |
|---|---|---|
| <risk> | High / Med / Low | <strategy> |

## Open questions
- <question needing the user>
````

### Tasks file: `plans/<prefix>-tasks.md`

````markdown
---
type: tasks
jira: <JIRA-ID or empty>
title: <title>
status: draft
created: <YYYY-MM-DD>
spec: "[[<prefix>-spec]]"
plan: "[[<prefix>-plan]]"
---

# Tasks: <title>

Spec: [[<prefix>-spec]] · Plan: [[<prefix>-plan]]

Herdr owns status. This file lists the tasks and their IDs and never records progress: ask
`herdr-task list` or look in specd.

- [ ] [[<prefix>-plan#Task 1]] · repo ../app · model sonnet · effort medium
- [ ] [[<prefix>-plan#Task 2]] · repo ../app · model sonnet · effort medium
- [ ] [[<prefix>-plan#Task 3]] · repo ../web · model opus · effort high
````

After dispatch the same lines carry IDs and `after` edges:

```text
- [ ] [[<prefix>-plan#Task 1]] · HS2-21 · repo ../app · model sonnet · effort medium
- [ ] [[<prefix>-plan#Task 2]] · HS2-22 · after HS2-21 · repo ../app · model sonnet · effort medium
- [ ] [[<prefix>-plan#Task 3]] · WEB-4 · after HS2-21, HS2-22 · repo ../web · model opus · effort high
```

The checkbox stays unticked for good. The IDs above are examples: write the ones `herdr-task add`
returns.

#### Tasks-line grammar

specd reads these lines, so keep to this grammar exactly.

- A line is `- [ ] [[<prefix>-plan#Task <n>]]` followed by segments, each preceded by ` · `.
- A segment is one of:
  - the ID, matching `^[A-Z][A-Z0-9]*-\d+$` (`HS2-22`);
  - `after <ID>[, <ID>]`;
  - `repo <path>`;
  - `model <alias>` (`haiku`, `sonnet` or `opus`);
  - `effort <level>` (`low`, `medium`, `high`, `xhigh` or `max`);
  - `needs repo`: the task waits for the user to name a repo (see "Waiting tasks").
- Order does not matter, every segment is optional, and unknown segments are ignored, so old tasks
  files still parse. Write them in the order shown: ID, `after`, `repo`, `needs repo`, `model`, `effort`.

## Common rationalizations

| Rationalization | Reality |
|---|---|
| "I'll figure it out as I go" | Tasks go to separate workers. They can't. |
| "The tasks are obvious" | Write them down: it surfaces hidden `--after` edges. |
| "I'll tick the box when it's done" | Herdr owns status. A ticked box that disagrees is a bug. |
| "I'll make one XL task" | One worker session can't hold it. Slice it. |
| "Opus everywhere, to be safe" | Most tasks are Standard. Go up a tier only when the call is close. |
| "I remember what the plan said" | The person may have edited it. Re-read the tasks file at step 6. |
| "The worker can read the spec" | It can't from its worktree. Inline what it needs. |

## Verification

Before saying you're done, confirm:

- [ ] The spec, plan and tasks files share one prefix and link to each other with `[[wikilinks]]`
- [ ] All three have `type`, `jira`, `title`, `status`, `created` in the frontmatter
- [ ] Every task has acceptance criteria and a verification step, and is no bigger than M
- [ ] Every task has a repo, a model and an effort, each with a one-line reason in the plan
- [ ] Every `--after` edge in Herdr matches the `after` in the tasks file
- [ ] Every task was added with `--set review=off`, `--effort` and `--folder`, and `--model` unless
      the worker CLI is not Claude
- [ ] Every brief stands alone, says follow `specd-build`, names the spec and plan only as source
      not readable from the worktree, and ends with `herdr-task ready` without merging
- [ ] A waiting task (no repo, spec folder not a git repo) has `needs repo` in its plan `**Repo:**`
      field and on its tasks line with no ID, was not created, and its `after` dependents were held
      while the other tasks were added and started
- [ ] Every returned task ID is in the tasks file, and no status is recorded in it
- [ ] Nothing was committed to a code repo, merged, accepted or marked done
