// main.js's handlers driven the way a person would, headless: a fake model, the fake herdr-task,
// and render() after every step (its builders are inert, so this catches errors in the views' data).
import "./support/register.mjs";
import { test, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { setup, folder, tasks, clearTasks, NATIVE, TICKET, TICKET_ID } from "./support/folder.mjs";

const home = setup();
after(() => fs.rmSync(home, { recursive: true, force: true }));
beforeEach(clearTasks);
const { default: Specd } = await import("../mods/specd/main.js");
const F = await import("../mods/specd/io/files.js");
const { journal, run: herdrRun, panes } = await import("./support/herdr.mjs");

let pending = [];
const cx = { notify() {}, spawn(fn) { if (!/nextCommand/.test(fn)) pending.push(fn(cx)); } /* the dev command loop parks for good */, timer: { every() {}, after() {} }, sleep: () => Promise.resolve(), write_to_clipboard() {} };
const settle = async () => { while (pending.length) { const p = pending; pending = []; await Promise.all(p); } };

async function open(dir, id) {
  const v = new Specd();
  v.init({}, cx);
  v.folder = dir;
  await v.open(id);
  v.render(cx);
  return v;
}
async function step(v, fn) { fn(); v.render(cx); await settle(); v.render(cx); }

test("only the fake herdr-task ever ran", () => {
  const ran = journal.filter((e) => e.type === "exec").map((e) => e.argv[0]);
  for (const cmd of ran) assert.ok(cmd === "/bin/sh" || cmd.endsWith("test/support/herdr-task"), cmd);
});

// ---- palette commands: panel in the `specd` layout, tab elsewhere (core/place.js) -----------------

const H = await import("./support/herdr.mjs");
const PALETTE = JSON.parse(fs.readFileSync(new URL("../mods/specd/mod.json", import.meta.url), "utf8")).palette;
const runs = (command) => journal.filter((e) => e.type === "run" && e.command === command).map((e) => e.args);
const sharedWrites = () => journal.filter((e) => e.type === "setShared" && e.key === "specd.request").map((e) => e.value);

// What the palette does: `specd: Open` is mod.open (a copy of the mod as an overlay, props.overlay = its id);
// `specd: New spec` is tab.new with the entry's args, which starts a copy of the mod in that tab.
async function paletteTab(title) {
  const entry = PALETTE.find((p) => p.title === title);
  const overlay = entry.command === "mod.open";
  if (!overlay) H.run(entry.command, entry.args);
  const tabId = overlay ? null : H.focused()?.tab;
  H.setProps(overlay ? { overlay: "ov-1" } : entry.args.props ?? {});
  const v = new Specd();
  const timers = [];
  const tcx = { ...cx, timer: { every: (_ms, fn) => timers.push(fn) } };
  v.init({}, tcx);
  v.render(tcx);
  await settle();
  return { v, timers, tcx, tabId };
}
function reset(layoutName) {
  journal.length = 0;
  H.setLayoutName(layoutName);
  H.resetShared();
  H.setProps({});
  H.setFocused(null);
  H.setSpaces(null);
}
after(() => { H.setLayoutName(null); H.setProps({}); H.resetShared(); H.setFocused(null); });

test("specd: Open in the specd layout shows the panel's specd block: no tab, the overlay closes itself", async () => {
  reset("specd");
  const { v } = await paletteTab("specd: Open");
  const req = sharedWrites();
  assert.equal(req.length, 1);
  assert.equal(req[0].cmd, "open");
  assert.deepEqual(runs("layout.select"), [{ stack: "panel-body", child: "specd" }]);
  assert.deepEqual(runs("layout.show"), [{ id: "panel" }]);
  assert.deepEqual([runs("tab.new").length, runs("tab.close").length, H.spaces()[0].tabs.length], [0, 0, 0], "no tab is made");
  assert.deepEqual(journal.filter((e) => e.type === "closeOverlay"), [{ type: "closeOverlay", id: "ov-1" }]);
  assert.equal(v.handedOff, true);
});

test("specd: Open in a layout without the specd block opens a tab as before, and the overlay closes itself", async () => {
  for (const layoutName of ["shepherdr", null]) {
    reset(layoutName);
    await paletteTab("specd: Open");
    assert.deepEqual(runs("tab.new"), [{ mod: "specd", name: "specd", focus: true, props: { tab: true } }]);
    assert.deepEqual([sharedWrites().length, runs("layout.select").length, runs("layout.show").length], [0, 0, 0], String(layoutName));
    assert.deepEqual(journal.filter((e) => e.type === "closeOverlay"), [{ type: "closeOverlay", id: "ov-1" }]);
  }
});

for (const [title, cmd] of [["specd: Open", "open"], ["specd: New spec", "new"]]) {
  if (cmd === "new") test(`${title} in the specd layout: hands the request to the panel, selects it, closes its own tab`, async () => {
    reset("specd");
    const { v, tabId } = await paletteTab(title);
    const req = sharedWrites();
    assert.equal(req.length, 1);
    assert.equal(req[0].cmd, cmd);
    assert.ok(runs("layout.select").some((a) => a.stack === "panel-body" && a.child === "specd"));
    assert.deepEqual(runs("tab.close"), [{ id: tabId }]);
    assert.equal(H.spaces()[0].tabs.some((t) => t.id === tabId), false, "no specd tab left open");
    assert.equal(v.handedOff, true);
  });

  test(`${title} in the specd layout: the panel copy shows the ${cmd === "open" ? "list" : cmd} view`, async () => {
    reset("specd");
    const dir = folder(`place-${cmd}`, { files: TICKET });
    await paletteTab(title);
    // The panel copy starts after the request was written (its stack child was not running).
    H.setProps({});
    const panel = new Specd();
    const timers = [];
    const pcx = { ...cx, timer: { every: (_ms, fn) => timers.push(fn) } };
    panel.init({}, pcx);
    panel.folder = dir;
    await settle();
    assert.deepEqual([!!panel.creating, panel.selected], [cmd === "new", null]);
    assert.equal(panel.handedOff, undefined, "the panel copy never hands off");
    panel.render(pcx);
  });
}

test("a request written while the panel copy runs is taken on its poll, once", async () => {
  reset("specd");
  const panel = new Specd();
  const timers = [];
  const pcx = { ...cx, timer: { every: (_ms, fn) => timers.push(fn) } };
  panel.init({}, pcx);
  panel.folder = folder("place-poll", { files: TICKET });
  H.setFocused({ tab: "t", space: "s1", cwd: panel.folder });
  assert.equal(panel.creating, null);
  await paletteTab("specd: New spec");
  for (const t of timers) t(pcx);
  await settle();
  assert.ok(panel.creating, "the New spec form is up");
  panel.creating = null;
  for (const t of timers) t(pcx);
  await settle();
  assert.equal(panel.creating, null, "the same request is not taken twice");
});

test("a New spec request opens over an open spec; an Open request returns to the list", async () => {
  reset("specd");
  const dir = folder("place-over", { files: TICKET });
  const panel = await open(dir, TICKET_ID);
  assert.equal(panel.selected, TICKET_ID);
  await paletteTab("specd: Open");
  await panel.pollRequest(cx);
  assert.equal(panel.selected, null);
});

test("a palette request opens the New spec form over an open spec", async () => {
  reset("specd");
  const dir = folder("place-settings", { files: TICKET });
  const panel = await open(dir, TICKET_ID);
  await paletteTab("specd: New spec");
  await panel.pollRequest(cx);
  assert.ok(panel.creating);
});

test("an old request is not acted on when the panel copy starts", () => {
  reset("specd");
  H.setShared("specd.request", { cmd: "new", props: { new: true }, at: Date.now() - 11000 });
  const panel = new Specd();
  panel.init({}, cx);
  assert.equal(panel.creating, null);
});

test("outside the specd layout the palette commands still open a tab", async () => {
  for (const layoutName of ["shepherdr", null]) {
    reset(layoutName);
    const { v } = await paletteTab("specd: New spec");
    assert.deepEqual([sharedWrites().length, runs("tab.close").length, runs("layout.select").length], [0, 0, 0]);
    assert.ok(v.creating, "the tab copy shows the New spec form itself");
    assert.equal(v.handedOff, undefined);
  }
});

test("the diagram zoom window is never redirected", () => {
  reset("specd");
  H.run("tab.new", { mod: "specd", name: "specd", focus: true });
  H.setProps({ diagram: { svg: "x" } });
  const v = new Specd();
  v.init({}, cx);
  assert.deepEqual([sharedWrites().length, runs("tab.close").length], [0, 0]);
  assert.ok(v.zoom);
});

// ---- the panel follows the focused space -----------------------------------------------------------

async function panelAt(dirA) {
  reset("specd");
  H.setFocused({ tab: "t", space: "s1", cwd: dirA });
  const v = new Specd();
  const timers = [];
  const pcx = { ...cx, timer: { every: (_ms, fn) => timers.push(fn) } };
  v.init({}, pcx);
  await settle();
  const tick = async () => { for (const t of timers) t(pcx); await settle(); };
  return { v, tick };
}
const titles = (v) => v.specs.map((s) => s.id);

test("at the list, focusing a terminal in another folder shows that folder's specs", async () => {
  const a = folder("follow-a", { files: TICKET });
  const b = folder("follow-b", { files: { "specs/other-spec.md": "# Other\n" } });
  const { v, tick } = await panelAt(a);
  assert.deepEqual([v.folder, titles(v)], [a, [TICKET_ID]]);
  H.setFocused({ tab: "t2", space: "s2", cwd: b });
  await tick();
  assert.deepEqual([v.folder, titles(v)], [b, ["other"]]);
  assert.deepEqual(journal.filter((e) => e.type === "watch").map((e) => e.dir).slice(-2), [a, b], "the watcher follows");
});

test("with a spec, the New spec form open, the folder stays until Back or Cancel", async () => {
  const a = folder("pin-a", { files: TICKET });
  const b = folder("pin-b", { files: TICKET });
  const { v, tick } = await panelAt(a);
  await v.open(TICKET_ID);
  H.setFocused({ tab: "t2", space: "s2", cwd: b });
  await tick();
  assert.deepEqual([v.folder, v.selected], [a, TICKET_ID]);
  await v.back();
  await tick();
  assert.equal(v.folder, b);
  H.setFocused({ tab: "t", space: "s1", cwd: a });
  v.creating = { folder: b };
  await tick();
  assert.equal(v.folder, b, "New spec form open");
  v.creating = null;
  await tick();
  assert.equal(v.folder, a, "after Cancel");
});

test("no folder shows the message and recovers when a terminal is focused", async () => {
  const a = folder("rec-a", { files: TICKET });
  const { v, tick } = await panelAt(null);
  H.setFocused(null);
  await tick();
  assert.equal(v.folder, null);
  H.setFocused({ tab: "t", space: "s1", cwd: a });
  await tick();
  H.setFocused({ tab: "p", space: "s9" }); // focus on the panel itself: no cwd, no space folder
  await tick();
  assert.equal(v.folder, a, "keeps the last folder");
  v.folder = null;
  v.render(cx);
  H.setFocused({ tab: "t", space: "s1", cwd: a });
  await tick();
  assert.deepEqual([v.folder, titles(v)], [a, [TICKET_ID]]);
});

test("a tab copy never follows the focus", async () => {
  const a = folder("tab-a", { files: TICKET });
  const b = folder("tab-b", { files: TICKET });
  reset(null);
  H.setFocused({ tab: "t", space: "s1", cwd: a });
  H.setProps({ tab: true });
  const v = new Specd();
  const timers = [];
  const tcx = { ...cx, timer: { every: (_ms, fn) => timers.push(fn) } };
  v.init({}, tcx);
  await settle();
  H.setFocused({ tab: "t2", space: "s2", cwd: b });
  for (const t of timers) t(tcx);
  await settle();
  assert.equal(v.folder, a);
});

test("the review renders at narrow and wide widths without throwing", async () => {
  const dir = folder("widths", { files: TICKET });
  const v = await open(dir, TICKET_ID);
  for (const w of [280, 510, 639, 640, 900]) {
    v.viewW = w;
    assert.doesNotThrow(() => v.render(cx), String(w));
  }
});

test("every view renders at 280, 510 and 900px without throwing", async () => {
  const dir = folder("all-widths", { files: TICKET });
  const v = await open(dir, TICKET_ID);
  await settle(); // init's own reload may still hold the lock when open() ran
  if (!v.spec) await v.open(TICKET_ID);
  assert.ok(v.spec, String(v.error));
  const widths = [280, 510, 900];
  const at = (name, w) => assert.doesNotThrow(() => v.render(cx), `${name} at ${w}`);

  // The review, then the list, then the new spec form.
  await v.back();
  for (const w of widths) { v.viewW = w; at("list", w); }
  await step(v, () => v.startNewForm(cx));
  for (const w of widths) { v.viewW = w; at("new spec form", w); }
  v.newError = { message: `${TICKET_ID} is already used`, usedId: TICKET_ID };
  for (const w of widths) { v.viewW = w; at("new spec form with error", w); }
  v.creating = null;
  for (const folderProp of [dir, undefined]) {
    H.setProps({ settings: true, folder: folderProp, overlay: "ov-s" });
    const s = new Specd();
    s.init({}, cx);
    await settle();
    for (const w of widths) { s.viewW = w; assert.doesNotThrow(() => s.render(cx), `settings at ${w}`); }
  }
  H.setProps({});
});

// The settings overlay is this mod started with props.settings (+ props.folder); open() builds one.
async function settingsOverlay(dir) {
  H.setProps({ settings: true, folder: dir, overlay: "ov-s" });
  const s = new Specd();
  s.init({}, cx);
  await settle();
  s.render(cx);
  H.setProps({});
  return s;
}

test("the settings command opens the overlay with the folder; the list and review headers have no gear", async () => {
  const dir = folder("settings", { files: NATIVE });
  const v = await open(dir, "streaks");
  await settle();
  await v.reload();
  journal.length = 0;
  await step(v, () => v.command("settings", cx));
  assert.deepEqual(journal.filter((e) => e.type === "openOverlay").map((e) => e.spec),
    [{ mod: "specd", kind: "dialog", frame: "none", width: 860, height: 0.92, props: { settings: true, folder: dir } }]);
  assert.equal(v.settingsPage, undefined, "no in-panel settings state");
  assert.equal(v.openSettings.length, 0);
  // Elements are inert here, so check the views' source: no gear, and nothing that opens the page in the panel.
  for (const f of ["ui/list.js", "ui/document.js", "main.js"]) {
    const src = fs.readFileSync(new URL(`../mods/specd/${f}`, import.meta.url), "utf8");
    assert.doesNotMatch(src, /⚙|gear|onSettings|settingsPage|closeSettings\(cx\)/, f);
  }
  await step(v, () => v.back());
});

test("settings overlay: Save keeps the diagram settings, Close closes the overlay", async () => {
  const dir = folder("settings-ov", { files: NATIVE });
  const s = await settingsOverlay(dir);
  assert.equal(s.settingsOnly, true);
  assert.equal(s.folder, dir);
  s.mmdcInput.set_value("/opt/mmdc");
  s.puppeteerInput.set_value("/opt/pp.json");
  await step(s, () => s.saveDiagramSettings(cx));
  assert.deepEqual([s.diagrams.settings.mmdc, s.diagrams.settings.puppeteer], ["/opt/mmdc", "/opt/pp.json"]);
  assert.equal(s.settingsSaved, true);
  H.setProps({ overlay: "ov-s" });
  journal.length = 0;
  s.closeSettings();
  assert.deepEqual(journal.filter((e) => e.type === "closeOverlay"), [{ type: "closeOverlay", id: "ov-s" }]);
  H.setProps({});
});

test("settings overlay: renders with and without props.folder; the override editors exist only with a folder", async () => {
  const dir = folder("settings-fol", { files: NATIVE });
  const withF = await settingsOverlay(dir);
  const noF = await settingsOverlay(undefined);
  assert.equal(noF.folder, null);
  assert.doesNotThrow(() => { withF.render(cx); noF.render(cx); });
  // With no folder an override can't be saved: the user default still can.
  noF.agentInputs.worker.folder.set_value("x");
  await step(noF, () => { pending.push(noF.saveAgent("worker", "folder", cx)); });
  assert.match(noF.agentStatus.worker.error, /no folder/);
  const src = fs.readFileSync(new URL("../mods/specd/ui/settings.js", import.meta.url), "utf8");
  assert.match(src, /hasFolder \? \[/);
});

test("agents settings: user default and folder override save, merge, reset", async () => {
  const store = {};
  globalThis.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, x) => { store[k] = x; } };
  try {
    const dir = folder("agents-set", { files: TICKET });
    fs.mkdirSync(`${dir}/.specd`, { recursive: true });
    const cfgPath = `${dir}/.specd/config.json`;
    fs.writeFileSync(cfgPath, JSON.stringify({ models: { worker: "opus" } }));
    const v = await settingsOverlay(dir);
    const { user, folder: fol } = v.agentInputs.worker;
    // user default -> localStorage
    user.set_value("Be kind.");
    await step(v, () => { pending.push(v.saveAgent("worker", "user", cx)); });
    assert.deepEqual(JSON.parse(store["specd.instructions"]), { worker: "Be kind." });
    assert.equal(v.agentApplies("worker"), "Worker instructions: your default (8 chars)");
    // folder override merges into the config; models survive
    fol.set_value("Folder rules.");
    await step(v, () => { pending.push(v.saveAgent("worker", "folder", cx)); });
    assert.deepEqual(JSON.parse(fs.readFileSync(cfgPath, "utf8")), { models: { worker: "opus" }, instructions: { worker: "Folder rules." } });
    assert.equal(v.agentStatus.worker.error, null);
    assert.equal(v.agentApplies("worker"), "Worker instructions: from this folder (13 chars)");
    // "none for this folder" writes "", which beats the default
    await step(v, () => { pending.push(v.noneForFolder("worker", cx)); });
    assert.equal(JSON.parse(fs.readFileSync(cfgPath, "utf8")).instructions.worker, "");
    assert.equal(v.agentApplies("worker"), "Worker instructions: none");
    // Reset removes only the key; the default applies again
    await step(v, () => { pending.push(v.resetFolder("worker", cx)); });
    assert.deepEqual(JSON.parse(fs.readFileSync(cfgPath, "utf8")), { models: { worker: "opus" } });
    assert.equal(fol.value(), "");
    assert.equal(v.agentApplies("worker"), "Worker instructions: your default (8 chars)");
    // a file changed on disk since the page read it is merged into, not refused
    fs.writeFileSync(cfgPath, JSON.stringify({ models: { worker: "sonnet" } }));
    fol.set_value("Mine.");
    await step(v, () => { pending.push(v.saveAgent("worker", "folder", cx)); });
    assert.equal(v.agentStatus.worker.error, null);
    assert.deepEqual(JSON.parse(fs.readFileSync(cfgPath, "utf8")), { models: { worker: "sonnet" }, instructions: { worker: "Mine." } });
    // closing right after typing keeps the pending override
    fol.set_value("Typed then closed.");
    v.agentTyped("worker", "folder", cx);
    H.setProps({ overlay: "ov-flush" });
    await v.closeSettings(cx);
    assert.equal(JSON.parse(fs.readFileSync(cfgPath, "utf8")).instructions.worker, "Typed then closed.");
    H.setProps({});
    await step(v, () => v.loadAgents(cx)); // reopening the overlay reads the file again
    fol.set_value("Mine.");
    await step(v, () => { pending.push(v.saveAgent("worker", "folder", cx)); });
    assert.deepEqual(JSON.parse(fs.readFileSync(cfgPath, "utf8")), { models: { worker: "sonnet" }, instructions: { worker: "Mine." } });
    assert.equal(v.agentStatus.worker.error, null);
  } finally {
    delete globalThis.localStorage;
  }
});

test("agents settings: a failed save keeps the typed text and says so", async () => {
  globalThis.localStorage = { getItem: () => null, setItem() { throw new Error("storage full"); } };
  try {
    const dir = folder("agents-fail", { files: TICKET });
    const v = await settingsOverlay(dir);
    v.agentInputs.coordinator.user.set_value("keep me");
    await step(v, () => { pending.push(v.saveAgent("coordinator", "user", cx)); });
    assert.match(v.agentStatus.coordinator.error, /storage full/);
    assert.equal(v.agentInputs.coordinator.user.value(), "keep me");
    fs.mkdirSync(`${dir}/.specd`, { recursive: true });
    fs.writeFileSync(`${dir}/.specd/config.json`, "{broken");
    await step(v, () => v.loadAgents(cx)); // reopening the overlay reads the file again
    v.agentInputs.coordinator.folder.set_value("x");
    await step(v, () => { pending.push(v.saveAgent("coordinator", "folder", cx)); });
    assert.match(v.agentStatus.coordinator.error, /not valid JSON/);
    assert.equal(fs.readFileSync(`${dir}/.specd/config.json`, "utf8"), "{broken");
  } finally {
    delete globalThis.localStorage;
  }
});

test("the panel copy gives a new coordinator its instructions once (specd.instructed), and sends nothing without any", async () => {
  const dir = folder("coord1");
  const v = await open(dir, null);
  const sends = () => journal.filter((e) => e.type === "hc" && e.args[0] === "send").length;
  const before = sends();
  H.setTerminals([{ address: "coord-t", state: "live", labels: { "herdr.role": "coordinator" }, cwd: dir }]);
  assert.equal(await v.instructCoordinators(), 0, "no instructions: nothing sent");
  globalThis.localStorage = { getItem: () => JSON.stringify({ coordinator: "Say PINEAPPLE." }), setItem() {} };
  try {
    assert.equal(await v.instructCoordinators(), 1);
    assert.equal(await v.instructCoordinators(), 0, "labelled: not again");
    assert.equal(sends() - before, 1);
    assert.equal(H.terminals()[0].labels["specd.instructed"], "1");
  } finally {
    delete globalThis.localStorage;
    H.setTerminals([]);
  }
});

// ---- Approve spec hands off to the space's Assistant ----------------------------------------------

const PLAN_FILE = `plans/${TICKET_ID}-plan.md`;
const SPEC_FILE = `specs/${TICKET_ID}-spec.md`;
const sendsTo = () => journal.filter((e) => e.type === "hc" && e.args[0] === "send").map((e) => ({ to: e.args[1], text: e.args[2] }));
const assistant = (address, space, extra = {}) => ({ address, state: "live", cwd: "/x", labels: { "herdr.role": "coordinator", "herdr.space": space, "herdr.tab": `${space}-tab` }, ...extra });
async function handoffSpec(name, terminals) {
  const dir = folder(name, { files: TICKET });
  H.setSpaces([{ id: "sp-home", name: "home", folder: dir, tabs: [] }, { id: "sp-far", name: "far", folder: "/far", tabs: [] }]);
  H.setTerminals(terminals);
  const v = await open(dir, TICKET_ID);
  await settle();
  if (!v.spec) await v.open(TICKET_ID);
  journal.length = 0;
  return { dir, v };
}
const onDisk = (dir) => JSON.parse(fs.readFileSync(`${dir}/.specd/specs/${TICKET_ID}/state.json`, "utf8"));
const cleanup = () => { H.setTerminals([]); H.setSpaces(null); };

test("Approve spec sends one message, to the space's Assistant, naming specd-plan and the spec; no agent starts", async (t) => {
  t.after(cleanup);
  const { dir, v } = await handoffSpec("handoff-one", [assistant("a-home", "sp-home"), assistant("a-far", "sp-far"), { address: "w1", state: "live", labels: { "herdr.role": "worker" } }]);
  await step(v, () => v.approve(cx));
  const sent = sendsTo();
  assert.equal(sent.length, 1, "exactly one message");
  assert.equal(sent[0].to, "a-home");
  assert.match(sent[0].text, /specd-plan/);
  assert.ok(sent[0].text.includes(SPEC_FILE));
  assert.deepEqual([runs("tab.new").length, journal.filter((e) => e.type === "hc" && e.args[0] === "run").length], [0, 0], "no agent started");
  const s = onDisk(dir);
  assert.deepEqual([s.phase, s.status, s.owners.plan.terminal, s.owners.plan.assistant], ["plan", "drafting", "a-home", "home"]);
  assert.equal(v.noteError, null);
});

test("waiting for the plan: who has it, gone when closed, Send again and Open the Assistant; the spec stays readable", async (t) => {
  t.after(cleanup);
  const { dir, v } = await handoffSpec("handoff-wait", [assistant("a-home", "sp-home")]);
  await step(v, () => v.approve(cx));
  await v.reload();
  let w = v.waiting();
  assert.equal(w.title, "Handed to home Assistant to run specd-plan");
  assert.equal(w.status, "Still there");
  assert.ok(v.spec.specDoc?.includes("Export the monthly report"), "the approved spec is shown");
  assert.ok(v.pieces.length > 0);
  for (const width of [280, 510, 900]) { v.viewW = width; assert.doesNotThrow(() => v.render(cx), `waiting at ${width}`); }

  journal.length = 0;
  await step(v, () => v.sendAgain(cx));
  assert.deepEqual(sendsTo().map((s) => s.to), ["a-home"], "Send again: one more, to the same Assistant");
  v.openAssistant(cx);
  assert.deepEqual(runs("pane.focus"), [{ terminal: "a-home" }]);
  assert.deepEqual(runs("space.select"), [{ id: "sp-home" }]);

  H.setTerminals([assistant("a-home", "sp-home", { state: "exited" })]);
  w = v.waiting();
  assert.equal(w.gone, true);
  assert.match(w.status, /^Gone/);
  assert.match(w.manual, /specd-plan/);
  assert.doesNotThrow(() => v.render(cx));

  // A new Assistant in the space: Send again hands it over and records it.
  H.setTerminals([assistant("a-new", "sp-home")]);
  journal.length = 0;
  await step(v, () => v.sendAgain(cx));
  assert.deepEqual(sendsTo().map((s) => s.to), ["a-new"]);
  assert.equal(onDisk(dir).owners.plan.terminal, "a-new");

  // The plan appears: the pane is the plan review on the next reload (the poll).
  fs.mkdirSync(`${dir}/plans`, { recursive: true });
  fs.writeFileSync(`${dir}/${PLAN_FILE}`, "# Plan\n\n## Task 1: CSV\n");
  assert.equal(await v.reload(), true);
  assert.deepEqual([v.spec.state.phase, v.spec.state.status], ["plan", "review"]);
  assert.ok(v.spec.doc.startsWith("# Plan"));
  assert.equal(v.waiting(), null);
  assert.doesNotThrow(() => v.render(cx));
});

test("no Assistant in the space: the picker offers the others, and nothing is sent until one is picked and confirmed", async (t) => {
  t.after(cleanup);
  const { dir, v } = await handoffSpec("handoff-none-here", [assistant("a-far", "sp-far")]);
  await step(v, () => v.approve(cx));
  assert.equal(sendsTo().length, 0);
  assert.deepEqual(v.ownerPick.choices.map((c) => [c.terminal, c.other]), [["a-far", true]]);
  assert.equal(fs.existsSync(`${dir}/.specd/specs/${TICKET_ID}/state.json`) && onDisk(dir).phase === "plan", false, "not approved yet");
  v.ownerPick = { ...v.ownerPick, selected: "a-far" };
  await step(v, () => v.sendOwner(cx));
  assert.equal(sendsTo().length, 0, "another space asks first");
  assert.equal(v.ownerPick.confirm, true);
  await step(v, () => v.pickOwner(v.ownerPick.choices[0], cx));
  assert.deepEqual(sendsTo().map((s) => s.to), ["a-far"]);
  assert.deepEqual([onDisk(dir).phase, onDisk(dir).owners.plan.assistant], ["plan", "far"]);
  assert.equal(runs("tab.new").length, 0);
});

test("several Assistants in the space: the picker, none preselected; picking one sends to it alone", async (t) => {
  t.after(cleanup);
  const { v } = await handoffSpec("handoff-several", [assistant("a1", "sp-home"), assistant("a2", "sp-home")]);
  await step(v, () => v.approve(cx));
  assert.equal(sendsTo().length, 0);
  assert.equal(v.ownerPick.selected, null);
  assert.deepEqual(v.ownerPick.choices.map((c) => c.terminal), ["a1", "a2"]);
  await step(v, () => v.pickOwner(v.ownerPick.choices[1], cx));
  assert.deepEqual(sendsTo().map((s) => s.to), ["a2"]);
});

test("no Assistant anywhere (no Shepherdr): Approve spec starts a plan agent itself and records it as the plan owner", async (t) => {
  t.after(cleanup);
  const { dir, v } = await handoffSpec("handoff-none", []);
  await step(v, () => v.approve(cx));
  assert.equal(sendsTo().length, 0, "nothing sent to an Assistant");
  const started = runs("tab.new");
  assert.equal(started.length, 1, "one plan agent");
  assert.equal(started[0].name, `${TICKET_ID} plan`);
  assert.match(started[0].task, /specd-plan/);
  assert.ok(started[0].task.includes(SPEC_FILE));
  const s = onDisk(dir);
  assert.deepEqual([s.phase, s.status], ["plan", "drafting"]);
  assert.ok(s.owners.plan.terminal, "the new agent owns the plan");
  assert.equal(v.noteError, null);
  await v.reload();
  assert.doesNotThrow(() => v.render(cx));
  // "Start a new agent" in a handoff picker starts one too.
  const { dir: dir2, v: v2 } = await handoffSpec("handoff-new-row", [assistant("a-far", "sp-far")]);
  await step(v2, () => v2.approve(cx));
  assert.equal(runs("tab.new").length, 0, "the picker is open first");
  await step(v2, () => v2.startNewOwner(cx));
  assert.deepEqual([sendsTo().length, runs("tab.new").length], [0, 1]);
  assert.equal(v2.spec.state.phase, "plan");
  assert.ok(onDisk(dir2).owners.plan.terminal);
});
