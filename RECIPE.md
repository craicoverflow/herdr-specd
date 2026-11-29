# specd

A spec-driven workflow for Herdr: five skills (interview or spec, plan, build, review) and a panel
for reviewing a spec and plan like a pull request, then watching the plan's tasks build in Shepherdr.
You see a spec rendered as a document, with mermaid diagrams drawn as pictures; you select a passage,
write a comment, and send all comments to the agent at once. The skills run in Claude Code, Codex
and Cursor.

![specd](preview.png)

## The workflow

1. `specd-interview` (or `specd-spec` directly) writes `specs/<name>-spec.md`.
2. You review the spec in the panel and approve it. `specd-plan` writes `plans/<name>-plan.md` and
   `plans/<name>-tasks.md`, creates one Herdr task per slice with `herdr-task add --after`, and writes
   each task's ID into the tasks file.
3. Each worker runs `specd-build` and finishes with `herdr-task ready`. Workers never merge.

`<name>` is `<JIRA-ID>-<brief-description>` (no Jira prefix when there is none). Files carry Obsidian
frontmatter and `[[wikilinks]]` to each other. The mod reads only this layout.

## What you see

One panel in the `specd` layout's right stack (or, in any other layout, a tab), themed from Herdr's
colors, a header and a body.

- **Spec list** (nothing selected): title "Specs" and a **New spec…** button. A table: ID, Title,
  Phase, Pending, Tasks. Empty: "No specs in this folder yet." Every `specs/*-spec.md` is listed;
  no other file is.
- **Review**: a header row (`‹ Specs`, the ID, `<phase> · <status> · round <n>`, a "Changed only · n"
  toggle after round 1, a diagram settings popover). The document in a scrolling column, split into
  pieces at every heading and around code and mermaid fences. Beside it (under it when the panel is
  narrow): **SELECTION**, **PENDING COMMENTS · n**, **LAST ROUND · n** (read-only cards tagged
  `anchored`, `moved?` or `outdated`), **Submit n comments** and **Approve spec / Approve plan** (Approve plan asks the Assistant to create and start the tasks)
  (disabled with the reason under it).
- **Margin marks** in rounds 2+: `NEW` or `CHANGED`.
- **Build**: tasks grouped by repo with their Herdr state and `n/m done`, read from the tasks file and `herdr-task`.
- **Specs tab**: the panel button after Tasks (the layout's tab bar, `tabs-specd`). It opens the spec list.
- **Settings**: the specd settings page, from **⚙ Settings** in the spec list or a review, or the footer's **specd** row (`workspace-chrome-specd`). Two sections: Agents (instructions for workers and coordinators) and Diagrams.
- **Shepherdr's settings**: not on this page. Switch to the `shepherdr` layout (`herdr-app do layout.switch '{"name":"shepherdr"}'`) and open them there.

## How it behaves

- **Phases**: `spec → plan → build → done`; status `drafting`, `review`, `approved`. Drafting means
  an agent is writing; the document appearing moves it to review.
- **New spec**: asks for the ID and what to build, then starts an agent whose first message runs
  `/specd-spec`. It writes `specs/<name>-spec.md`.
- **Comment**: selecting text shows its source lines (1-based, matching `sed -n`), the quote and an
  input; Enter adds. A selection never crosses two pieces.
- **Submit** sends one numbered message to the owner agent with `hc send`; if the owner's terminal is
  gone it opens a new agent tab whose first message is the review. The round is saved.
- **Approve spec** is disabled with pending comments. With none, it asks which Assistant to use, then sends it `/specd-plan`; specd starts no agent of its own. The picker lists open agents grouped by space (the spec's space first, `<space> · <tab> · <agent>`).
- **Status** comes from `herdr-task`, never from the tasks file. Build polls every 10 s only while
  the window is visible.
- **Diagrams**: source and a spinner, then a PNG; a failure or missing `mmdc` leaves the source with
  a note.
- The folder is watched; the list and the open document reload on change.

## Built from

- `skills/<name>/SKILL.md`: `specd-interview`, `specd-spec`, `specd-plan`, `specd-build`,
  `specd-review` (the spec reviewer). The open skill format that Claude Code, Codex and Cursor read. Provider-neutral:
  they say "ask the user" and "run `herdr-task ...`".
- `.claude-plugin/plugin.json` and `marketplace.json`: the Claude Code plugin install.
- `mods/specd/` (`mod.json`, `main.js`, `core/` pure logic, `io/`, `ui/`): palette entries
  `specd: Open` and `specd: New spec`. `mods/pane-specd/`: the Terminal-first agent header.
- `layouts/specd.json`, `layouts/specd.svg`: Shepherdr's layout with specd in the right stack.
- `mods/tabs-specd/` (clone of `tabs-tasks`, the tab bar with the Specs button), `mods/workspace-chrome-specd/` (clone of `workspace-chrome-shepherdr`, the footer with the specd row), `mods/pane-specd/` (the agent header). Each clone's header names its upstream mod and version; changes sit in `specd:` blocks.
- Programs run: `herdr-task` (add, start, list), `hc` (send, read), `mmdc` (mermaid-cli,
  `-p <puppeteer.json> -q -i in -o out -s 2 -b transparent -t dark|default`), `claude` (to start
  agents).
- Files read or written: the chosen folder's `specs/`, `plans/` and `.specd/` (state, rounds,
  config), and Claude Code's session transcript (read only, for the permission mode).

## Install and switch the layout

```sh
sh scripts/link.sh
```

copies every `layouts/*` into `$HERDR_APP_HOME/layouts` and every `mods/*` into `…/mods` (default
home `~/.config/herdr-app`), and symlinks every `skills/*/` into `~/.claude/skills` (Claude Code,
Cursor) and `~/.codex/skills` (Codex). Re-run it after pulling.

- Show the layout: `herdr-app do layout.switch '{"name":"specd"}'`. The panel opens on Tasks; pick
  specd from the panel icons.
- Switch back: `herdr-app do layout.switch '{"name":"shepherdr"}'`.
- Skills only, as a Claude Code plugin: `claude plugin marketplace add craicoverflow/herdr-specd`,
  then `claude plugin install herdr-specd@herdr-specd`.
- Uninstall: `sh scripts/link.sh --remove` deletes only `layouts/specd.json`, `layouts/specd.svg`,
  `mods/specd`, `mods/pane-specd` and the skill symlinks that point into this repo; nothing else is
  touched.

## Watch out

- Never start async work from `render()`: `cx.notify()` during render throws and the task dies
  silently. Start work in `init`, timers or commands.
- A mod folder reached through a symlink isn't hot-reloaded: copy it, and every save of a mod file
  reloads every copy, so batch edits.
- mmdc SVGs use `foreignObject` and native renderers drop the labels: use PNG at `-s 2`.
- `scroll_to_item` only scrolls whole children, which is why documents are split into pieces.
- Offsets are UTF-16; astral characters count as two. Anchor by quote, not only offset.
- `herdr-task add` never starts a task; `start` on an unfinished dependency queues it; `--after`
  must only get refs `add` returned.
- Comments can't span two sections or a diagram; no threads, no suggested changes.
- Needs `herdr-task` on `PATH`. A real folder named `~/.claude/skills/specd-*` blocks the symlink:
  `link.sh` reports it and exits 1.
- A clean machine has no git identity: `git commit` in the example's scratch repos needs
  `-c user.name=… -c user.email=…`.

## Done when

- `npm test` passes and `herdr-app check` passes on `mods/specd`, `mods/tabs-specd` and `mods/workspace-chrome-specd`.
- `sh scripts/link.sh` from a clean `HOME` lists `specd-build`, `specd-interview`, `specd-plan`,
  `specd-review` and `specd-spec` under both `~/.claude/skills` and `~/.codex/skills`, and
  `--remove` takes them out again.
- Installing the repo as a Claude Code plugin gives the same five skills.
- The spec list shows every `specs/*-spec.md` and no other file.
- A selection in a paragraph, a table cell and two list items gives lines matching `sed -n`.
- Submit sends one message to the owner and saves round 1; round 2 marks edited sections.
- Approve is disabled with a pending comment.
- Diagrams render in dark and light, and show as source when `mmdc` is missing.
