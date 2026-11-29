# Install specd and switch to the specd layout

By the end you have the `specd` mod and the `specd` layout installed, specd showing in the right
panel beside your agent, and you know how to go back or remove it.

You need Herdr with Shepherdr (`herdr-task` on `PATH`), `git`, and one of Claude Code, Codex or Cursor
for the skills. The full list is under [Requirements](../../README.md#requirements).

## 1. Install

```sh
git clone https://github.com/craicoverflow/herdr-specd
cd herdr-specd
sh scripts/link.sh
```

**Expected:** one `copied …` line per layout file and per mod folder (`specd`, `pane-specd`, `tabs-specd` and `workspace-chrome-specd`), a
note about symlinks, then one `linked …` line per skill and per skills folder (10 in all: five skills
in `~/.claude/skills`, five in `~/.codex/skills`):

```text
copied …/layouts/specd.json -> ~/.config/herdr-app/layouts/specd.json
copied …/layouts/specd.svg -> ~/.config/herdr-app/layouts/specd.svg
copied …/mods/pane-specd -> ~/.config/herdr-app/mods/pane-specd
copied …/mods/specd -> ~/.config/herdr-app/mods/specd
copied …/mods/tabs-specd -> ~/.config/herdr-app/mods/tabs-specd
copied …/mods/workspace-chrome-specd -> ~/.config/herdr-app/mods/workspace-chrome-specd
note: not symlinked, because Herdr doesn't hot-reload a symlinked mod; re-run 'npm run link' after edits
linked ~/.claude/skills/specd-build -> …/skills/specd-build
…
linked ~/.codex/skills/specd-spec -> …/skills/specd-spec
```

The script copies only into `layouts/` and `mods/` of `~/.config/herdr-app` (or `$HERDR_APP_HOME`)
and never touches Herdr's own layouts, mods or templates. The skills are symlinks into your clone:
`~/.claude/skills` is read by Claude Code and Cursor, `~/.codex/skills` by Codex, so the skills work
from any folder. If a real folder named `specd-…` is already there, `link.sh` skips it, says so and
exits 1 after finishing the rest.

**Skills only, as a Claude Code plugin** (no mod, no layout; use this *or* `link.sh`'s skills, not both):

```sh
claude plugin marketplace add craicoverflow/herdr-specd
claude plugin install herdr-specd@herdr-specd
```

**Expected:** `Successfully added marketplace: herdr-specd`, then `Successfully installed plugin:
herdr-specd@herdr-specd`.

Installing into a scratch home to try it out? Set `HERDR_APP_HOME` for `link.sh` only. `herdr-app do …`
then needs a window running with that home, so for the live window leave it unset.

Or ask your Herdr agent: *"add the mod at github.com/craicoverflow/herdr-specd"*; it follows
[RECIPE.md](../../RECIPE.md) and does the same.

Check the mod loaded:

```sh
herdr-app check ~/.config/herdr-app/mods/specd
```

**Expected:** `check passed: …/mods/specd`. If not, see [Troubleshooting](troubleshooting.md).

## 2. Switch to the specd layout

```sh
herdr-app do layout.switch '{"name":"specd"}'
```

**Expected:** the window changes at once. Your agent is on the left, in the Terminal view, and the
right panel is a stack of panels. The panel opens on Tasks; pick specd from the panel icons at
the top right: **Specs** is the last button, after Files, Changes and Tasks. It shows the **Specs** list.

![The specd layout: the agent on the left, a spec open in the right panel](../screenshots/layout-hero.png)

The list, with `New spec…` and a Settings link:

![The specd panel's spec list](../screenshots/specd-panel-list.png)

From now on the command palette (`⌘⇧P`) commands **specd: Open** and **specd: New spec** focus this
panel instead of opening a tab.

## 3. Check an agent opens in Terminal

Open a new agent tab (for example Claude Code).

**Expected:** its header shows the **Chat | Terminal** switch with **Terminal** selected and the CLI
running. Click **Chat** for the chat view, **Terminal** to come back.

![Agent header with the Chat and Terminal switch](../screenshots/terminal-header.png)

## 4. Switch back

```sh
herdr-app do layout.switch '{"name":"shepherdr"}'
```

**Expected:** Shepherdr's own layout returns, with its Artifacts panel. Your specs and `.specd/`
files are untouched. Outside the `specd` layout, specd opens as a tab.

`layout.switch` with no name shows the next layout in turn.

## 5. Update

```sh
cd herdr-specd && git pull && sh scripts/link.sh
```

**Expected:** the same `copied …` lines. The mod reloads within a second.

## 6. Uninstall

```sh
sh scripts/link.sh --remove
```

**Expected:** a `removed …` line for each of `layouts/specd.json`, `layouts/specd.svg`,
`mods/specd`, `mods/pane-specd`, `mods/tabs-specd` and `mods/workspace-chrome-specd` that was there, and for each skill symlink that points into this
clone, and nothing else. Switch to another layout first
(step 4) if the `specd` layout is showing.

## Next

- [Review a spec](review.md)
- [The plan agent dispatches](dispatch.md)
- [Agent instructions](agents.md)
- [Troubleshooting](troubleshooting.md)
