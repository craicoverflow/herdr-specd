# specd

One spec-driven workflow for agents in [Herdr](https://herdr.dev): a set of skills that take an idea
to a spec, a plan and Herdr tasks, and a Herdr mod that lets you review the spec and plan like a
pull request and watch the tasks build.

- **The skills** (`skills/`) are the workflow. They work in Claude Code, Codex and Cursor.
- **The `specd` mod** is the panel: the Specs list, the review view, live task status and the
  settings page.
- **The `specd` layout** is Shepherdr's task layout with specd's **Specs** tab in the right panel in
  place of Artifacts, and agents opening in Terminal instead of Chat. Its chrome is made of clones
  (see [The specd layout's mods](#the-specd-layouts-mods)).

![The specd layout: your agent on the left, a spec under review on the right](docs/screenshots/layout-hero.png)

## The workflow

| Step | Skill | What it does |
|---|---|---|
| 1 | `specd-interview` | The front door. Asks one question at a time until the intent is clear, then writes the spec. Skip it when you already know what you want. |
| 1 | `specd-spec` | Writes the spec file. `specd-interview` ends here; you can also start here. |
| 2 | `specd-plan` | Writes the plan and the tasks file in the spec folder, choosing a model, an effort and a `repo` for each task. On **Approve plan** it creates the Herdr tasks with `herdr-task add --after` and writes each task ID back into the tasks file. |
| 3 | `specd-build` | What each worker follows: thin slices, tests first, commit often, then `herdr-task ready`. A worker never merges. |
| 1 | `specd-review` | The spec reviewer. `specd-spec` calls it in a fresh agent before you approve the spec. |

You run `specd-interview` or `specd-spec`, review the spec in the panel, then run `specd-plan`.
Workers started from the plan's tasks run `specd-build`. Invoke a skill by its name: `/specd-spec` in
Claude Code and Cursor, `$specd-spec` in Codex.

### The fixed layout

specd reads one file layout and nothing else. The name is `<JIRA-ID>-<brief-description>`, without
the Jira prefix when there is none:

```text
specs/HS2-18-clean-home-guides-spec.md
plans/HS2-18-clean-home-guides-plan.md
plans/HS2-18-clean-home-guides-tasks.md
```

Every file has Obsidian frontmatter (`type`, `jira`, `title`, `status`, `created`) and links to its
neighbours with `[[wikilinks]]`. After the tasks are created, `herdr-task` owns their status; the
tasks file keeps titles, `--after` edges, acceptance criteria and the Herdr task ID, and specd shows
live status from Herdr, never from the file. [`examples/checkout`](examples/checkout) is a complete
set.

## Quick start

One command installs specd, or, when it is already installed, pulls the latest and installs that. Run
it again whenever you want to update; it is safe to repeat.

```sh
curl -fsSL https://raw.githubusercontent.com/craicoverflow/herdr-specd/main/scripts/install.sh | bash
```

It clones to `~/.local/share/herdr-specd` (`SPECD_DIR` changes that), runs `link.sh` for the mods,
layouts and skills, and switches Herdr to the `specd-herdr` layout (`SPECD_LAYOUT=none` leaves your
layout alone). Run from a clone (`sh scripts/install.sh`) it updates that clone instead. If the clone
has uncommitted changes it is not pulled, and the install uses what is there.

By hand, the same steps:

```sh
git clone https://github.com/craicoverflow/herdr-specd && cd herdr-specd
sh scripts/link.sh                                     # install the mods, the layout and the skills
herdr-app do layout.switch '{"name":"specd-herdr"}'    # plain Herdr + the specd panel (no Shepherdr needed)
```

**Shepherdr is optional.** `specd-herdr` is Herdr's own layout with specd in the right panel (open it
with **specd: Open**), so New space, tabs and settings are Herdr's. The `specd` layout (Shepherdr's task
layout plus specd) needs Shepherdr's mods installed; switch to it only if you have them.
Without Shepherdr, **Approve spec** starts its own plan agent (no Assistant needed), and **Approve plan**
and the live Build view need `herdr-task`; without it Approve plan says so and changes nothing.

`link.sh` copies the mods and layout into `~/.config/herdr-app` and symlinks each `skills/*/` into
`~/.claude/skills` (read by Claude Code and Cursor) and `~/.codex/skills` (Codex). The symlinks
point into your clone, so editing a skill there changes it everywhere. A real folder with the same
name is never overwritten: it is reported and `link.sh` exits 1 after doing the rest.

**As a Claude Code plugin instead** (skills only: no mod, no layout):

```sh
claude plugin marketplace add craicoverflow/herdr-specd
claude plugin install herdr-specd@herdr-specd
```

or `/plugin marketplace add …` and `/plugin install …` inside Claude Code. Use one install method,
not both.

Then pick **Specs** from the panel buttons at the top right and click **New spec…**. Step by step,
with what you should see: [Install guide](docs/guides/install.md).

## The main flows

**The Specs panel.** Your specs (every `specs/*-spec.md`), their phase, pending comments and task
counts. **New spec…** and **Adopt spec…** are at the top, **Settings** at the top right.

![The specd panel's spec list](docs/screenshots/specd-panel-list.png)

**Review round.** Select text, comment, build a pending review, **Submit** it as one message to the
agent that owns the file. The panel folds to one column when narrow. Guide: [Review a
spec](docs/guides/review.md).

![A spec under review in the panel](docs/screenshots/review-510px.png)

**Approve spec hands off to an Assistant.** With no pending comments, **Approve spec** does not start
an agent of its own. It asks you which Assistant should write the plan, then sends it the request
with `/specd-plan`. The Assistant writes the plan and the tasks files and stops. **Approve plan**
asks the same Assistant to create and start the tasks.

The picker lists the agents you have open, grouped by space: the spec's own space first, then
**Other spaces**. Each row reads `<space> · <tab> · <agent>`, and the Assistant the spec already has
is selected. An agent that has closed is left out.

**Plan and tasks.** Specs, plans and tasks files live in the spec folder (for example a personal wiki), never in a code repo; each task names its `repo`. `specd-plan` picks a model (Haiku, Sonnet 5.5 or Opus 5.5) and an effort per task. `specd: Open` shows specd in the right panel. Guide: [The plan agent dispatches](docs/guides/dispatch.md).

**Settings.** The specd settings page has two sections, **Agents** and **Diagrams**. Open it with
**⚙ Settings** in the Specs list or in a spec's review, or with the **specd** row in the footer
(it opens for the active space's folder). **Agents** holds the instructions for the workers and
coordinators specd starts: your default, or an override per folder. Guide: [Agent instructions](docs/guides/agents.md).

![Settings, Agents section](docs/screenshots/agents-settings.png)

**Shepherdr's settings.** specd's settings page is not Shepherdr's. To reach Shepherdr's own
settings, switch to its layout and open them there, then switch back:

```sh
herdr-app do layout.switch '{"name":"shepherdr"}'      # Shepherdr's layout, with its own settings
herdr-app do layout.switch '{"name":"specd"}'          # back to specd
```

**Terminal header.** In the layout, agents open in Terminal, with Chat one click away.

![Agent header with the Chat and Terminal switch](docs/screenshots/terminal-header.png)

## The specd layout's mods

The layout is built from four mods. Only `specd` is specd's own code; the other three are clones
of Shepherdr's mods, so they follow Shepherdr's look. Each clone's header names the upstream mod
and version it came from, and its changes sit in marked `specd:` blocks; everything else is the
upstream file.

- **`specd`**: the panel (the Specs list, review, Build, the settings page and the agent picker).
- **`tabs-specd`**: a clone of `tabs-tasks`, the tab bar. Its panel buttons are Files, Changes, Tasks
  and **Specs**, with no Artifacts button. Its commands are `tabs-specd.<command>`.
- **`workspace-chrome-specd`**: a clone of `workspace-chrome-shepherdr`, the footer. It keeps Herdr's
  Settings row and adds a **specd** row; the Shepherdr and Add machine rows are gone.
- **`pane-specd`**: the agent header, with the Chat | Terminal switch.

## What the mod does

- **Review like a PR.** Every round is kept: the next round marks `NEW` and `CHANGED` sections and
  shows whether last round's comments are anchored, moved or outdated.

  ![Round 2 with NEW marks and a sequence diagram](docs/screenshots/round-2.png)
- **Diagrams.** Mermaid fences render as pictures (click one to open it full size).
- **Phases.** A spec goes `spec → plan → build → done`. Approving the spec sends the Assistant you
  pick `/specd-plan`. Workers get `specd-build` in their first message.
- **Live task status.** The Build view reads the tasks file and lists each task with Herdr's state, polled every 10 s
  while the window is visible.

The round-2 picture was taken when specd still opened as a tab; the review works the same in the panel.

Outside the `specd` layout specd still works: it opens as a tab. Palette (`⌘⇧P`): **specd: Open**,
**specd: New spec**. The folder is the focused terminal's working directory.

## Requirements

- Herdr. For the Build view and **Approve plan**, also Shepherdr's `herdr-task` on `PATH` (written
  against Shepherdr 3.1.3); the `specd` layout needs Shepherdr's mods too. Spec and plan review work without it.
- One of Claude Code, Codex or Cursor to run the skills. The mod starts its own agents with Claude
  Code (`claude` on `PATH`).
- `mmdc` (mermaid-cli) for diagrams. Optional: without it diagrams show as source. Setup (reusing
  your Chrome, no 150 MB download) is in [Troubleshooting](docs/guides/troubleshooting.md#diagrams-show-as-source-mmdc-missing).

## What it runs and reads

specd runs `herdr-task` (Shepherdr, when installed), `hc` (to message agents) and `mmdc`; it reads and writes
`specs/`, `plans/` and `.specd/` in the folder you open it in, and reads Claude Code's session
transcript (read only) to see whether the Assistant is in auto mode. It makes no network requests
of its own. `link.sh` writes into `~/.config/herdr-app/` (`layouts/specd.*`, `layouts/specd-herdr.json`, and `mods/specd`,
`mods/pane-specd`, `mods/tabs-specd` and `mods/workspace-chrome-specd`) and the specd skill symlinks
in `~/.claude/skills` and `~/.codex/skills`, and nothing else; `sh scripts/link.sh --remove` takes
exactly those out again.

## Guides

- [Install, switch layout, switch back, uninstall](docs/guides/install.md)
- [Review a spec](docs/guides/review.md)
- [The plan agent dispatches](docs/guides/dispatch.md)
- [Agent instructions](docs/guides/agents.md)
- [Troubleshooting](docs/guides/troubleshooting.md): `mmdc` missing, `herdr-task` missing, layout
  not listed, specd opens as a tab, panel too narrow, instructions not applied

## Try it on the example

[`examples/checkout`](examples/checkout) is a two-repo folder (`api/`, `web/`) with one spec,
`SHOP-42-saved-carts` (saved carts): `specs/SHOP-42-saved-carts-spec.md` with two mermaid diagrams,
and its plan and tasks under `plans/`.

```sh
cp -R herdr-specd/examples/checkout ~/checkout-demo && cd ~/checkout-demo
for r in api web; do
  mkdir -p $r && git -C $r init -q && git -C $r commit -q --allow-empty -m init
done
```

(On a machine with no git identity, add `-c user.name=demo -c user.email=demo@example.com` before
`commit`.) Open a terminal tab in `~/checkout-demo` (specd uses the focused terminal's folder), then
run **specd: Open**: `SHOP-42-saved-carts` is in the list. Open it and comment on a few lines.

## Develop

```sh
npm test          # node --test, no Herdr needed
npm run check     # herdr-app check on mods/specd, mods/tabs-specd and mods/workspace-chrome-specd
npm run link      # same as sh scripts/link.sh
```

Mod rule: never start async work from `render()`. The clones' changes are marked `specd:`, so a
re-clone of an upstream mod keeps them in view. The design is in
[specs/specd-mvp-spec.md](specs/specd-mvp-spec.md) and
[specs/specd-layout-spec.md](specs/specd-layout-spec.md) (specd was built with its own workflow);
[test/e2e.md](test/e2e.md) records what was checked by hand.

## Not done yet

Jira integration, multi-machine.

## License

[MIT](LICENSE).
