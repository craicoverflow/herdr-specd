---
type: tasks
jira:
title: specd layout tasks
status: draft
created: 2026-11-27
spec: "[[specd-layout-spec]]"
plan: "[[specd-layout-plan]]"
---

# Task list: specd layout

Plan: [[specd-layout-plan]] · Spec: [[specd-layout-spec]]

**Conventions for every task.** Before a task counts as done: `node --test test/` passes,
`sh scripts/syntax.sh` passes, `herdr-app check ~/.config/herdr-app/mods/specd` passes (after
`npm run link`), and the change is committed. Live checks follow the repo's live-check note: back up
`~/.config/herdr-app/mods/specd` and `layouts/specd.json` first, scratch folders under `$HOME` (never
`/private/tmp`), `tab.close` what you opened, restore afterwards. Tick a task only when its
verification ran, not when its code is written.

Sizes: XS 1 file · S 1–2 · M 3–5 · L 5–8 (split if larger). Tests count toward files only when
they are new files.

---

## Phase 0: Resolve the unknowns

- [ ] **Task 1: Spike: what opens an agent in Chat, and how a coordinator can be given instructions**

  **Description:** Settle plan findings 1 and 2 with evidence from the live window before anything
  depends on them. No product code. Record results in plan.md under Findings.

  **Acceptance criteria:**
  - [ ] Each of these is started in the `shepherdr` layout, and the pane's `mod` and the pane header's
        Chat/Terminal state is recorded: the + menu's Claude Code, a specd phase agent
        (`tab.new {argv}`), a Shepherdr task opened from the Tasks panel, a task worker's own pane if it
        has one. Result: which flows (if any) open Chat, and whether a pane switched to Chat comes back
        as Chat after restarting the window (label `herdr.chat`).
  - [ ] A new space's Assistant is started with a first message while a script watches `herdr-app ls` /
        `hc ls --json` for the new terminal (`herdr.role=coordinator`). Recorded: how long after the
        first message the terminal appears, whether `hc send` to it before its first turn lands before or
        after the first message in its transcript, and whether `hc label` on it persists.
  - [ ] plan.md Findings 1 and 2 are updated to "confirmed" or corrected, with the numbers, and open
        questions 1 and 2 each have a recommendation backed by what was seen.

  **Verification:**
  - [ ] Scratch tabs and the scratch space are closed; `herdr-app status` shows no new errors.
  - [ ] `git diff --stat` shows only `specs/specd-layout/plan.md`.

  **Dependencies:** None
  **Files likely touched:** `specs/specd-layout/plan.md`
  **Estimated scope:** Small (live work, one file)

### Checkpoint 0: Decisions
- [ ] Human has read Task 1's findings and answered open questions 1 (Chat), 2 (coordinator timing),
      3 (empty override), 4 (`agenttrail`)
- [ ] Tasks 9 and 10 are adjusted or dropped to match

---

## Phase 1: specd in the panel

- [ ] **Task 2: The `specd` layout installs and shows specd in the right panel**

  **Description:** The first vertical slice: add `layouts/specd.json` cloned from Shepherdr with
  specd in place of Artifacts, make `link.sh` install (and remove) layouts and mods generically, and
  see the spec list in the panel. The pane header stays `pane-chat` for now.

  **Acceptance criteria:**
  - [ ] `layouts/specd.json` is Shepherdr's layout with `cloned_from {name: "shepherdr", version: <installed Herdr version>}`; the `artifacts` stack and its mod reference are gone; a block `{id: "specd", content: {mod: "specd"}}` is a child of `panel-body` after `tasks`; `active` stays `tasks`; sizes (510px, min 280, max 900), sidebar, `tabs-tasks`, Files/Changes/Tasks are unchanged; the `agenttrail` block follows the answer to open question 4; root `preview` is `layouts/specd.svg`.
  - [ ] `layouts/specd.svg` is a preview drawn for the layout (sidebar, task tab bar, main pane, right panel with specd).
  - [ ] `scripts/link.sh` copies every `layouts/*` to `$HERDR_APP_HOME/layouts` and every `mods/*` to `…/mods`; `link.sh --remove` deletes only what the repo installs (`layouts/specd.json`, `layouts/specd.svg`, `mods/specd`, `mods/pane-specd` if present) and nothing else.
  - [ ] RECIPE.md says how to install the layout and the mods, switch (`layout.switch {name: "specd"}`), and switch back.
  - [ ] Plan Findings records whether the panel copy runs and answers `specd.<cmd>` while the Tasks child is active.

  **Verification:**
  - [ ] `node --test test/layout.test.mjs`: JSON parses; ids unique; no `artifacts` id or `art-*` mod; `tasks` stack and `specd` block present; every `content.mod` exists in `mods/` here or in the Herdr home (skips Herdr-home names when absent); sizes unchanged from `shepherdr.json` when that file exists.
  - [ ] A temp `HERDR_APP_HOME` test: link then `--remove` leaves every pre-existing file byte-identical (checks Herdr's shipped layouts and mods are untouched).
  - [ ] Live: `npm run link`, `herdr-app do layout.switch '{"name":"specd"}'`, `herdr-app do layout.select '{"stack":"panel-body","child":"specd"}'`, `herdr-app shot` shows the spec list in the panel and no Artifacts button; `herdr-app status` clean.

  **Dependencies:** Checkpoint 0 (question 4)
  **Files likely touched:** `layouts/specd.json`, `layouts/specd.svg`, `scripts/link.sh`, `test/layout.test.mjs`, `RECIPE.md`
  **Estimated scope:** Medium (5 files)

- [ ] **Task 3: Palette commands focus the panel in the `specd` layout, open a tab elsewhere**

  **Description:** **specd: Open**, **New spec** and **Adopt spec** keep their `tab.new` entries. A
  copy that opens as a tab inside the `specd` layout hands its request to the panel copy, selects the
  panel's specd child, and closes its own tab.

  **Acceptance criteria:**
  - [ ] `core/place.js` (pure): `placeFor(layoutName)` → `"panel"` for `specd`, else `"tab"`; `requestFor(cmd, props, at)`; `takeRequest(shared, lastAt, now)` ignores requests older than 10 s and ones already taken.
  - [ ] In the `specd` layout each of the three commands ends with the panel showing the list, the New spec form or the Adopt form, the panel focused, and no specd tab left open.
  - [ ] In any other layout nothing changes (still a tab; the existing tests pass unmodified).
  - [ ] The diagram zoom window (`props.diagram`) is not redirected.
  - [ ] A request written while the panel copy is not running is picked up when it starts.

  **Verification:**
  - [ ] `node --test test/place.test.mjs test/main.test.mjs` (the fake `herdr` gains `shared`, `setShared`, a settable layout name and `tab.close` in its journal).
  - [ ] Live: from the `specd` layout run each palette command's `tab.new` args via `herdr-app do tab.new …`; `herdr-app shot` after each; `herdr-app ls` shows no stray `specd` tab. Repeat with the Tasks child active.
  - [ ] Live in `shepherdr` layout: the three commands still open a tab.

  **Dependencies:** Task 2
  **Files likely touched:** `mods/specd/core/place.js`, `mods/specd/main.js`, `test/support/herdr.mjs`, `test/place.test.mjs`, `test/main.test.mjs`
  **Estimated scope:** Medium (5 files)

- [ ] **Task 4: The panel follows the focused space**

  **Description:** In the panel, the folder is not fixed at init. The list follows the focused
  terminal's space; opening a spec (or a form) pins its folder until Back/Cancel.

  **Acceptance criteria:**
  - [ ] `folderFor({prop, focused, spaces})` (pure, in `core/place.js`): the `folder` prop wins; else the focused terminal's cwd; else its space's folder; else null.
  - [ ] At the list, switching to a tab or space in another folder shows that folder's specs within about a second; the folder watcher follows.
  - [ ] With a spec, New spec form or Adopt form open, the folder does not change until the person goes Back or Cancels.
  - [ ] No folder gives "No folder: focus a terminal first" and recovers on its own when one is focused.
  - [ ] A tab copy (any layout) behaves as before: folder fixed at init.

  **Verification:**
  - [ ] `node --test test/place.test.mjs test/main.test.mjs`: focus change at list reloads; focus change with a spec open does not; tab copy never follows.
  - [ ] Live: two scratch folders with one spec each; click between their spaces in the layout; `herdr-app shot` each.

  **Dependencies:** Task 3
  **Files likely touched:** `mods/specd/core/place.js`, `mods/specd/main.js`, `test/support/herdr.mjs`, `test/place.test.mjs`, `test/main.test.mjs`
  **Estimated scope:** Medium (5 files)

- [ ] **Task 5: Narrow panel: the review folds its comment column under the document**

  **Description:** One width rule, then the review view uses it. Below the breakpoint the comment
  column (selection and comment box first, pending comments after) sits under the document instead
  of beside it, and the margin marks and header row shrink to fit.

  **Acceptance criteria:**
  - [ ] `core/width.js`: `BREAKPOINT = 640`; `layoutFor(width)` → `"wide" | "narrow"`.
  - [ ] Wide (≥640): the review looks and behaves as today (compare screenshots at 900px before and after).
  - [ ] Narrow: the comment column is under the document; selecting text shows the comment box without scrolling the document to its end; pending comments follow; Submit and Approve stay reachable; `NEW`/`CHANGED` marks fit without a 64px column; the header row truncates or wraps instead of cutting off Back/phase/toggle.
  - [ ] Diagrams fit the width at 280px and still open full size on click.
  - [ ] No horizontal scroll at 280, 510 or 900px.
  - [ ] Breakpoint checked against live screenshots at 600/640/700 and adjusted if the 640 default looks wrong (record why).

  **Verification:**
  - [ ] `node --test test/width.test.mjs test/main.test.mjs`: `layoutFor` edges (279, 280, 639, 640, 900); render at both widths doesn't throw and builds the expected column order.
  - [ ] Live: review a round-2 spec with a diagram at 280, 510 and 900px (`layout.resize {id:"panel", px}`), add a comment at 280; `herdr-app shot` each.

  **Dependencies:** Task 4
  **Files likely touched:** `mods/specd/core/width.js`, `mods/specd/ui/document.js`, `mods/specd/ui/side.js`, `mods/specd/main.js`, `test/width.test.mjs`
  **Estimated scope:** Medium (5 files)

- [ ] **Task 6: Narrow panel: list, dispatch preview, build view and forms fit 280px**

  **Description:** The rest of specd's views read `layoutFor` and fit the narrowest panel: nothing
  cut off, nothing scrolling sideways, long commands wrap.

  **Acceptance criteria:**
  - [ ] List: ID and Title stay; Phase/Pending/Tasks fold into a second line or drop below the breakpoint; Found specs' Adopt/Dismiss stay reachable; New spec and Adopt spec buttons visible.
  - [ ] Dispatch preview: each row's `herdr-task add/start` argv wraps; Confirm, Back, review toggle, Ask again and the note box are reachable at 280px.
  - [ ] Build view: repo groups and task rows truncate cleanly; Back and "copy ref" work.
  - [ ] New spec and Adopt forms: every field and the Start/Adopt/Cancel buttons are reachable at 280px.
  - [ ] No horizontal scroll in any view at 280, 510 or 900px; 900px looks as it did.

  **Verification:**
  - [ ] `node --test test/main.test.mjs`: each view renders at both widths without throwing (a render-at-width helper in the test).
  - [ ] Live: each view at 280px; `herdr-app shot` each (kept for the docs).

  **Dependencies:** Task 5
  **Files likely touched:** `mods/specd/ui/list.js`, `mods/specd/ui/dispatch.js`, `mods/specd/ui/build.js`, `mods/specd/ui/new.js`, `mods/specd/ui/adopt.js`
  **Estimated scope:** Medium (5 files)

### Checkpoint 1: Panel
- [ ] `node --test test/` and `sh scripts/syntax.sh` pass; `herdr-app check` passes for specd
- [ ] In the `specd` layout, one spec goes draft → review → comment → submit → approve → dispatch in the panel at 510px; the same review round works at 280px and 900px
- [ ] The three palette commands focus the panel; in `shepherdr` they still open a tab
- [ ] Human reviews the screenshots before Phase 2

---

## Phase 2: Agent instructions

- [ ] **Task 7: Worker instructions reach dispatched tasks (folder override first)**

  **Description:** The core of the feature, end to end for workers: resolve which instructions apply,
  put them at the top of each task's prompt file, and say so in the dispatch preview. The folder
  override comes from `.specd/config.json` (`{"instructions": {"worker": "…", "coordinator": "…"}}`);
  the user default is read from specd's localStorage even though the editing UI comes in task 8b.

  **Acceptance criteria:**
  - [ ] `core/agents.js` (pure): `resolveInstructions({user, folder})` → `{text, from}`; folder key present (even `""`) wins, else user default, else none; `withInstructions(prompt, text)` returns `prompt` byte-for-byte when `text` is empty, else `text` + blank line + `---` + blank line + prompt; `appliesNote(role, resolved)` → the line the UI shows.
  - [ ] `dispatchRows` takes the resolved worker text and `promptText` carries it; `herdr-task` is not changed (the prompt file is the only carrier).
  - [ ] The dispatch preview shows "Worker instructions: from this folder (n chars)" / "your default (n chars)" / "none", above the rows.
  - [ ] If the applying instructions changed between the preview and Confirm, Confirm rebuilds the rows and refuses once with "Instructions changed. Check the list, then confirm again" (same pattern as a changed document).
  - [ ] With no instructions set anywhere, every existing dispatch test passes unmodified (prompts identical).

  **Verification:**
  - [ ] `node --test test/agents.test.mjs test/dispatch.test.mjs test/main.test.mjs`: resolver cases (empty, user only, folder wins, folder `""` disables, both empty); a dispatch writes prompt files starting with the instructions; the preview note; change-before-Confirm refusal.
  - [ ] Live: set a folder override by editing `.specd/config.json`, dispatch one task from a scratch repo, open the prompt file at `.specd/specs/<ID>/prompts/<id>.md` and the worker's first message; `herdr-app shot` the preview.

  **Dependencies:** Task 4 (sequential `main.js` work); independent of 5–6 in code
  **Files likely touched:** `mods/specd/core/agents.js`, `mods/specd/core/dispatch.js`, `mods/specd/io/settings.js`, `mods/specd/ui/dispatch.js`, `mods/specd/main.js`
  **Estimated scope:** Medium–large (5 source files plus tests; if it overruns, split the preview note and the Confirm re-check into 7b)

- [ ] **Task 8a: specd settings page, with the Diagrams section moved in**

  **Description:** Replace the diagram popover with a settings page reachable from the list and the
  review. Behaviour-preserving: only Diagrams on it for now.

  **Acceptance criteria:**
  - [ ] A settings control (gear) is on the list header and the review header; it opens the page; Back returns to where the person came from (list or spec, with comments and scroll position kept).
  - [ ] The page's Diagrams section has the mmdc path and puppeteer config fields from the popover; Save re-renders diagrams as today; values persist across restarts (`specd.diagram.settings` key unchanged).
  - [ ] The popover is gone; nothing else on the review moved.
  - [ ] A dev command `specd.settings` opens the page (for live checks).
  - [ ] Fits 280–900px (task 6's rules).

  **Verification:**
  - [ ] `node --test test/main.test.mjs test/diagram.test.mjs`: open page from list and from review, change a field, save, back; state preserved.
  - [ ] Live: `herdr-app do specd.settings`; `herdr-app shot` at 280 and 510px.

  **Dependencies:** Task 7
  **Files likely touched:** `mods/specd/ui/settings.js`, `mods/specd/ui/document.js`, `mods/specd/ui/list.js`, `mods/specd/main.js`, `test/main.test.mjs`
  **Estimated scope:** Medium (4–5 files)

- [ ] **Task 8b: Agents section: edit user defaults and folder overrides**

  **Description:** Add the Agents section: two multi-line fields (Coordinator, Worker), each with
  the user-wide default and, for the current folder, an override. The page says which value applies
  and where it comes from.

  **Acceptance criteria:**
  - [ ] Each field shows "Applies here: your default / this folder / none" (the `appliesNote` words from task 7), the user default editor, and the folder override editor with **Reset** (removes the key) and a way to set it empty ("none for this folder").
  - [ ] Editing saves shortly after typing stops (user default → localStorage; folder override → `.specd/config.json`, merged into the existing file so other keys such as `models` survive; refuses to overwrite if the file changed on disk meanwhile).
  - [ ] A save failure shows a message and keeps the typed text.
  - [ ] The editor is multi-line and works at 280px; if `EditorState` (as in `mods/coordinator`'s instructions view) isn't available to specd, a multi-line `Input` is used and the finding is recorded.
  - [ ] After saving, task 7's dispatch preview reflects the change without restarting specd.

  **Verification:**
  - [ ] `node --test test/agents.test.mjs test/main.test.mjs`: save/merge keeps `models`; Reset removes only the instructions key; a changed-on-disk file is refused; resolver output matches what the page shows.
  - [ ] Live: set a user default, see "from your default" in a dispatch preview; set a folder override, see it win; Reset, see the default again; `herdr-app shot` the page.

  **Dependencies:** Task 8a
  **Files likely touched:** `mods/specd/ui/settings.js`, `mods/specd/io/settings.js`, `mods/specd/io/agents.js`, `mods/specd/core/agents.js`, `mods/specd/main.js`
  **Estimated scope:** Medium (5 files)

- [ ] **Task 9: A new coordinator receives the coordinator instructions**

  **Description:** While the panel copy runs, specd notices a newly started coordinator and gives it
  the resolved coordinator instructions, by the route Task 1 and Checkpoint 0 chose (default: `hc send`
  after the terminal appears, then `hc label specd.instructed=…` so it is sent once).

  **Acceptance criteria:**
  - [ ] `core/coordinator.js` (pure): `pending(terminals, resolve)` → the live coordinator terminals (`herdr.role=coordinator`) without the `specd.instructed` label, with the text that applies to each one's folder (folder override wins); empty text → not pending.
  - [ ] A coordinator started after instructions are set receives them once; a restarted coordinator (new terminal) receives them again; editing the instructions does not resend to a running coordinator (the Agents section says so).
  - [ ] No instructions: no `hc` call at all.
  - [ ] What actually happens at start (before / with / after the first message) is exactly what the Agents section and the guide say; the spec's criterion is reworded in spec.md if open question 2 chose (a).
  - [ ] Works while another panel child (Tasks) is active; if Task 2 found the panel copy sleeps then, the watcher design from that finding is used.

  **Verification:**
  - [ ] `node --test test/coordinator.test.mjs test/main.test.mjs`: fake terminals + `hc` journal: sent once, label set, none when empty, override beats default, restart resends.
  - [ ] Live: scratch space with coordinator instructions "Always answer with the word PINEAPPLE first": start the Assistant, send a first message, read its transcript and `herdr-app shot`.

  **Dependencies:** Tasks 1, 7, 8b; Task 3 (panel copy is running)
  **Files likely touched:** `mods/specd/core/coordinator.js`, `mods/specd/io/agents.js`, `mods/specd/main.js`, `test/support/herdr.mjs`, `test/coordinator.test.mjs`
  **Estimated scope:** Medium (5 files)

### Checkpoint 2: Instructions
- [ ] `node --test test/` and `sh scripts/syntax.sh` pass
- [ ] Worker instructions: preview says they will be sent; the prompt file and the worker's first message carry them; folder override wins; empty leaves prompts byte-identical
- [ ] Coordinator instructions arrive as Task 1 predicted; no `hc` traffic when empty
- [ ] Human reviews before Phase 3

---

## Phase 3: Terminal-first header (conditional)

- [ ] **Task 10: `pane-specd` header: Terminal first, Chat one click away** — *do only if Task 1 found a flow that opens an agent in Chat; otherwise tick it as "not needed: <what Task 1 found>" and keep `pane-chat` in the layout*

  **Description:** Clone `pane-chat` as `mods/pane-specd/` with the smallest change that makes Terminal
  the starting state for a pane with no saved choice, and point the layout's header at it.

  **Acceptance criteria:**
  - [ ] `mods/pane-specd/` is `mod.clone` of `pane-chat` (`cloned_from` records name and version); the diff against `pane-chat` is only the starting-state change, plus the pure `core/initial.js` that decides it.
  - [ ] `initialView({isAgent, savedChoice, flow})` is pure: agent pane opens → terminal; explicit toggle → chat; saved choice wins.
  - [ ] A new agent pane shows a terminal; the switch still reaches Chat in one click; the choice survives a Herdr restart (via `herdr.chat`, or the storage Task 1 found).
  - [ ] The Assistant stays in Chat, unchanged.
  - [ ] `layouts/specd.json` `main` header points to `pane-specd`; `link.sh` installs it; `layout.test.mjs` knows the mod.

  **Verification:**
  - [ ] `node --test test/pane-specd.test.mjs test/layout.test.mjs`
  - [ ] `herdr-app check ~/.config/herdr-app/mods/pane-specd`
  - [ ] Live: new agent tab → terminal; toggle to Chat and back; restart the window; the choice persists; `herdr-app shot`.

  **Dependencies:** Task 1, Task 2
  **Files likely touched:** `mods/pane-specd/**` (a clone), `mods/pane-specd/core/initial.js`, `layouts/specd.json`, `test/pane-specd.test.mjs`
  **Estimated scope:** Medium (a clone plus 3 files of our own)

---

## Phase 4: Live check and docs

- [ ] **Task 11: Live run of every success criterion, with the screenshots the docs need**

  **Description:** Run test/e2e.md's new "specd layout" section against the spec's success criteria in
  the live window, and take every screenshot the README and guides will use from that same run.

  **Acceptance criteria:**
  - [ ] `test/e2e.md` has a "specd layout" section: one checkbox per success criterion, ticked with date and versions (Herdr.app, Shepherdr, Claude Code), plus the live items from the spec's Testing strategy (palette focus, 280/510/900px, instructions both ways).
  - [ ] Screenshots in `docs/screenshots/`: whole layout (hero), specd panel list, a review round at 510px, the same at 280px, dispatch preview with the instructions line, Agents settings, the Terminal header, and Chat reached via the switch. Each taken live, named for what it shows.
  - [ ] Any criterion that fails is fixed (a new task) or recorded as a known limit in the README, not ticked.

  **Verification:**
  - [ ] Every box in the section is ticked or has a written reason.
  - [ ] `herdr-app status` clean; the backup restore from the live-check protocol is done.

  **Dependencies:** Tasks 2–10
  **Files likely touched:** `test/e2e.md`, `docs/screenshots/*.png`
  **Estimated scope:** Medium (live work, many images)

- [ ] **Task 12: README rewrite, install guide, troubleshooting guide**

  **Description:** The front door: README per the spec's contents, plus the two guides a new user needs
  before anything works.

  **Acceptance criteria:**
  - [ ] README: what specd and the layout are; hero screenshot; quick start (install, switch layout, open a spec) in under ten lines; one screenshot per main flow (panel, review round, dispatch preview, Agents settings, Terminal header); requirements; what it runs and reads; links to every guide. Existing README content that is still true (spec units, phases, found specs, mmdc setup, example) is kept or moved to a guide, not lost.
  - [ ] `docs/guides/install.md`: install, switch layout, switch back, uninstall (`link.sh --remove`), each step with its expected result and a screenshot where the UI changes.
  - [ ] `docs/guides/troubleshooting.md`: `mmdc` missing, `herdr-task` missing, layout not listed, specd opens as a tab (not in the specd layout), panel too narrow, instructions not applied.
  - [ ] All screenshots come from Task 11; no image is a mock-up.

  **Verification:**
  - [ ] Every relative link in the README and the two guides resolves (`grep`-based check or a small script run once).
  - [ ] A reader can follow the quick start from the README alone (checked in Task 14).

  **Dependencies:** Task 11
  **Files likely touched:** `README.md`, `docs/guides/install.md`, `docs/guides/troubleshooting.md`
  **Estimated scope:** Small–medium (3 files, much prose)

- [ ] **Task 13: Review, dispatch and agents guides**

  **Description:** The task-shaped guides: numbered steps, each with the expected result and a screenshot
  where the UI changes. Can run alongside Task 12 (different files).

  **Acceptance criteria:**
  - [ ] `docs/guides/review.md`: new or adopt a spec, review rounds, comment, submit, approve.
  - [ ] `docs/guides/dispatch.md`: plan approval, the dispatch preview (including the instructions line), Confirm, reading the Tasks board.
  - [ ] `docs/guides/agents.md`: set coordinator and worker instructions, folder overrides, where the applying value comes from, what happens to a running coordinator, how to turn instructions off for one folder.
  - [ ] Every step's expected result is something Task 11 saw.

  **Verification:**
  - [ ] Links and image paths resolve.
  - [ ] Each guide's steps run through once in Task 14.

  **Dependencies:** Task 11
  **Files likely touched:** `docs/guides/review.md`, `docs/guides/dispatch.md`, `docs/guides/agents.md`
  **Estimated scope:** Small–medium (3 files)

- [ ] **Task 14: Follow every guide from a clean Herdr home**

  **Description:** Prove the docs by using only them. Copy `~/.config/herdr-app` to a scratch home under
  `$HOME`, run the install and uninstall steps with `HERDR_APP_HOME` pointing at it, then do the
  UI steps in the live window with the real home restored afterwards.

  **Acceptance criteria:**
  - [ ] Each step in each guide and the README quick start was followed as written; each expected result matched, or the doc was fixed.
  - [ ] Installing then removing the layout in the scratch home leaves Herdr's shipped layouts, mods and templates byte-identical.
  - [ ] The scratch home and scratch folders are deleted; the real `~/.config/herdr-app` is as it was before the live checks.

  **Verification:**
  - [ ] A short log of "step → matched / fixed" is appended to `test/e2e.md`.
  - [ ] `git status` shows only intended doc edits.

  **Dependencies:** Tasks 12, 13
  **Files likely touched:** `README.md` and `docs/guides/*.md` (fixes), `test/e2e.md`
  **Estimated scope:** Small

### Checkpoint 3: Complete
- [ ] `node --test test/`, `sh scripts/syntax.sh` and `herdr-app check` (specd, and pane-specd if built) pass
- [ ] Every success criterion in the spec is ticked in `test/e2e.md`, or is a recorded known limit
- [ ] README and guides match the UI they show
- [ ] spec.md updated where a decision changed it (criterion 3 if no flow opens Chat; criterion 5 if the coordinator timing was reworded)
- [ ] Ready for review
