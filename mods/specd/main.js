// specd: review specs and plans, then follow their tasks.
// Never start async work from render(): work starts in init, timers or commands.
import { View, div } from "gpui-kit";
import { ScrollHandle, InputState } from "gpui-base";
import { readTextFile, focused, spaces, props, panes, run, shared, setShared, theme, nextCommand, watchFolder, window, notify, openOverlay, closeOverlay, layout, checking, pickFolder } from "herdr";
import { pieces } from "./core/pieces.js";
import { placeFor, isLauncher, openCommands, isTabCopy, commandOf, requestFor, takeRequest, tabHost, folderFor } from "./core/place.js";
import { roundChanges } from "./core/rounds.js";
import { loadSpecs, loadSpec, saveState, createState, usedIds, lastRound, specsDir, saveRound } from "./io/files.js";
import { modelsFor, folderConfig, folderConfigText, saveFolderInstructions, ownerAlive, liveAgents, startAgent, sendMessage, instructCoordinators, findAssistant, openAssistant as showAssistant } from "./io/agents.js";
import { reviewText } from "./core/review.js";
import { firstMessage } from "./core/submit.js";
import { claimOwner, needsOwnerPick, preselected } from "./core/owner.js";
import { submitReview, setOwner, shownDocPath } from "./core/state.js";
import { FLOW } from "./core/flow.js";
import { newView } from "./ui/new.js";
import { planNewSpec, autoReview, planApproval, planDispatchApproval, approveBlock, handoffMessage, waitingFor } from "./core/newspec.js";
import { lineStarts } from "./core/anchors.js";
import { addComment, editComment, removeComment, pieceIndexAt, selectionAnchor } from "./core/comments.js";
import { list } from "./ui/list.js";
import { documentView } from "./ui/document.js";
import { layoutFor } from "./core/width.js";
import { Diagrams, isDark } from "./io/mermaid.js";
import { zoomView } from "./ui/diagram.js";
import { settingsView } from "./ui/settings.js";
import { resolveInstructions, folderInstructions, parseUserInstructions, appliesNote } from "./core/agents.js";
import { userInstructions, saveUserInstructions, INSTRUCTIONS_KEY } from "./io/settings.js";
import { listTasks, loadTaskLines, taskAvailable } from "./io/herdr-task.js";
import { buildView } from "./ui/build.js";
import { buildGroups, repoFolders, shouldPoll, POLL_MS as BUILD_POLL_MS } from "./core/build.js";

const POLL_MS = 1000; // a safety net under watchFolder: the view is never more than this stale

export default class Specd extends View {
  init(_props, cx) {
    // The terminal that was focused when the palette entry ran (or a folder given as a prop).
    // A new tab has no terminal yet, so fall back to the folder of the space it opened in.
    this.folder = folderFor({ prop: props()?.folder, focused: focused(), spaces: spaces() });
    this.specs = [];
    this.errors = [];
    this.selected = null; // spec ID
    this.spec = null; // { state, path, doc }
    this.pieces = [];
    this.changes = null; // S5: the diff against last round's copy
    this.changedOnly = false;
    this.error = null;
    this.scroll = ScrollHandle.new();
    this.at = 0; // piece index for the `next` dev command
    this.sel = null; // the last settled selection as an anchor (ok) or { ok: false, reason }
    this.editing = null; // index of the pending comment being edited
    this.noteError = null;
    this.ownerPick = null; // the open owner picker: { choices, resume, phase, title }
    // A natural-size diagram window is this same mod opened with a `diagram` prop: it shows the picture only.
    this.zoom = props()?.diagram ?? null;
    if (this.zoom) return;
    // The settings overlay (the `settings` command) is this same mod opened with `settings`: it shows
    // the settings page only. props.folder is the folder whose Agents override it edits (none: only the user default).
    if (props()?.settings) {
      this.settingsOnly = true;
      this.folder = props()?.folder ?? null;
      this.initSettings(cx);
      return;
    }
    // `specd: Open` starts this mod as an overlay (a palette entry runs one command): that copy shows
    // the panel, or opens a tab in a layout without one, then closes itself.
    if (isLauncher(props())) {
      this.launch(cx);
      return;
    }
    // In a layout with the specd block a copy that opened as a tab (a palette command) hands its request to
    // the panel copy and closes its own tab; the panel copy takes it in pollRequest.
    const place = placeFor(layout());
    if (place === "panel" && isTabCopy(props())) {
      this.handOff(cx);
      return;
    }
    this.lastReq = 0;
    // The panel copy follows the focused space; a tab copy keeps the folder it opened with.
    this.follow = place === "panel" && !isTabCopy(props());
    this.diagrams = new Diagrams();
    this.docW = 800;
    this.viewW = 900;
    this.input = InputState.new({ placeholder: "Comment on the selection" });
    this.input.on("submit", (_e, cx) => this.add(cx));
    this.editInput = InputState.new({ placeholder: "Edit the comment" });
    this.editInput.on("submit", (_e, cx) => this.saveEdit(cx));
    this.newInputs = {
      id: InputState.new({ placeholder: "PROJ-9" }),
      brief: InputState.new({ placeholder: "What should be built?" }),
      model: InputState.new({ placeholder: "opus" }),
      effort: InputState.new({ placeholder: "high" }),
    };
    this.creating = props()?.new ? { folder: this.folder } : null; // the New spec dialog
    this.newError = null;
    this.newInputs.id.on("submit", (_e, cx) => this.startNew(cx));
    this.newInputs.brief.on("submit", (_e, cx) => this.startNew(cx));
    if (this.creating) cx.spawn(async (cx) => { await this.fillModels(); cx.notify(); });
    if (place === "panel") {
      // A request written before this copy started (its stack child wasn't running) is taken now,
      // later ones on the poll.
      const poll = (cx) => cx.spawn(async (cx) => {
        const moved = this.syncFolder(cx);
        if ((await this.pollRequest(cx)) || moved) cx.notify();
        await this.instructCoordinators();
      });
      poll(cx);
      cx.timer.every(POLL_MS, poll);
    }
    if (!this.folder && !this.follow) return;

    cx.spawn(async (cx) => {
      await this.reload();
      cx.notify();
    });
    this.startWatch(cx);
    cx.timer.every(POLL_MS, (cx) => {
      this.syncFolder(cx);
      cx.spawn(async (cx) => {
        if (await this.reload()) cx.notify();
      });
      // A theme switch is noticed here and the diagrams are drawn again in the other theme.
      if (this.diagramsDirty || isDark() !== this.diagrams.dark) {
        this.diagramsDirty = false;
        this.renderDiagrams(cx);
      }
    });
    // S9: poll Shepherdr every 10 s, only while the window is visible and the spec is in build.
    cx.timer.every(BUILD_POLL_MS, (cx) => {
      cx.spawn(async (cx) => { await this.pollBuild(); cx.notify(); });
    });
    // Dev command loop: herdr-app do specd.<top|open-first|next|back>
    cx.spawn(async (cx) => {
      for (;;) {
        const c = await nextCommand();
        await this.command(c, cx);
        cx.notify();
      }
    });
  }

  // The settings overlay's state: the diagram fields and, per role, a user-default and a folder-override editor
  // (saved shortly after typing stops).
  initSettings(cx) {
    this.settingsSaved = false;
    this.diagrams = new Diagrams();
    this.mmdcInput = InputState.new({ placeholder: "mmdc" });
    this.mmdcInput.set_value(this.diagrams.settings.mmdc);
    this.puppeteerInput = InputState.new({ placeholder: "/path/to/puppeteer.json" });
    this.puppeteerInput.set_value(this.diagrams.settings.puppeteer);
    // Agents section: a user-default and a folder-override editor per role, saved shortly after typing stops.
    this.agentInputs = {};
    this.agentStatus = {};
    this.agentTimers = {};
    this.agentDirty = new Set(); // "role:scope" keys typed in but not yet written
    this.agentCfg = undefined; // the folder's config.json text as this page last read or wrote it
    for (const role of ["coordinator", "worker"]) {
      this.agentStatus[role] = { error: null, saved: false };
      this.agentInputs[role] = {
        user: InputState.new({ placeholder: "Used for every folder", multi_line: true }),
        folder: InputState.new({ placeholder: "Only for this folder", multi_line: true }),
      };
      for (const scope of ["user", "folder"]) this.agentInputs[role][scope].on("change", (_e, cx) => this.agentTyped(role, scope, cx));
    }
    this.agentLoading = false;
    this.loadAgents(cx);
  }

  // Folder watch: reload as soon as something under .specd or the shown document's folder changes.
  // A new watch (generation) starts when the folder changes; the old one ends when it next fires.
  startWatch(cx) {
    const gen = (this.watchGen = (this.watchGen ?? 0) + 1);
    const dir = this.watchDir();
    if (!dir) return;
    cx.spawn(async (cx) => {
      while (gen === this.watchGen) {
        try {
          await watchFolder(this.watchDir());
        } catch {
          return; // the watch was refused (too many folders): the timer keeps the view fresh
        }
        if (gen !== this.watchGen) return;
        if (await this.reload()) cx.notify();
      }
    });
  }

  // Panel copy: take the focused space's folder while at the list. With a spec, the New spec form
  // form open the folder stays until Back or Cancel. True when the folder changed.
  syncFolder(cx) {
    if (!this.follow || this.zoom || this.selected != null || this.creating) return false;
    const next = folderFor({ prop: props()?.folder, focused: focused(), spaces: spaces() });
    if (next === this.folder || (next == null && this.folder)) return false; // focus on a pane with no folder keeps the last one
    this.folder = next;
    this.specs = [];
    this.errors = [];
    this.listKey = null;
    this.startWatch(cx);
    cx.spawn(async (cx) => { if (await this.reload()) cx.notify(); });
    return true;
  }

  // `specd: Open`'s overlay copy: ask the panel copy to show its list, then run the commands that
  // show the panel (or open a tab), then close this overlay.
  launch(cx) {
    this.handedOff = true;
    const tree = layout();
    if (placeFor(tree) === "panel") setShared("specd.request", requestFor("open", {}, Date.now()));
    for (const [name, args] of openCommands(tree)) run(name, args);
    const overlay = props().overlay;
    cx.spawn(async (cx) => {
      await cx.sleep(100);
      closeOverlay(overlay);
    });
  }

  // Tab copy in the `specd` layout: write the request, show and select the panel's specd child,
  // then close this tab. The focused tab is only this one a moment after init, so it is read then.
  handOff(cx) {
    this.handedOff = true;
    setShared("specd.request", requestFor(commandOf(props()), props(), Date.now()));
    run("layout.show", { id: "panel" });
    run("layout.select", { stack: "panel-body", child: "specd" });
    cx.spawn(async (cx) => {
      await cx.sleep(300);
      const tab = tabHost(panes(), focused()?.tab);
      if (tab) run("tab.close", { id: tab });
    });
  }

  // Panel copy: a coordinator that started since the last look gets the coordinator instructions
  // (once: io/agents.js labels it). One look at a time; a failure waits for the next poll.
  async instructCoordinators() {
    if (this.instructing) return 0;
    this.instructing = true;
    try {
      return await instructCoordinators();
    } catch {
      return 0;
    } finally {
      this.instructing = false;
    }
  }

  // Panel copy: act on a fresh request from a tab copy. True when one was taken.
  async pollRequest(cx) {
    const r = takeRequest(shared("specd.request"), this.lastReq, Date.now());
    if (!r) return false;
    this.lastReq = r.at;
    this.creating = null;
    this.newError = null;
    if (r.cmd === "open") {
      if (this.folder) await this.back();
      else { this.selected = null; this.spec = null; }
    } else await this.command(r.cmd, cx);
    return true;
  }

  // Draw the shown document's diagrams (one at a time). Called from init's tasks, timers and
  // handlers only, never from render().
  renderDiagrams(cx) {
    if (checking() || !this.pieces.some((p) => p.kind === "mermaid")) return;
    cx.spawn(async (cx) => {
      await this.diagrams.drain(() => this.pieces.filter((p) => p.kind === "mermaid").map((p) => p.code), cx);
    });
  }

  openZoom(pic, cx) {
    openOverlay({ mod: "specd", kind: "window", key: "specd-diagram", width: 0.8, height: 0.8, props: { diagram: pic } });
    cx.notify();
  }

  saveDiagramSettings(cx) {
    this.diagrams.update({ mmdc: this.mmdcInput.value(), puppeteer: this.puppeteerInput.value() });
    this.settingsSaved = true;
    cx.notify();
  }

  // Settings is an overlay (a copy of this mod with props.settings), not a page inside the panel.
  openSettings() {
    openOverlay({ mod: "specd", kind: "dialog", frame: "none", width: 860, height: 0.92, props: { settings: true, folder: this.folder } });
  }

  // Fill the Agents editors from storage and the folder's config.json. Setting a value fires
  // "change", so agentLoading keeps that from being taken as typing.
  loadAgents(cx) {
    cx.spawn(async (cx) => {
      this.agentLoading = true;
      try {
        let text = null;
        try { text = this.folder ? await folderConfigText(this.folder) : null; } catch { /* unreadable: treated as none */ }
        let config = null;
        try { config = JSON.parse(text); } catch { /* none or broken */ }
        this.agentCfg = text;
        let stored = null;
        try { stored = localStorage.getItem(INSTRUCTIONS_KEY); } catch { /* storage unavailable */ }
        for (const role of Object.keys(this.agentInputs)) {
          this.agentInputs[role].user.set_value(parseUserInstructions(stored, role) ?? "");
          this.agentInputs[role].folder.set_value(folderInstructions(config, role) ?? "");
          this.agentStatus[role] = { error: null, saved: false };
        }
      } finally {
        this.agentLoading = false;
      }
      cx.notify();
    });
  }

  // Typing in an Agents editor: save 600ms after it stops.
  agentTyped(role, scope, cx) {
    if (this.agentLoading) return;
    const key = `${role}:${scope}`;
    this.agentTimers[key]?.cancel?.();
    this.agentStatus[role].saved = false;
    // Your default is a synchronous localStorage write: keep it at once. A folder override is a file
    // write, so it waits for a pause in typing (and closeSettings flushes it).
    if (scope === "user") { this.saveAgent(role, scope, cx); return; }
    this.agentDirty.add(key);
    this.agentTimers[key] = cx.timer?.after?.(600, (cx) => { this.agentDirty.delete(key); return this.saveAgent(role, scope, cx); });
  }

  // Keep one editor's text: the user default in localStorage, the folder override in config.json
  // (emptied by typing = the key goes, like Reset). A failure leaves the typed text and says why.
  async saveAgent(role, scope, cx) {
    const status = this.agentStatus[role];
    const text = this.agentInputs[role][scope].value();
    try {
      if (scope === "user") saveUserInstructions(role, text);
      else if (!this.folder) throw new Error("no folder is open.");
      else this.agentCfg = await saveFolderInstructions(this.folder, role, text === "" ? undefined : text, this.agentCfg);
      status.error = null;
      status.saved = true;
    } catch (e) {
      status.error = `Not saved: ${e?.message ?? e}`;
      status.saved = false;
    }
    cx.notify();
  }

  // Write "" for this folder: no instructions here, whatever the default says.
  async noneForFolder(role, cx) {
    await this.setFolderKey(role, "", cx);
  }

  // Remove this folder's key so the default applies again.
  async resetFolder(role, cx) {
    await this.setFolderKey(role, undefined, cx);
  }

  async setFolderKey(role, value, cx) {
    const status = this.agentStatus[role];
    try {
      if (!this.folder) throw new Error("no folder is open.");
      this.agentCfg = await saveFolderInstructions(this.folder, role, value, this.agentCfg);
      this.agentLoading = true;
      try { this.agentInputs[role].folder.set_value(""); } finally { this.agentLoading = false; }
      status.error = null;
      status.saved = true;
    } catch (e) {
      status.error = `Not saved: ${e?.message ?? e}`;
      status.saved = false;
    }
    cx.notify();
  }

  // What applies here for a role, from what is saved now (config text as this page holds it).
  agentApplies(role) {
    let config = null;
    try { config = JSON.parse(this.agentCfg); } catch { /* none */ }
    return appliesNote(role, resolveInstructions({ user: userInstructions(role), folder: folderInstructions(config, role) }));
  }

  // Close after any typing still waiting on its timer is kept, so closing right after typing loses nothing.
  async closeSettings(c) {
    const pending = [...this.agentDirty];
    this.agentDirty.clear();
    for (const key of pending) {
      this.agentTimers[key]?.cancel?.();
      const [role, scope] = key.split(":");
      try { await this.saveAgent(role, scope, c); } catch { /* shown on the page; closing goes on */ }
    }
    closeOverlay(props().overlay);
  }

  watchDir() {
    return this.spec?.path ? this.spec.path.replace(/\/[^/]*$/, "") : this.folder;
  }

  // Reads the folder again; true when something changed (so the caller notifies).
  async reload() {
    if (this.busy || this.saving || !this.folder) return false;
    this.busy = true;
    try {
      let changed = false;
      if (this.selected == null) {
        const { summaries, errors } = await loadSpecs(this.folder);
        const next = JSON.stringify([summaries, errors]);
        changed = next !== this.listKey;
        this.listKey = next;
        this.specs = summaries;
        this.errors = errors;
      } else {
        try {
          const spec = await loadSpec(this.folder, this.selected);
          const last = await lastRound(this.folder, spec.state);
          const ready = autoReview(spec.state, spec.doc, last?.doc ?? null);
          if (ready) {
            await saveState(this.folder, ready);
            spec.state = ready;
          }
          // While the plan isn't there, the approved spec stays readable under the handoff.
          if (spec.doc == null && spec.state.phase === "plan" && spec.state.paths?.spec) spec.specDoc = await this.readSpec(spec.state);
          if (spec.doc !== this.spec?.doc || spec.specDoc !== this.spec?.specDoc || JSON.stringify(spec.state) !== JSON.stringify(this.spec?.state)) {
            this.spec = spec;
            this.pieces = pieces(spec.doc ?? spec.specDoc ?? "");
            this.changes = last && spec.doc != null && spec.state.status === "review" ? roundChanges(last.doc, spec.doc, last.comments) : null;
            this.error = null;
            changed = true;
            this.diagramsDirty = true;
            this.build = null;
            await this.pollBuild(); // first fill; reload only runs from tasks and timers
          }
        } catch (e) {
          if (this.error !== String(e.message)) changed = true;
          this.error = String(e.message);
        }
      }
      return changed;
    } finally {
      this.busy = false;
    }
  }

  async readSpec(state) {
    const rel = state.paths.spec;
    try {
      return (await readTextFile(rel.startsWith("/") ? rel : `${this.folder.replace(/\/$/, "")}/${rel}`)) ?? null;
    } catch {
      return null;
    }
  }

  // ---- comments: handlers run from events, never from render() ---------------------------------

  onSelect(i, selection, cx) {
    if (!selection) return; // keep the last selection: clicking the comment box clears it
    this.sel = selectionAnchor(this.spec.doc, this.starts(), this.pieces[i], selection.range);
    if (this.sel.ok) this.input.focus();
    cx.notify();
  }

  starts() {
    if (this.startsDoc !== this.spec.doc) {
      this.startsDoc = this.spec.doc;
      this.startsCache = lineStarts(this.spec.doc);
    }
    return this.startsCache;
  }

  add(cx) {
    if (!this.sel?.ok) return;
    this.change(cx, (s) => addComment(s, this.sel, this.input.value()), () => {
      this.input.set_value("");
      this.sel = null;
    });
  }

  edit(i, cx) {
    this.editing = i;
    this.editInput.set_value(this.spec.state.pending[i].body);
    this.editInput.focus();
    cx.notify();
  }

  saveEdit(cx) {
    if (this.editing == null) return;
    const i = this.editing;
    this.change(cx, (s) => editComment(s, i, this.editInput.value()), () => { this.editing = null; });
  }

  remove(i, cx) {
    this.change(cx, (s) => removeComment(s, i), () => { this.editing = null; });
  }

  jump(i, cx) {
    const at = pieceIndexAt(this.pieces, this.spec.state.pending[i].start);
    if (at >= 0) this.scroll.scroll_to_item(at);
    cx.notify();
  }

  // Apply a pure state change, show it at once, and save it. A refused change shows its reason;
  // a failed save puts the on-disk state back so the panel never shows what isn't saved.
  change(cx, fn, after) {
    let next;
    try {
      next = fn(this.spec.state);
    } catch (e) {
      this.noteError = String(e.message);
      cx.notify();
      return;
    }
    const prev = this.spec.state;
    this.spec = { ...this.spec, state: next };
    this.noteError = null;
    after();
    cx.notify();
    this.saving = true;
    cx.spawn(async (cx) => {
      try {
        await saveState(this.folder, next);
      } catch (e) {
        this.spec = { ...this.spec, state: prev };
        this.noteError = `Couldn't save the comments: ${e.message ?? e}`;
      } finally {
        this.saving = false;
      }
      cx.notify();
    });
  }

  // ---- submit (S4): a handler; nothing is sent anywhere until the person presses Submit ----------

  ownerProps(phase = this.spec.state.phase) {
    const o = this.spec.state.owners?.[phase];
    const label = ownerAlive(o) ? `terminal ${o.terminal}` : "none";
    return { label, pick: this.ownerPick, onOpen: (cx) => this.openOwnerPick(cx), onPick: (c, cx) => this.pickOwner(c, cx),
      onSelect: (c, cx) => { if (this.ownerPick) { this.ownerPick = { ...this.ownerPick, selected: c.terminal, confirm: false }; cx.notify(); } },
      onSend: (cx) => this.sendOwner(cx), onUnconfirm: (cx) => { if (this.ownerPick) { this.ownerPick = { ...this.ownerPick, confirm: false }; cx.notify(); } },
      onNew: (cx) => this.startNewOwner(cx), onCancel: (cx) => { this.ownerPick = null; cx.notify(); } };
  }

  // ---- owner: claim a live agent terminal as the phase's owner ------------------------------------

  // The picker, when `phase` has no live owner and live agent terminals exist. `resume` is what to
  // run once one is picked ("submit" | "approve"); `title` words the question.
  // True when the picker was opened (the caller stops and waits).
  askOwner(cx, phase, resume, title) {
    const owner = this.spec.state.owners?.[phase];
    const choices = ownerAlive(owner) ? [] : liveAgents({ skip: owner?.terminal, folder: this.folder });
    if (!needsOwnerPick({ alive: false, choices })) return false;
    this.ownerPick = { choices, resume, phase, title, selected: preselected(choices)?.terminal ?? null, confirm: false };
    this.noteError = null;
    cx.notify();
    return true;
  }

  openOwnerPick(cx) {
    if (this.saving || this.submitting) return;
    const { state } = this.spec;
    const owner = state.owners?.[state.phase];
    const alive = ownerAlive(owner);
    const choices = liveAgents({ skip: alive ? null : owner?.terminal, owner: alive ? owner.terminal : undefined, folder: this.folder });
    this.ownerPick = { choices, resume: null, phase: state.phase, selected: preselected(choices)?.terminal ?? null, confirm: false };
    cx.notify();
  }

  // The primary button: send to the selected agent. One in another space asks once first; nothing is
  // claimed or sent until that is confirmed.
  sendOwner(cx) {
    const pick = this.ownerPick;
    const choice = pick?.choices.find((c) => c.terminal === pick.selected);
    if (!choice || this.saving) return;
    if (choice.other && !pick.confirm) {
      this.ownerPick = { ...pick, confirm: true };
      cx.notify();
      return;
    }
    this.pickOwner(choice, cx);
  }

  resumeAfterOwner(cx, resume, fresh) {
    if (resume === "submit") this.submit(cx, fresh);
    else if (resume === "approve") this.approve(cx, fresh);
  }

  pickOwner(choice, cx) {
    const pick = this.ownerPick;
    if (!pick || this.saving) return;
    if (pick.resume === "handoff") {
      this.handoff(cx, choice, pick.approve);
      return;
    }
    const { state } = this.spec;
    this.saving = true;
    cx.spawn(async (cx) => {
      let failed = null;
      try {
        const next = claimOwner(state, pick.phase ?? state.phase, choice);
        await saveState(this.folder, next);
        this.spec = { ...this.spec, state: next };
        this.ownerPick = null;
        this.noteError = null;
      } catch (e) {
        failed = `Couldn't set the owner: ${e.message ?? e}`;
        this.noteError = failed;
      } finally {
        this.saving = false;
      }
      cx.notify();
      if (pick.resume && !failed) this.resumeAfterOwner(cx, pick.resume, false);
    });
  }

  // "Start a new agent": the action goes ahead and opens a tab as before.
  // In the Approve spec picker it starts a plan agent for the spec (no Assistant needed).
  startNewOwner(cx) {
    const resume = this.ownerPick?.resume;
    const approve = this.ownerPick?.approve;
    if (resume === "handoff") {
      this.ownerPick = null;
      this.handoff(cx, null, Boolean(approve));
      return;
    }
    this.ownerPick = null;
    this.resumeAfterOwner(cx, resume, true);
  }

  submit(cx, fresh = false) {
    if (this.submitting || this.saving) return;
    const { state, doc } = this.spec;
    let out;
    try {
      out = submitReview(state);
      if (doc == null) throw new Error(`The ${state.phase} document isn't there, so there is nothing to keep as this round.`);
    } catch (e) {
      this.noteError = String(e.message);
      cx.notify();
      return;
    }
    if (!fresh && this.askOwner(cx, state.phase, "submit", "Send this review to which agent?")) return;
    this.submitting = true;
    this.saving = true; // the poll must not reload state.json under a half-finished Submit
    this.noteError = null;
    cx.notify();
    cx.spawn(async (cx) => {
      let sent = false;
      try {
        const phase = state.phase;
        const file = state.paths[phase];
        const text = reviewText(file, out.round, out.comments);
        await saveRound(this.folder, state, { doc, comments: out.comments, file });
        let next = out.state;
        const owner = state.owners?.[phase];
        if (ownerAlive(owner)) {
          await sendMessage(owner.terminal, text);
        } else {
          const models = await modelsFor(this.folder, state);
          const started = await startAgent(cx, { folder: this.folder, model: models[phase], name: `${state.id} ${phase}`, message: firstMessage(file, text) });
          next = setOwner(next, phase, started);
        }
        sent = true;
        await saveState(this.folder, next);
        this.spec = { ...this.spec, state: next };
      } catch (e) {
        this.noteError = sent
          ? `The review was sent, but saving the round failed: ${e.message ?? e}. Don't submit again; remove the comments by hand.`
          : `Couldn't submit: ${e.message ?? e}`;
      } finally {
        this.submitting = false;
        this.saving = false;
      }
      cx.notify();
    });
  }

  // ---- approve (S6): a handler; nothing is sent until the person presses Approve ------------------
  // Approve spec hands the spec to the space's Assistant to run specd-plan (specd starts no agent);
  // Approve plan moves the spec to build and tells the plan's owner to create and start the tasks
  // itself (a new plan agent when the owner is gone).

  approve(cx, fresh = false) {
    if (this.approving || this.saving) return;
    const { state } = this.spec;
    const block = approveBlock(state);
    if (block) {
      this.noteError = block;
      cx.notify();
      return;
    }
    if (state.phase === "spec") {
      this.handoffTo(cx, true);
      return;
    }
    if (!fresh && this.askOwner(cx, "plan", "approve", "Which agent should create the tasks?")) return;
    this.approving = true;
    this.saving = true; // the poll must not reload state.json under a half-finished approval
    this.noteError = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        if (!(await taskAvailable())) throw new Error("Approve plan creates the build tasks with herdr-task (Shepherdr), which isn't installed here. Nothing was changed. Install it, or build from the tasks file by hand.");
        const config = await folderConfig(this.folder);
        const plan = planDispatchApproval({ state, config });
        const owner = state.owners?.plan;
        let started = null;
        if (ownerAlive(owner)) await sendMessage(owner.terminal, plan.message);
        else started = await startAgent(cx, { folder: this.folder, model: plan.model, name: `${state.id} plan`, message: plan.message });
        const next = started ? setOwner(plan.state, "plan", started) : plan.state;
        await saveState(this.folder, next);
        this.spec = { ...this.spec, state: next, path: shownDocPath(this.folder, next), doc: null }; // the new phase's document
        this.pieces = [];
        this.changes = null;
        this.sel = null;
      } catch (e) {
        this.noteError = `Couldn't approve: ${e.message ?? e}`;
      } finally {
        this.approving = false;
        this.saving = false;
      }
      cx.notify();
    });
  }

  // Find the spec's space's Assistant: one is sent to at once; several, or none here but some in
  // other spaces, open the picker (nothing is sent until one is picked); none anywhere takes the
  // specd starting a plan agent itself, so a Herdr without Shepherdr works.
  handoffTo(cx, approve) {
    const found = findAssistant(this.folder);
    if (found.kind === "one") return this.handoff(cx, found.target, approve);
    if (found.choices.length) {
      const here = found.space || "This space";
      this.ownerPick = { choices: found.choices, resume: "handoff", approve, phase: "plan", selected: null, confirm: false,
        title: found.kind === "several" ? `${here} has ${found.choices.filter((c) => !c.other).length} Assistants. Hand the plan to which one?` : `${here} has no Assistant. Hand the plan to one in another space?` };
      this.noteError = null;
      cx.notify();
      return;
    }
    // No Assistant anywhere (no Shepherdr, or none started): specd starts the plan agent itself.
    return this.handoff(cx, null, approve);
  }

  // Approve (when `approve`) and send the one handoff message to `target` (null: no Assistant, so
  // specd starts a plan agent with the message as its first one). The state is saved first, so a failed send is retried with Send again.
  handoff(cx, target, approve) {
    if (this.approving || this.saving) return;
    const { state } = this.spec;
    let next;
    let message;
    try {
      ({ state: next, message } = approve ? planApproval({ state }) : { state, message: handoffMessage(state.paths) });
      if (target && target.terminal !== state.owners?.plan?.terminal) {
        next = setOwner(next, "plan", { terminal: target.terminal, ...(target.tab ? { tab: target.tab } : {}), ...(target.space ? { space: target.space } : {}),
          ...(target.spaceName !== undefined ? { assistant: target.spaceName } : {}), at: Date.now() });
      }
    } catch (e) {
      this.noteError = String(e.message ?? e);
      cx.notify();
      return;
    }
    this.ownerPick = null;
    this.approving = true;
    this.saving = true; // the poll must not reload state.json under a half-finished handoff
    this.noteError = null;
    cx.notify();
    cx.spawn(async (cx) => {
      let saved = false;
      try {
        if (next !== state) await saveState(this.folder, next);
        saved = true;
        if (!target) {
          const models = await modelsFor(this.folder, next);
          const started = await startAgent(cx, { folder: this.folder, model: models.plan, name: `${next.id} plan`, message });
          next = setOwner(next, "plan", started);
          await saveState(this.folder, next);
        }
        if (approve) {
          const specDoc = this.spec.doc;
          this.spec = { ...this.spec, state: next, path: shownDocPath(this.folder, next), doc: null, specDoc };
          this.pieces = pieces(specDoc ?? "");
          this.changes = null;
          this.sel = null;
        } else this.spec = { ...this.spec, state: next };
        if (target) await sendMessage(target.terminal, message);
      } catch (e) {
        this.noteError = saved ? `Couldn't ${target ? "send to the Assistant" : "start the plan agent"}: ${e.message ?? e}. Press Send again.` : `Couldn't approve: ${e.message ?? e}`;
      } finally {
        this.approving = false;
        this.saving = false;
      }
      cx.notify();
    });
  }

  // "Send again": to the same Assistant while it's there, else look again.
  sendAgain(cx) {
    if (!this.spec || this.approving || this.saving) return;
    const owner = this.spec.state.owners?.plan;
    if (ownerAlive(owner)) this.handoff(cx, { terminal: owner.terminal }, false);
    else this.handoffTo(cx, false);
  }

  openAssistant(cx) {
    const owner = this.spec?.state.owners?.plan;
    if (ownerAlive(owner)) showAssistant(owner);
    cx.notify();
  }

  // What the pane shows while the plan isn't there yet, else null.
  waiting() {
    if (!this.spec || this.spec.doc != null) return null;
    return waitingFor({ state: this.spec.state, alive: ownerAlive(this.spec.state.owners?.plan) });
  }

  // ---- build status (S9): polled from a timer, never from render() ------------------------------

  async pollBuild() {
    const state = this.spec?.state;
    if (!shouldPoll({ visible: window()?.visible, phase: state?.phase, busy: this.buildBusy })) return;
    this.buildBusy = true;
    try {
      const lines = await loadTaskLines(this.folder, state.id);
      const dirs = repoFolders(lines, this.folder);
      const lists = {};
      await Promise.all(dirs.map(async (d) => { lists[d] = await listTasks(d); }));
      this.build = buildGroups({ lines, lists, folder: this.folder });
    } finally {
      this.buildBusy = false;
    }
  }

  // Clicking an item: no Herdr command opens a task in the Tasks tab, so copy its ref.
  copyRef(ref, cx) {
    cx.write_to_clipboard(ref);
    this.copied = ref;
    cx.notify();
  }

  // ---- new spec (S1): handlers only ------------------------------------------------------------

  async fillModels() {
    try {
      const m = FLOW.phases.spec;
      this.newInputs.model.set_value(m.model);
      this.newInputs.effort.set_value(m.effort ?? "");
    } catch (e) {
      this.newError = { message: String(e?.message ?? e) };
    }
  }

  startNewForm(cx) {
    this.creating = { folder: this.folder };
    this.newError = null;
    this.newInputs.id.set_value("");
    this.newInputs.brief.set_value("");
    cx.spawn(async (cx) => { await this.fillModels(); cx.notify(); });
    cx.notify();
  }

  changeNewFolder(cx) {
    cx.spawn(async (cx) => {
      const f = await pickFolder({ prompt: "Choose the folder for the spec" });
      if (f) {
        this.folder = f;
        this.creating = { ...this.creating, folder: f };
        this.listKey = null;
      }
      cx.notify();
    });
  }

  startNew(cx) {
    if (this.newBusy || !this.creating) return;
    this.newBusy = true;
    this.newError = null;
    cx.notify();
    cx.spawn(async (cx) => {
      let id = null;
      try {
        const config = await folderConfig(this.folder);
        const model = this.newInputs.model.value().trim();
        const effort = this.newInputs.effort.value().trim();
        const { state, model: chosen, message } = planNewSpec({
          config, id: this.newInputs.id.value(), brief: this.newInputs.brief.value(),
          existingIds: await usedIds(this.folder),
          models: model ? { spec: { model, ...(effort ? { effort } : {}) } } : undefined,
        });
        id = state.id;
        await createState(this.folder, state);
        const started = await startAgent(cx, { folder: this.folder, model: chosen, name: `${state.id} spec`, message });
        await saveState(this.folder, setOwner(state, "spec", started));
        this.creating = null;
        await this.open(state.id);
      } catch (e) {
        this.newError = { message: String(e?.message ?? e), usedId: e?.code === "used" ? e.id : null };
        if (id && e?.code !== "used") this.newError.message = `${this.newError.message} The spec ${id} was created; open it from the list.`;
      } finally {
        this.newBusy = false;
      }
      cx.notify();
    });
  }

  openUsed(id, cx) {
    this.creating = null;
    this.newError = null;
    cx.spawn(async (cx) => { await this.open(id); cx.notify(); });
  }

  async open(id) {
    this.selected = id;
    this.spec = null;
    this.pieces = [];
    this.error = null;
    this.at = 0;
    this.sel = null;
    this.editing = null;
    this.noteError = null;
    this.ownerPick = null;
    await this.reload();
  }

  async back() {
    this.selected = null;
    this.spec = null;
    this.listKey = null;
    await this.reload();
  }

  async command(c, cx) {
    if (c === "top") this.scroll.scroll_to_item(0);
    else if (c === "open-first") {
      if (this.selected == null) await this.reload();
      if (this.specs[0]) await this.open(this.specs[0].id);
    } else if (c === "next") {
      this.at = Math.min(this.at + 1, Math.max(0, this.pieces.length - 1));
      this.scroll.scroll_to_item(this.at);
    } else if (c === "back") await this.back();
    else if (c === "approve") this.approve(cx);
    else if (c === "new") {
      this.creating = { folder: this.folder };
      await this.fillModels();
    } else if (c === "settings") this.openSettings();
  }

  // The width rule every view reads: the layout now, and the hook that keeps viewW current.
  fit() { return { layout: layoutFor(this.viewW), onViewSize: (w, cx) => { if (Math.abs(w - this.viewW) > 2) { this.viewW = w; cx.notify(); } } }; }

  render(_cx) {
    const t = theme();
    if (this.handedOff) return div().size_full().p(16).bg(t.background).text_color(t.muted ?? t.foreground).child("Opening specd…");
    if (this.zoom) return zoomView({ t, pic: this.zoom, onClose: () => closeOverlay(props().overlay) });
    if (this.settingsOnly) {
      return div().size_full().bg(t.background).text_color(t.foreground).child(
        settingsView({ t, mmdcInput: this.mmdcInput, puppeteerInput: this.puppeteerInput, saved: this.settingsSaved,
          hasFolder: !!this.folder, agents: ["coordinator", "worker"].map((role) => ({ role, ...this.agentInputs[role], ...this.agentStatus[role], applies: this.agentApplies(role) })),
          onNone: (role, cx) => this.noneForFolder(role, cx), onReset: (role, cx) => this.resetFolder(role, cx),
          onSave: (cx) => this.saveDiagramSettings(cx), onBack: (c) => this.closeSettings(c), ...this.fit() }));
    }
    if (!this.folder) return div().size_full().p(16).bg(t.background).text_color(t.foreground).child("No folder: focus a terminal first");
    if (this.creating) {
      return div().size_full().bg(t.background).text_color(t.foreground).child(
        newView({ t, form: this.creating, inputs: this.newInputs, error: this.newError, busy: this.newBusy,
          onChangeFolder: (cx) => this.changeNewFolder(cx), onOpenUsed: (id, cx) => this.openUsed(id, cx),
          onStart: (cx) => this.startNew(cx), onCancel: (cx) => { this.creating = null; this.newError = null; cx.notify(); }, ...this.fit() }));
    }
    if (this.selected == null) {
      return div().size_full().bg(t.background).text_color(t.foreground).child(
        list({ t, specs: this.specs, errors: this.errors, onNew: (cx) => this.startNewForm(cx), onOpen: (id, cx) => cx.spawn(async (cx) => { await this.open(id); cx.notify(); }), ...this.fit() }));
    }
    if (!this.spec) {
      return div().size_full().p(16).bg(t.background).text_color(t.muted).child(this.error ?? "Loading…");
    }
    if (this.spec.state.phase === "build") {
      return div().size_full().bg(t.background).text_color(t.foreground).child(
        buildView({ t, id: this.spec.state.id, build: this.build, copied: this.copied, onCopy: (r, cx) => this.copyRef(r, cx),
          onBack: (cx) => cx.spawn(async (cx) => { await this.back(); cx.notify(); }), ...this.fit() }));
    }
    return div().size_full().bg(t.background).text_color(t.foreground).child(
      documentView({ t, spec: this.spec, doc: this.spec.doc, pieces: this.pieces, scroll: this.scroll, error: this.error,
        changes: this.changes, changedOnly: this.changedOnly, onToggleChanged: (cx) => { this.changedOnly = !this.changedOnly; cx.notify(); },
        comments: { sel: this.sel, changes: this.changes, input: this.input, editInput: this.editInput, editing: this.editing, error: this.noteError,
          onSelect: (i, s, cx) => this.onSelect(i, s, cx), onEdit: (i, cx) => this.edit(i, cx),
          onRemove: (i, cx) => this.remove(i, cx), submitting: this.submitting, onSubmit: (cx) => this.submit(cx),
          owner: this.spec.state.phase === "spec" || this.spec.state.phase === "plan" ? this.ownerProps() : null, approveBlock: approveBlock(this.spec.state), approving: this.approving, approveLabel: this.spec.state.phase === "plan" ? "Approve plan" : "Approve spec", onApprove: this.spec.state.phase === "spec" || this.spec.state.phase === "plan" ? (cx) => this.approve(cx) : null,
          onJump: (i, cx) => this.jump(i, cx) },
        layout: layoutFor(this.viewW), onViewSize: (w, cx) => { if (Math.abs(w - this.viewW) > 2) { this.viewW = w; cx.notify(); } },
        diagrams: { store: this.diagrams, availW: this.docW - (layoutFor(this.viewW) === "narrow" ? 24 : 48), onOpen: (p, cx) => this.openZoom(p, cx),
          onSize: (w, cx) => { if (Math.abs(w - this.docW) > 4) { this.docW = w; cx.notify(); } },
        },
        waiting: this.waitingProps(),
        onBack: (cx) => cx.spawn(async (cx) => { await this.back(); cx.notify(); }) }));
  }

  waitingProps() {
    const w = this.waiting();
    if (!w) return null;
    return { ...w, busy: this.approving, error: this.noteError, owner: this.ownerPick ? this.ownerProps("plan") : null,
      onSendAgain: (cx) => this.sendAgain(cx), onOpen: (cx) => this.openAssistant(cx) };
  }
}
