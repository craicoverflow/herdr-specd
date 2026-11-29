// main.js's handlers driven the way a person would, headless: a fake model, the fake herdr-task,
// and render() after every step (its builders are inert, so this catches errors in the views' data).
import "./support/register.mjs";
import { test, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { setup, folder, fakeLlm, item, tasks, clearTasks, NATIVE, TICKET, TICKET_ID } from "./support/folder.mjs";

const home = setup();
after(() => fs.rmSync(home, { recursive: true, force: true }));
beforeEach(clearTasks);
const { default: Specd } = await import("../mods/specd/main.js");
const F = await import("../mods/specd/io/files.js");
const { journal, run: herdrRun, panes } = await import("./support/herdr.mjs");

let pending = [];
const cx = { notify() {}, spawn(fn) { if (!/nextCommand/.test(fn)) pending.push(fn(cx)); } /* the dev command loop parks for good */, timer: { every() {}, after() {} }, sleep: () => Promise.resolve(), write_to_clipboard() {} };
const settle = async () => { while (pending.length) { const p = pending; pending = []; await Promise.all(p); } };

async function open(dir, id, llm) {
  const v = new Specd();
  v.init({}, cx);
  v.folder = dir;
  v.llm = llm;
  await v.open(id);
  v.render(cx);
  return v;
}
async function step(v, fn) { fn(); v.render(cx); await settle(); v.render(cx); }
const noModel = fakeLlm(() => assert.fail("no model call expected"));

test("a ticket dispatched as one task: no model, nothing changes until Confirm, then build", async () => {
  const dir = folder("one", { files: TICKET });
  const v = await open(dir, TICKET_ID, noModel);
  await step(v, () => v.skip("single", cx));
  assert.deepEqual([v.dispatching.mode, v.dispatching.rows.length, v.spec.state.phase], ["single", 1, "spec"]);
  await step(v, () => v.confirmDispatch(cx));
  assert.ok(v.dispatching.finished, v.dispatching.error);
  assert.deepEqual([v.spec.state.phase, v.spec.state.paths], ["build", { spec: `specs/${TICKET_ID}-spec.md` }]);
  assert.deepEqual(tasks().map((t) => t.title), [`${TICKET_ID} · Export the monthly report as CSV`]);
  v.dispatching = null;
  // The build view reads the tasks file, not the dispatch record.
  fs.mkdirSync(`${dir}/plans`, { recursive: true });
  fs.writeFileSync(`${dir}/plans/${TICKET_ID}-tasks.md`, `- [ ] [[${TICKET_ID}-plan#Task 1]] · repo .\n`);
  await v.pollBuild();
  v.render(cx);
  assert.deepEqual([v.build.done, v.build.total], [0, 1]);
  assert.equal(v.build.groups[0].items[0].state, "not created");
});

// Approve plan no longer opens Dispatch (the plan agent creates the tasks); Dispatch itself stays
// until it is removed, so it is opened directly here.
test("a native plan: preview, ask again, an edit makes Confirm refuse once, then dispatch", async () => {
  const dir = folder("plan", { files: NATIVE });
  let answer = [item("t1", "Streak list"), item("t2", "Done stamps the date"), item("t3", "Warn on a second done", ["t2"])];
  const llm = fakeLlm(() => ({ ok: true, json: { items: answer } }));
  const v = await open(dir, "streaks", llm);
  assert.equal(v.spec.state.phase, "plan");

  await step(v, () => v.openDispatch(cx, { mode: "plan" }));
  assert.deepEqual(v.dispatching.rows.map((r) => [r.item.id, r.deps]), [["t1", []], ["t2", []], ["t3", ["t2"]]]);

  answer = [item("t1", "Streak list and warnings")];
  v.noteInput.set_value("one task for the CLI");
  await step(v, () => v.noteInput.fire("submit", cx));
  assert.match(llm.last(), /one task for the CLI/);
  assert.equal(v.noteInput.value(), "");
  assert.match(v.dispatching.changed, /^Asked again: 3 → 1 tasks/);

  fs.appendFileSync(`${dir}/plans/streaks-tasks.md`, "- [ ] Task 4: README section\n");
  answer = [item("t1", "Streak list and warnings"), item("t4", "README section", ["t1"])];
  await step(v, () => v.confirmDispatch(cx));
  assert.equal(tasks().length, 0, "nothing created while the list on screen is out of date");
  assert.equal(v.dispatching.changed, "plans/streaks-tasks.md changed since this list was made: 1 → 2 tasks · new: README section. Check it, then confirm again.");
  assert.match(llm.last(), /one task for the CLI/, "the note is kept on a re-derive");

  const calls = llm.calls;
  await step(v, () => v.confirmDispatch(cx));
  assert.equal(llm.calls, calls, "the second Confirm reads the manifest");
  assert.ok(v.dispatching.finished, v.dispatching.error);
  assert.equal(v.spec.state.phase, "build");
  const made = tasks();
  assert.deepEqual(made.map((t) => [t.title, t.after]), [["streaks · Streak list and warnings", []], ["streaks · README section", [made[0].ref]]]);
  assert.match(fs.readFileSync(made[0].promptFile, "utf8"), /Build only this task: "Streak list and warnings" \(plans\/streaks-plan.md, lines 1-3/);
});

// ---- Approve plan: the spec moves to build and the plan agent is told to create the tasks -------

const PLAN_APPROVED = "The plan is approved. Create and start the Herdr tasks now, following the specd-plan skill's step for creating Herdr tasks. Re-read model, effort and repo for every task from the tasks file.";
const savedState = (dir, id) => JSON.parse(fs.readFileSync(`${dir}/.specd/specs/${id}/state.json`, "utf8"));
const sends = () => journal.filter((e) => e.type === "hc" && e.args[0] === "send").map((e) => e.args.slice(1));
const newTabs = () => journal.filter((e) => e.type === "run" && e.command === "tab.new").map((e) => e.args);

test("Approve plan with a live plan agent: build, and that agent is told to create the tasks", async () => {
  const dir = folder("approve-live", { files: NATIVE });
  const v = await open(dir, "streaks", noModel);
  assert.deepEqual([v.spec.state.phase, v.spec.state.status], ["plan", "review"]);
  herdrRun("tab.new", { name: "streaks plan" });
  const terminal = panes().at(-1).terminal;
  v.spec.state = { ...v.spec.state, owners: { ...v.spec.state.owners, plan: { terminal } } };
  journal.length = 0;

  await step(v, () => v.approve(cx));
  assert.equal(v.noteError, null);
  assert.equal(v.dispatching, null, "Approve plan doesn't open Dispatch");
  assert.deepEqual([v.spec.state.phase, v.spec.state.status], ["build", "approved"]);
  assert.equal(savedState(dir, "streaks").phase, "build");
  assert.deepEqual(sends(), [[terminal, PLAN_APPROVED]]);
  assert.deepEqual(newTabs(), [], "no new agent while the owner is alive");
  assert.equal(tasks().length, 0, "the mod creates no tasks");
});

test("Approve plan with the plan agent gone: build, and a new plan agent starts with the same message", async () => {
  const dir = folder("approve-gone", { files: NATIVE });
  const v = await open(dir, "streaks", noModel);
  v.spec.state = { ...v.spec.state, owners: { ...v.spec.state.owners, plan: { terminal: "term-gone" } } };
  journal.length = 0;

  await step(v, () => v.approve(cx));
  if (v.ownerPick) await step(v, () => v.startNewOwner(cx)); // other live tabs: the person picks "Start a new agent"
  assert.equal(v.noteError, null);
  assert.equal(v.dispatching, null, "Approve plan doesn't open Dispatch");
  assert.deepEqual([v.spec.state.phase, v.spec.state.status], ["build", "approved"]);
  assert.deepEqual(sends(), [], "nothing is sent to the dead terminal");
  const started = newTabs();
  assert.equal(started.length, 1);
  assert.deepEqual([started[0].name, started[0].task], ["streaks plan", PLAN_APPROVED]);
  const saved = savedState(dir, "streaks");
  assert.equal(saved.phase, "build");
  assert.equal(saved.owners.plan.terminal, panes().at(-1).terminal, "the new agent is the plan's owner");
  assert.equal(tasks().length, 0, "the mod creates no tasks");
});

test("the spec as its own plan: a model failure shows, Try again works, Confirm moves it to build", async () => {
  const dir = folder("asplan", { files: { "specs/sso-spec.md": "# SSO with Okta\n\n## Steps\n\n1. Add the OIDC client\n2. Map groups to roles\n" } });
  let fail = true;
  const llm = fakeLlm((prompt) => (fail
    ? { ok: false, error: "You've hit your limit" }
    : (assert.match(prompt, /=== specs\/sso-spec.md \(spec\+plan\) ===/),
      { ok: true, json: { items: [item("s1", "Add the OIDC client", [], { source: { file: "specs/sso-spec.md", startLine: 5, endLine: 5 } })] } })));
  const v = await open(dir, "sso", llm);
  await step(v, () => v.skip("spec", cx));
  assert.deepEqual(v.dispatching.errors, ["Couldn't work out the tasks: You've hit your limit"]);
  fail = false;
  await step(v, () => v.openDispatch(cx, { force: true }));
  assert.deepEqual([v.dispatching.mode, v.dispatching.rows.length], ["spec", 1]);
  await step(v, () => v.confirmDispatch(cx));
  assert.deepEqual([v.spec.state.phase, v.spec.state.paths.plan], ["build", "specs/sso-spec.md"]);
});

test("pending comments block skipping planning, with Approve's reason", async () => {
  const dir = folder("pending", { files: TICKET });
  const v = await open(dir, TICKET_ID, noModel);
  v.spec.state = { ...v.spec.state, pending: [{ lines: [1, 1], quote: "# PROJ-123", body: "Which date format?", start: 0, end: 10 }] };
  await step(v, () => v.skip("single", cx));
  assert.equal(v.dispatching, null);
  assert.match(v.noteError, /pending comment/);
});

test("only the fake herdr-task ever ran", () => {
  const ran = journal.filter((e) => e.type === "exec").map((e) => e.argv[0]);
  assert.ok(ran.length > 0);
  for (const cmd of ran) assert.ok(cmd === "/bin/sh" || cmd.endsWith("test/support/herdr-task"), cmd);
});

// ---- palette commands: panel in the `specd` layout, tab elsewhere (core/place.js) -----------------

const H = await import("./support/herdr.mjs");
const PALETTE = JSON.parse(fs.readFileSync(new URL("../mods/specd/mod.json", import.meta.url), "utf8")).palette;
const runs = (command) => journal.filter((e) => e.type === "run" && e.command === command).map((e) => e.args);
const sharedWrites = () => journal.filter((e) => e.type === "setShared" && e.key === "specd.request").map((e) => e.value);

// What the palette does: tab.new with the entry's args, which starts a copy of the mod in that tab.
async function paletteTab(title) {
  const entry = PALETTE.find((p) => p.title === title);
  H.run(entry.command, entry.args);
  const tabId = H.focused()?.tab;
  H.setProps(entry.args.props ?? {});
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

for (const [title, cmd] of [["specd: Open", "open"], ["specd: New spec", "new"]]) {
  test(`${title} in the specd layout: hands the request to the panel, selects it, closes its own tab`, async () => {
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
  const panel = await open(dir, TICKET_ID, noModel);
  assert.equal(panel.selected, TICKET_ID);
  await paletteTab("specd: Open");
  await panel.pollRequest(cx);
  assert.equal(panel.selected, null);
});

test("a palette request closes the settings page instead of hiding behind it", async () => {
  reset("specd");
  const dir = folder("place-settings", { files: TICKET });
  const panel = await open(dir, TICKET_ID, noModel);
  panel.openSettings(cx);
  await paletteTab("specd: New spec");
  await panel.pollRequest(cx);
  assert.equal(panel.settingsPage, false);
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
  const v = await open(dir, TICKET_ID, noModel);
  for (const w of [280, 510, 639, 640, 900]) {
    v.viewW = w;
    assert.doesNotThrow(() => v.render(cx), String(w));
  }
});

test("every view renders at 280, 510 and 900px without throwing", async () => {
  const dir = folder("all-widths", { files: TICKET });
  const v = await open(dir, TICKET_ID, noModel);
  await settle(); // init's own reload may still hold the lock when open() ran
  if (!v.spec) await v.open(TICKET_ID);
  assert.ok(v.spec, String(v.error));
  const widths = [280, 510, 900];
  const at = (name, w) => assert.doesNotThrow(() => v.render(cx), `${name} at ${w}`);

  // The dispatch preview (after Skip planning), then the build view once it is dispatched.
  await step(v, () => v.skip("single", cx));
  for (const w of widths) { v.viewW = w; at("dispatch preview", w); }
  await step(v, () => v.confirmDispatch(cx));
  for (const w of widths) { v.viewW = w; at("dispatch finished", w); }
  v.dispatching = null;
  await v.pollBuild();
  for (const w of widths) { v.viewW = w; at("build", w); }

  // The list, then the new spec form.
  await v.back();
  for (const w of widths) { v.viewW = w; at("list", w); }
  await step(v, () => v.startNewForm(cx));
  for (const w of widths) { v.viewW = w; at("new spec form", w); }
  v.newError = { message: `${TICKET_ID} is already used`, usedId: TICKET_ID };
  for (const w of widths) { v.viewW = w; at("new spec form with error", w); }
  v.creating = null;
  await step(v, () => v.openSettings(cx));
  for (const w of widths) { v.viewW = w; at("settings page", w); }
});

test("worker instructions: the folder's override leads each prompt file; changing them before Confirm refuses once", async () => {
  const dir = folder("instr", { files: TICKET });
  const v = await open(dir, TICKET_ID, noModel);
  await settle(); await v.reload();
  await step(v, () => v.skip("single", cx));
  assert.deepEqual([v.dispatching.instructions.from, v.dispatching.rows[0].promptText.startsWith("Be brief")], ["none", false]);
  fs.mkdirSync(`${dir}/.specd`, { recursive: true });
  fs.writeFileSync(`${dir}/.specd/config.json`, JSON.stringify({ instructions: { worker: "Be brief." } }));
  await step(v, () => v.confirmDispatch(cx));
  assert.equal(tasks().length, 0, "refused once");
  assert.equal(v.dispatching.changed, "Instructions changed. Check the list, then confirm again.");
  assert.deepEqual([v.dispatching.instructions.from, v.dispatching.rows[0].promptText.startsWith("Be brief.\n\n---\n\n")], ["folder", true]);
  await step(v, () => v.confirmDispatch(cx));
  assert.ok(v.dispatching.finished, v.dispatching.error);
  assert.ok(fs.readFileSync(tasks()[0].promptFile, "utf8").startsWith("Be brief.\n\n---\n\n"));
});

test("worker instructions: the user default applies, a folder \"\" turns it off", async () => {
  globalThis.localStorage = { getItem: () => JSON.stringify({ worker: "My default." }), setItem() {} };
  try {
    const dir = folder("instr2", { files: TICKET });
    const v = await open(dir, TICKET_ID, noModel);
    await settle(); await v.reload();
    await step(v, () => v.skip("single", cx));
    assert.deepEqual([v.dispatching.instructions.from, v.dispatching.rows[0].promptText.startsWith("My default.")], ["user", true]);
    v.render(cx);
    fs.mkdirSync(`${dir}/.specd`, { recursive: true });
    fs.writeFileSync(`${dir}/.specd/config.json`, JSON.stringify({ instructions: { worker: "" } }));
    await step(v, () => v.confirmDispatch(cx));
    assert.equal(v.dispatching.instructions.from, "none");
    assert.ok(!v.dispatching.rows[0].promptText.startsWith("My default."));
  } finally {
    delete globalThis.localStorage;
  }
});

test("settings page: opens from the list and from a review, Save keeps the diagram settings, Back returns to where it came from", async () => {
  const dir = folder("settings", { files: NATIVE });
  const v = await open(dir, "streaks", noModel);
  await settle();
  await v.reload();
  // from the review
  assert.equal(v.selected, "streaks");
  await step(v, () => v.openSettings(cx));
  assert.equal(v.settingsPage, true);
  v.mmdcInput.set_value("/opt/mmdc");
  v.puppeteerInput.set_value("/opt/pp.json");
  await step(v, () => v.saveDiagramSettings(cx));
  assert.deepEqual([v.diagrams.settings.mmdc, v.diagrams.settings.puppeteer], ["/opt/mmdc", "/opt/pp.json"]);
  await step(v, () => v.closeSettings(cx));
  assert.equal(v.settingsPage, false);
  assert.equal(v.selected, "streaks", "Back returns to the spec, not the list");
  assert.ok(v.spec);
  // from the list, via the dev command
  await step(v, () => v.back());
  assert.equal(v.selected, null);
  await step(v, () => v.command("settings", cx));
  assert.equal(v.settingsPage, true);
  await step(v, () => v.closeSettings(cx));
  assert.equal(v.selected, null);
  assert.equal(v.settingsPage, false);
});

test("agents settings: user default and folder override save, merge, reset and reach the dispatch preview", async () => {
  const store = {};
  globalThis.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, x) => { store[k] = x; } };
  try {
    const dir = folder("agents-set", { files: TICKET });
    fs.mkdirSync(`${dir}/.specd`, { recursive: true });
    const cfgPath = `${dir}/.specd/config.json`;
    fs.writeFileSync(cfgPath, JSON.stringify({ models: { worker: "opus" } }));
    const v = await open(dir, TICKET_ID, noModel);
    await settle(); await v.reload();
    await step(v, () => v.openSettings(cx));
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
    await step(v, () => v.skip("single", cx));
    assert.deepEqual([v.dispatching.instructions.from, v.dispatching.rows[0].promptText.startsWith("Folder rules.")], ["folder", true]);
    // "none for this folder" writes "", which beats the default
    await step(v, () => { pending.push(v.noneForFolder("worker", cx)); });
    assert.equal(JSON.parse(fs.readFileSync(cfgPath, "utf8")).instructions.worker, "");
    assert.equal(v.agentApplies("worker"), "Worker instructions: none");
    // Reset removes only the key; the default applies again
    await step(v, () => { pending.push(v.resetFolder("worker", cx)); });
    assert.deepEqual(JSON.parse(fs.readFileSync(cfgPath, "utf8")), { models: { worker: "opus" } });
    assert.equal(fol.value(), "");
    assert.equal(v.agentApplies("worker"), "Worker instructions: your default (8 chars)");
    // a file changed on disk since the page read it is refused, and the typed text stays
    fs.writeFileSync(cfgPath, JSON.stringify({ models: { worker: "sonnet" } }));
    fol.set_value("Mine.");
    await step(v, () => { pending.push(v.saveAgent("worker", "folder", cx)); });
    assert.match(v.agentStatus.worker.error, /changed on disk/);
    assert.equal(fol.value(), "Mine.");
    assert.deepEqual(JSON.parse(fs.readFileSync(cfgPath, "utf8")), { models: { worker: "sonnet" } });
    // reopening reads the file again, then saving works
    await step(v, () => v.openSettings(cx));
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
    const v = await open(dir, TICKET_ID, noModel);
    await step(v, () => v.openSettings(cx));
    v.agentInputs.coordinator.user.set_value("keep me");
    await step(v, () => { pending.push(v.saveAgent("coordinator", "user", cx)); });
    assert.match(v.agentStatus.coordinator.error, /storage full/);
    assert.equal(v.agentInputs.coordinator.user.value(), "keep me");
    fs.mkdirSync(`${dir}/.specd`, { recursive: true });
    fs.writeFileSync(`${dir}/.specd/config.json`, "{broken");
    await step(v, () => v.openSettings(cx));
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
  const v = await open(dir, null, noModel);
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
