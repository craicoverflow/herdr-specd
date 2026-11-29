---
name: specd-plan
description: Turns a specd spec into a plan and a tasks file, then creates and starts the Herdr tasks. Use when specs/<name>-spec.md exists and the work needs breaking into vertical slices that workers build in order. Writes plans/<name>-plan.md and plans/<name>-tasks.md, runs herdr-task add with --after edges, and writes each task ID back into the tasks file.
---

# specd-plan

Fork of `planning-and-task-breakdown`. It reads one spec, slices the work vertically, writes the
plan and tasks files, creates the Herdr tasks itself, and records each task ID in the tasks file.
Tasks are Herdr tasks: after dispatch Herdr owns status, and the files never record it.

## When to use

- `specs/<name>-spec.md` exists and the work needs breaking into tasks.
- A task feels too big to start, or parts of the work can run in parallel.

Not for a one-file change with obvious scope. No spec yet: use `specd-spec` first.

## Layout and naming

The three files share one prefix, the spec's file name without `-spec.md`. The prefix is
`<JIRA-ID>-<brief-description>`, or just `<brief-description>` when there is no Jira ID.

```text
specs/HS2-18-clean-home-guides-spec.md
plans/HS2-18-clean-home-guides-plan.md
plans/HS2-18-clean-home-guides-tasks.md
```

- Take the prefix from the spec's file name. Never rename it or invent a Jira ID. If the spec has
  none, don't add one. Ask the user first before renaming a spec that already has dispatched tasks.
- Create `plans/` if it is missing.
- Every file has Obsidian frontmatter (`type`, `jira`, `title`, `status`, `created`) and links to
  its neighbours with `[[wikilinks]]` by file name, no path or extension: spec to plan to tasks, and
  back. Names are unique, so links resolve by file name.
- Add `plan:` and `tasks:` links to the spec's frontmatter if they are missing. That is the only
  edit to the spec this skill makes.

## Process

### 1. Read, read-only

Read the spec in full: objective, decisions, acceptance criteria, boundaries, open questions. Read
the repo's AGENTS.md or CLAUDE.md and the code the work touches. Write no code. If an open
question blocks the slicing, ask the user. Otherwise carry on.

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

### 4. Write the plan file

Write `plans/<prefix>-plan.md` from the template below. It holds the architecture decisions, the
task sections, the checkpoints, the risks and the open questions. Each `### Task n` section is the
full detail of one slice and is what the tasks file links to.

### 5. Write the tasks file

Write `plans/<prefix>-tasks.md` from the template below, one line per task and no IDs yet.

### 6. Create the Herdr tasks

You do this yourself, with no one to hand it to. Follow the coordinator rules:

- Add every task first, in dependency order, then start them all. Never start a task twice. A
  queued task starts by itself later.
- Check `herdr-task config --json` once. If the project has no readable prefix set, mention it to
  the user. Never change settings without being asked.
- Write each task's prompt to its own file (a scratch location, not committed) and pass it with
  `--prompt-file`. See "The task prompt".
- Always add `--set review=off`. specd's own light self-check (`specd-review`) replaces Herdr's
  reviewer, so Herdr's must not also run.
- Pass `--after <ref>` for each dependency, using the ref `herdr-task add` printed. Several are
  comma-separated: `--after HS2-3,HS2-4`.
- Capture each ref from the JSON result.

```sh
REPO=$(git rev-parse --show-toplevel)
A=$(herdr-task add "Show the spec list" --prompt-file "$TMP/task-1.md" \
      --set review=off --folder "$REPO" --json | jq -r .ref)
B=$(herdr-task add "Show plan and tasks" --prompt-file "$TMP/task-2.md" \
      --after "$A" --set review=off --folder "$REPO" --json | jq -r .ref)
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

### 7. Write the IDs back

After the tasks exist, edit the tasks file so each line carries its ID and `after` edges:

```text
- [ ] [[HS2-18-clean-home-guides-plan#Task 2]] · HS2-22 · after HS2-21
```

Set `status: dispatched` in the plan's and tasks file's frontmatter. That records that the tasks
exist, not how they are going. Then tell the user, in a line or two, which tasks run now and which
wait, by ID.

### 8. Commit

Commit the plan and tasks files. Don't merge, push or accept anything.

## Auto mode

By default, don't ask the user to confirm each task. Show the plan in your reply and create the
tasks. Ask first only in these cases:

- the user explicitly asks to approve each task, or the plan, before dispatch;
- the spec has no Jira ID in its name and the user hasn't said whether there is one;
- an open question in the spec changes which tasks exist.

## After dispatch: Herdr is authoritative

- The tasks file records the title, the `after` edges, the acceptance criteria (in the plan) and
  the Herdr task ID. It never records status: don't tick the checkbox, don't write "done" or
  "blocked".
- Look at status with `herdr-task list --folder "$REPO" --json` or `herdr-task show HS2-22`. If the
  file and Herdr disagree, Herdr is right.
- Never merge, accept or mark a task done. That is the user's call (`herdr-task accept`).
- Adding a task later: add it to both files and run `herdr-task add` again. Don't renumber existing
  tasks or IDs.

## The task prompt

Every generated prompt is self-contained: the worker has not read this plan. It must:

1. Say what the task is, in one paragraph, and name the files in scope and out of scope.
2. Tell the worker to follow the `specd-build` skill.
3. Reference the spec by path (`specs/<prefix>-spec.md`) and the plan section by path
   (`plans/<prefix>-plan.md`, `### Task n`), and say which acceptance criteria this task meets.
4. List the acceptance criteria and the exact verification commands.
5. Include the repo rules that matter (from AGENTS.md or CLAUDE.md).
6. End with: "Commit as you go. Don't merge, push or start other agents. When the work is done and
   the checks pass, finish with `herdr-task ready`. Never merge or mark the task done."

Don't paste herdr-task's own ready command or Settings block: Herdr appends them to the brief.

Prompt template:

````markdown
# <Task title>

<One paragraph: what this task delivers and why.>

Follow the `specd-build` skill.

Spec: `specs/<prefix>-spec.md`. Plan: `plans/<prefix>-plan.md`, section "Task <n>". Read both
first.

## Scope
- In: <files and areas>
- Out: <what not to touch>

## Acceptance criteria
- [ ] <specific, testable condition>

## Verification
- `<command>`: <what passing means>

## Repo rules
- <rules from AGENTS.md / CLAUDE.md that apply>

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

### Task 1: <title>
**Description:** <one paragraph>
**Acceptance criteria:**
- [ ] <testable condition>
**Verification:**
- [ ] <command or manual check>
**After:** <Task numbers, or None>
**Files likely touched:** `<path>`
**Size:** XS | S | M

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

- [ ] [[<prefix>-plan#Task 1]] · HS2-21
- [ ] [[<prefix>-plan#Task 2]] · HS2-22 · after HS2-21
- [ ] [[<prefix>-plan#Task 3]] · HS2-23 · after HS2-21, HS2-22
````

Before dispatch the lines have no ID (`- [ ] [[<prefix>-plan#Task 1]]`). After it, each line is
`- [ ] [[plan#Task n]] · <ID>` followed by ` · after <ID>[, <ID>]` when it has dependencies. The
checkbox stays unticked for good. The IDs above are examples: write the ones `herdr-task add`
returns.

## Common rationalizations

| Rationalization | Reality |
|---|---|
| "I'll figure it out as I go" | Tasks go to separate workers. They can't. |
| "The tasks are obvious" | Write them down: it surfaces hidden `--after` edges. |
| "I'll tick the box when it's done" | Herdr owns status. A ticked box that disagrees is a bug. |
| "I'll make one XL task" | One worker session can't hold it. Slice it. |

## Verification

Before saying you're done, confirm:

- [ ] The spec, plan and tasks files share one prefix and link to each other with `[[wikilinks]]`
- [ ] All three have `type`, `jira`, `title`, `status`, `created` in the frontmatter
- [ ] Every task has acceptance criteria and a verification step, and is no bigger than M
- [ ] Every `--after` edge in Herdr matches the `after` in the tasks file
- [ ] Every task was added with `--set review=off`
- [ ] Every task prompt says follow `specd-build`, names the spec by path and ends with
      `herdr-task ready` without merging
- [ ] Every returned task ID is in the tasks file, and no status is recorded in it
- [ ] Nothing was merged, accepted or marked done
