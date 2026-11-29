---
type: spec
jira:
title: specd layout
status: draft
created: 2026-11-27
plan: "[[specd-layout-plan]]"
tasks: "[[specd-layout-tasks]]"
builds-on:
  - "[[specd-mvp-spec]]"
---

# Spec: specd layout

A Herdr layout for specd: specd lives in the right panel (in place of Shepherdr's Artifacts panel)
instead of opening as a tab; agent panes open in Terminal view, not Chat; and the coordinator and
workers start with instructions the user sets in specd's settings.

- **ID:** specd-layout
- **Builds on:** [[specd-mvp-spec]] (the mod this layout hosts)
- **Status:** round 3. Decisions approved, ready to plan.
- **Location note:** no root `SPEC.md` exists and this repo keeps specs in `specs/<ID>/`, so this
  follows the repo convention rather than the skill's default path.

## Objective

### Problem

- specd opens as a tab, so reviewing a spec means switching away from the agent that wrote it.
  It belongs in a panel beside the agent, but the Shepherdr layout is Herdr-owned (read-only,
  replaced on every start), so specd can't put itself in that layout's panel slots.
- In that layout every agent pane starts in Chat view (`pane-chat` header, `chat` mod). The user
  works in the terminal and has to switch each time.
- The coordinator and the workers specd dispatches start with whatever Herdr's templates give
  them. There is no place to give them standing instructions (a persona, house rules, how to report).
- The README covers the mod but not a layout, and has no step-by-step guides.

### Users

The primary user of specd-mvp: a developer running Claude Code agents in Herdr.app with Shepherdr.

### What it does

1. **A `specd` layout** (`layouts/specd.json`), cloned from `shepherdr` (version-pinned in
   `cloned_from`), with the Artifacts panel replaced by specd (Decision 4). Same sidebar, task tab
   bar (`tabs-tasks`) and Files/Changes/Tasks panels; the task layout is otherwise unchanged. All of
   specd (spec list, review, plan, dispatch) runs in the panel, beside the agent's terminal, and
   no longer opens as a tab in this layout.
2. **Terminal-first headers.** A cloned header mod, `pane-specd`, replaces `pane-chat` in the
   layout. Agent panes (Claude Code, Codex) open as terminals. The Chat/Terminal switch stays, so
   Chat is one click away, but it is never the starting state.
3. **Coordinator view unchanged.** The space's coordinator/assistant still opens in Chat (Herdr's
   mods), but it starts with the user's coordinator instructions (item 5).
4. **Install.** `scripts/link.sh` and RECIPE.md install the layout and the cloned mod(s) next to
   `mods/specd`; `layout.switch {name: "specd"}` selects it.
5. **Agent instructions in specd settings.** specd's settings grow from the diagram popover into a
   settings page with an **Agents** section holding two text fields:
   - **Coordinator instructions**: a default persona and standing instructions for the space's
     coordinator.
   - **Worker instructions**: the same for every worker specd dispatches through `herdr-task`.

   Each field has a user-wide default; a folder can override either one in `.specd/config.json`
   (the page shows which value applies and where it comes from). Empty means today's behaviour.
6. **README and guides.** A thorough README with screenshots, plus guides in `docs/guides/`
   (see Project structure).

specd still calls `herdr-task` for worktrees, queueing and workers. Only the UI home changes.

```mermaid
flowchart LR
  sw[layout.switch specd] --> L[layouts/specd.json]
  L --> side[sidebar: spaces-chat]
  L --> tabs[tabs-tasks]
  L --> main[main pane + pane-specd header: Terminal first]
  L --> panel[right panel: Files / Changes / Tasks / specd]
  panel --> mod[mods/specd: list, review, plan, dispatch]
  mod --> ht[herdr-task add / start + worker instructions]
  cfg[specd settings: Agents] --> ht
  cfg --> coord[coordinator: starts with coordinator instructions]
```

### Success criteria

- Switching to the `specd` layout shows specd in the right panel next to Shepherdr's Tasks board,
  with no Artifacts panel. The specd palette commands open specd in that panel, not as a new tab.
- specd is usable from the panel's 280px minimum to its 900px maximum: nothing is cut off or
  scrolls sideways, and the comment column folds under the document when the panel is narrow.
- A new task tab's agent shows a terminal; Chat is reachable via the header switch and the
  choice persists across restarts.
- All specd-mvp flows (review, comment, submit, approve, dispatch) work unchanged in the panel.
- Outside the `specd` layout, specd still opens as a tab, as it does today.
- With coordinator instructions set, a newly started coordinator has them before its first user
  message. With worker instructions set, every task specd dispatches carries them, and the dispatch
  preview shows that they will be sent. A folder override wins over the user default.
- A new user can install, switch to the layout, run one spec from draft to dispatch, and set agent
  instructions using only the README and guides. Every screenshot in them is taken from the live
  check.
- Installing and removing the layout leaves Herdr's shipped layouts, mods and templates untouched.

## Commands

```sh
sh scripts/syntax.sh                                   # existing JS syntax check
node --test test/                                      # existing headless tests
herdr-app check ~/.config/herdr-app/mods/specd         # mod check
herdr-app check ~/.config/herdr-app/mods/pane-specd    # cloned header check
sh scripts/link.sh                                     # link mods + layout into ~/.config/herdr-app
herdr-app do layout.switch '{"name":"specd"}'          # select it
```

## Project structure

```text
layouts/specd.json        # cloned from shepherdr; panels and header swapped        (new)
layouts/specd.svg         # settings preview                                          (new)
mods/pane-specd/          # cloned from pane-chat; terminal-first                    (new)
mods/specd/               # panel mode, width-aware UI, settings page with Agents   (changed)
scripts/link.sh           # also links layouts/ and mods/pane-specd                  (changed)
RECIPE.md                 # install steps for the layout and pane-specd              (changed)
README.md                 # rewritten: overview, screenshots, quick start, links     (changed)
docs/guides/install.md    # install, switch layout, switch back, uninstall           (new)
docs/guides/review.md     # new/adopt a spec, review rounds, submit, approve         (new)
docs/guides/dispatch.md   # plan approval, dispatch preview, Confirm, Tasks board    (new)
docs/guides/agents.md     # coordinator/worker instructions, folder overrides        (new)
docs/guides/troubleshooting.md # mmdc, herdr-task missing, layout not listed         (new)
docs/screenshots/         # layout, specd panel, terminal header, settings, guides   (changed)
test/layout.test.mjs      # layout JSON structure checks                             (new)
```

**README contents:** what specd and the layout are; a hero screenshot of the whole layout; a
quick start (install, switch layout, open a spec) in under ten lines; one screenshot per main flow
(specd panel, review round, dispatch preview, Agents settings, Terminal header); requirements;
what it runs and reads; links to each guide. Guides are task-shaped (numbered steps, each with the
expected result and a screenshot where the UI changes).

## Code style

Match the existing mods: plain ES modules, no build step, effects in `io/`, logic in `core/`.
The cloned `pane-specd` keeps its upstream code except the minimal change that makes Terminal the
default, so future diffs against `pane-chat` stay readable (record the source version in
`mod.json` `cloned_from`). Resolving which instructions apply (user default vs folder override)
and composing them into a worker's prompt is pure, in `core/`.

## Testing strategy

- **Headless (node --test):** layout JSON parses; every `content.mod` it names exists in
  `~/.config/herdr-app/mods` or this repo; ids are unique; no `artifacts` panel remains; the
  `tasks` stack and the specd block are present.
- **Logic:** whatever `pane-specd` uses to decide the initial view is a pure function with a unit
  test (agent pane opens → terminal; explicit toggle → chat). Instruction resolution: empty, user
  default only, folder override, both empty → unchanged worker prompt.
- **Live (test/e2e.md, per the herdr-live-mod-check memory):** link, switch layout, new task tab,
  screenshot the pane (Terminal) and the panel (specd), toggle to Chat and back; run a review
  round in the panel at 280px, the default 510px and 900px; run **specd: Open** from the palette
  and check it focuses the panel, not a new tab; set coordinator and worker instructions, start a
  coordinator and dispatch one task, and check both received them. The same run produces the
  README and guide screenshots.
- **Docs:** follow each guide from a clean `~/.config/herdr-app` copy; every step's expected result
  matches.

## Boundaries

- **Always:** keep the layout and cloned mod as files in this repo; record `cloned_from`; keep
  `herdr-app check` passing; keep specd-mvp behaviour identical in the panel; keep README
  screenshots current when the UI they show changes.
- **Ask first:** changing `tabs-tasks`, `spaces-chat`, `coordinator` or other Shepherdr mods (they
  would need cloning too); dropping the `herdr-task` dependency; adding anything to the user's
  `settings.json`.
- **Never:** edit Herdr's shipped layouts, mods or agent templates in place (they are replaced on
  start); commit work-specific tooling; make network requests.

## Decisions

1. **Coordinator:** stays in Chat and stays Herdr's (`coordinator`, `spaces-chat` uncloned). Only
   agent panes under `pane-specd` start in Terminal. It does get the user's coordinator
   instructions (What it does, item 5), applied without cloning the coordinator mod or editing
   Herdr's `assistant` template. How they reach it is a plan question: a user-level template
   override if Herdr supports one, otherwise specd sends them as the first message (`hc`) when it
   sees a new coordinator with no instructions yet.
2. **Panel width:** specd renders at the right panel's width (Shepherdr's default 510px; the user
   can drag it between 280 and 900px). The layout keeps those sizes. specd adapts instead: below
   roughly 640px the comment column folds under the document (selection and comment box first,
   pending comments after), diagrams fit the width and open full size on click as they do today,
   and the dispatch preview wraps long commands. The exact breakpoint is a plan question.
3. **Persistence:** a pane's Chat/Terminal choice persists across restarts. Terminal is only the
   starting state for a pane with no saved choice. (How the choice is stored is a plan question:
   `pane-chat` keeps it as the `herdr.chat` core label, which may already survive restarts.)
4. **specd is a panel, not a tab (approved).** In the `specd` layout all of specd runs in the
   right panel: the spec list is its home view, and opening a spec shows the review, plan and
   dispatch in the same panel, with a back control to the list. You review beside the agent's
   terminal instead of switching tabs. The palette commands (**specd: Open**, **New spec**,
   **Adopt spec**) switch the panel stack to specd and pass it their props instead of calling
   `tab.new`. In any other layout they open a tab as today, so the mod still works without this
   layout. (How the mod knows the panel slot exists is a plan question: the active layout's name,
   or whether a `specd` block is mounted.)
5. **Tasks board:** kept. The right-panel stack is Files, Changes, Tasks and specd; only
   Artifacts is dropped. specd *creates* tasks (spec, plan, dispatch preview, Confirm);
   Shepherdr's board *tracks* them (status, files, changes, PR). They don't overlap.
6. **Agent instructions storage:** user-wide defaults in specd's settings storage (where the
   diagram settings live today); per-folder overrides in `.specd/config.json`, which specd already
   reads. Worker instructions are prepended to the prompt file specd already writes for each
   dispatched task (`buildPrompt` in `core/dispatch.js`), so `herdr-task` needs no change.
