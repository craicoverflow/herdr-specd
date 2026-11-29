# End-to-end checklist: specd

What was checked by hand, newest first. `npm test` and `npm run check` cover the rest. A UI step needs
a person at the window: `herdr-app do` has no pointer or key input, so clicks and typing are marked
not run.

## specd skills workflow, 2026-11-29 (HS2-25)

Run against [specs/specd-skills-spec.md](../specs/specd-skills-spec.md)'s install criteria and every
command the README, RECIPE and install guide document. Each command ran from a clean `HOME`: a new
empty folder under the scratch directory, with `HOME` set to it and `HERDR_APP_HOME` unset, so the
real `~/.claude`, `~/.codex` and `~/.config/herdr-app` were never touched. Claude Code 2.1.x, Herdr
0.1.18, macOS Darwin 25.5.0.

- [x] **W1. `sh scripts/link.sh`.** Printed `copied` for `layouts/specd.json`, `layouts/specd.svg`,
  `mods/pane-specd` and `mods/specd`, the symlink note, then ten `linked` lines: `specd-build`,
  `specd-interview`, `specd-plan`, `specd-review` (the spec reviewer), `specd-spec` under both `~/.claude/skills` and
  `~/.codex/skills`, each symlinked into the repo's `skills/`. Exit 0. A second run exited 0.
- [x] **W2. `herdr-app check ~/.config/herdr-app/mods/specd`** in that home: `check passed`.
- [x] **W3. `sh scripts/link.sh --remove`.** One `removed` line for each of the two layout files,
  both mods and the ten skill links; the `skills` and `mods` folders were left empty. A second run
  printed nothing and exited 0.
- [x] **W4. Claude Code plugin from a local clone.** `claude plugin validate .` passed (with warnings
  about the plugin directory, none about this repo's files); `claude plugin marketplace add <clone>`
  and `claude plugin install herdr-specd@herdr-specd` succeeded in a clean home and `claude plugin list`
  showed `herdr-specd@herdr-specd` 0.1.0 enabled.
- [x] **W5. Claude Code plugin from GitHub.** `claude plugin marketplace add craicoverflow/herdr-specd`
  and `claude plugin install herdr-specd@herdr-specd` succeeded in a second clean home; the installed
  plugin's `skills/` held the same five skills. (The README's earlier `/plugin install herdr-specd
  --marketplace …` form was not valid and was replaced.)
- [x] **W6. README "Try it on the example".** `cp -R examples/checkout` and the two `git init` and
  `commit` lines gave `plans/SHOP-42-saved-carts-{plan,tasks}.md` and
  `specs/SHOP-42-saved-carts-spec.md` plus two repos. **Found:** in a home with no git identity the
  `commit` fails ("Author identity unknown"); the README now says to add `-c user.name=… -c
  user.email=…`, and with those the commands passed.
- [x] **W7. `npm run check`.** `check passed: mods/specd`.
- [ ] **W8. `npm test`.** 270 of 273 passed (268 of 273 in the clean home, where a layout test also
  needs the live `~/.config/herdr-app`). The 3 failures are fixture and state tests
  (`a spec with no record gets one from its files…`, `paths come from the name, whatever a record
  stored`, `fixture folder has two specs with state.json`). This task changed no code or test, and
  they fail on `main` too. Not fixed here.
- [ ] **W9. `herdr-app do layout.switch '{"name":"specd"}'` and the panel.** Not run: it needs a Herdr
  window with that home, and the person's own window was not to be switched. Unchanged since the
  layout run below.
- [ ] **W10. Running a skill from Claude Code, Codex and Cursor** (`/specd-spec`, `$specd-spec`).
  Not run: it needs each CLI's interactive session. Only the install was checked.

---

## specd layout

Run against [specs/specd-layout-spec.md](../specs/specd-layout-spec.md)'s success criteria and the live items
of its Testing strategy. Setup per the live-check protocol: back up `~/.config/herdr-app/mods/specd` and
`layouts/specd.json`, `npm run link`, `layout.switch {name: "specd"}`, a scratch space under `~/specd-e2e`
(two git repos `api/`, `web/`, the `examples/checkout` spec adopted by writing its `state.json`; never
`/private/tmp`), `herdr-app do specd.<cmd>`, `herdr-app shot`. Afterwards: the person's layout switched back
to `shepherdr`, scratch space closed, scratch folder deleted, backups restored, `herdr-app status` shows
`"errors": []`.

**Live run, 2026-11-28** (Herdr.app 0.1.18, Shepherdr layout 0.1.18 (`cloned_from`), Claude Code 2.1.332,
mmdc on `PATH`, macOS Darwin 25.5.0). Nothing that needs a click,
a drag or typing in the window was done (`herdr-app do` has no pointer or key input).

- [x] **L1. specd in the right panel, no Artifacts.** `layout.switch specd`, then `layout.select
  {stack: panel-body, child: specd}`: the panel shows the Specs list beside the agent's terminal, and the
  layout's panel stack is Files, Changes, Tasks, specd (`test/layout.test.mjs`, passes). Tasks board seen
  beside the agent in the same layout. `docs/screenshots/layout-hero.png`, `specd-panel-list.png`.
- [x] **L2. Palette commands focus the panel.** `tab.new {mod: "specd", props: {tab: true, folder}}` (the call
  all three palette commands make) while the `specd` layout was shown: the new tab closed itself within
  ~300 ms and the panel showed the list (a settings page that was open was reset too). Typing the command
  into the palette itself was not done.
- [x] **L3. 280 px.** `layout.resize {id: panel, px: 280}`: the review folds to one column, the comment
  column (selection, pending, Approve) sits under the document, no sideways scroll, nothing cut at the
  right edge. The document is a short scroll region there, so its last visible line is clipped by design.
  `docs/screenshots/review-280px.png`.
- [x] **L4. 510 px (default).** The same review in the default panel: one column, the comment column
  under the document. `review-510px.png`.
- [x] **L5. 900 px.** `px: 900`: document and comment column side by side, diagram fits and says "Click to
  open at full size"; the agent pane is squeezed to nothing, as the layout's min/max allow. Not kept as a doc
  screenshot.
- [x] **L6. A new agent tab opens in Terminal.** `tab.new {argv: ["claude"]}` in the demo space: header
  `Claude Code`, Terminal selected, the CLI running. `terminal-header.png`.
- [x] **L7. Chat is one click away, and back.** `pane-chat.toggle` (the Chat/Terminal switch's own
  command) on the focused agent pane gave the chat view; a second toggle brought the terminal back.
  `chat-via-switch.png`. **Slip:** the first toggle was sent while the person had their own tab focused
  and switched their agent pane to Chat; it was switched back at once, nothing lost. Later toggles were
  sent only after `space.select` + `tab.select` on the demo tab (read back from `herdr-app status`).
- [ ] **L8. The Chat/Terminal choice survives a Herdr restart.** Not run: restarting the window ends
  the person's session. Task 1's spike (plan.md) found the `herdr.chat` core label; unchecked here.
- [x] **L9. (Retired: the dispatch preview was removed; the plan agent dispatches.) Worker instructions show in Settings.** With `.specd/config.json` holding a worker
  instruction, `specd.spec-as-plan` shows "Worker instructions: from this folder (89 chars)" above the
  items. (Screenshot removed with the preview.)
- [ ] **L10. A dispatched task carries them, and the folder override beats the user default.** Not run:
  Approve plan would make the plan agent create and start real tasks in the person's Shepherdr. Covered by `test/dispatch.test.mjs`,
  `test/agents.test.mjs` and the Task 7/9 proofs; no live prompt file was read this run. The user default
  was empty here, so "folder wins" was not exercised live.
- [ ] **L11. A new coordinator receives the coordinator instructions before its first message.** Not run
  live here (needs a new space's Assistant to start; Task 9/12's proof covers it). The Agents page showed
  "Applies here: from this folder (98 chars)". `agents-settings.png`.
- [ ] **L12. All specd-mvp flows work in the panel.** Partly: list, open, spec-as-plan, the plan agent's dispatch,
  settings, Back worked in the panel (`errors` empty). Comment (selection), Submit, Approve (starts a plan
  agent) and Confirm were not run.
- [ ] **L13. Outside the `specd` layout specd still opens as a tab.** A tab opened in `shepherdr`, but
  against the restored older installed copy, which always opens a tab, so this proves nothing. Covered by
  `test/place.test.mjs` (`placeFor`); redo with the current copy installed.
- [x] **L14. Installing and removing the layout leaves Herdr's shipped files untouched.** `test/layout.test.mjs`
  (link and `--remove` leave pre-existing files byte-identical) passes; live, the person's `shepherdr` layout
  was selected again and `herdr-app status` was clean.
- [ ] **L15. A new user can follow the README and guides.** The docs are Tasks 12-14 (HS2-16 to HS2-18);
  these are the screenshots they use.

Not built: `pane-specd` (Task 10 was "not needed": nothing opens an agent in Chat, so `pane-chat`
stays in the layout; L6 shows the Terminal-first behaviour as it is).

Screenshots (`docs/screenshots/`, taken in this run, the spaces sidebar cropped out because it holds the
person's other spaces): `layout-hero.png`, `specd-panel-list.png`, `review-510px.png`, `review-280px.png`,
`agents-settings.png`, `terminal-header.png`, `chat-via-switch.png`.

### Known limits (for the README)

- Terminal-first needs no header of its own today: agents already open in Terminal.
- At 280 px the document is a short scroll region above the comment column.
- Coordinator instructions only apply while the `specd` layout is shown and only to a coordinator that
  starts afterwards (as the Agents page says).
- `node --test test/` has one failure that depends on the live `~/.config/herdr-app/layouts/shepherdr.json`
  (`sizes, sidebar and tabs match shepherdr.json`): the person's file has an extra run-time block
  (`tasks-thread-term`) that the comparison doesn't ignore. Not caused by this work.

### Docs run-through, 2026-11-28 (HS2-18)

Followed the README quick start and each guide as written. Install and uninstall ran against a copy of
`~/.config/herdr-app` (scratch home under `$HOME`, `HERDR_APP_HOME` set, specd's own files removed from it
first). The UI steps ran in the live window with the current copy installed, then the backup was put back.
The repo folder stood in for the `git clone` step.

- README quick start, `sh scripts/link.sh` → matched (three `copied` lines and the note).
- README quick start, `layout.switch specd` → matched live (layout `specd`, Specs list in the panel);
  with the scratch home it says "no Herdr window at …/herdr-app.sock", as it has no window. **Fixed:** install
  guide now says to leave `HERDR_APP_HOME` unset for live steps.
- install 1, `herdr-app check` → matched (`check passed`). Mod loaded in the live window, `errors` empty.
- install 2, panel shows Specs list, New spec…, Settings → matched
  (the panel icons were not clicked: `layout.select` was used).
- install 3, agent opens in Terminal → matched earlier in L6; not repeated.
- install 4, switch back → matched (`shepherdr` restored, `errors` empty).
- install 6, `link.sh --remove` → matched (one `removed` line each for `specd.json`, `specd.svg`, `mods/specd`;
  none for `pane-specd`, which wasn't there); a second run printed nothing and exited 0.
- install 5 (update), troubleshooting "layout isn't listed" (`ls`, `json.tool`) → matched in the scratch home.
- README "Try it on the example" → **fixed:** said "from a terminal in `~/checkout-demo`" but specd uses the
  focused terminal's folder and a palette/tab open in the specd layout shows the panel for that folder, so
  the step now says to open a terminal tab there first. Comment, Approve plan, Confirm: not done
  (need clicks and typing; `herdr-app do` has none).
- review 1 (open), dispatch 2 and agents 1/3/4 → matched in L2, L9, L11 earlier; not repeated live.
- review 2 to 7, dispatch 1 and 3, agents 2 and 5: **not followed**: need typing, clicks or a real agent
  (Confirm creates real tasks). Their text stays marked ○.
- Installing then removing: `layouts/` and `mods/` file hashes in the scratch home identical before and
  after (1345 files). Herdr's `herdr-core/templates` unchanged (script never touches them).
- Real home after the live checks: same hashes for `layouts/`, `mods/` and templates, except Herdr's own
  run-time `layouts/.state/*.json`, which Herdr rewrites when a layout is switched. Scratch home,
  `~/specd-e2e-docs` and backups deleted.
