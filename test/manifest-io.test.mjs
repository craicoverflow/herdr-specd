// io/manifest.js and io/files.js against real files, a fake model and no Herdr.
import "./support/register.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { setup, folder, fakeLlm, item, NATIVE, TICKET, TICKET_ID } from "./support/folder.mjs";

const home = setup();
after(() => fs.rmSync(home, { recursive: true, force: true }));
const M = await import("../mods/specd/io/manifest.js");
const F = await import("../mods/specd/io/files.js");
const { skipPlan } = await import("../mods/specd/core/state.js");
const { planApproval } = await import("../mods/specd/core/newspec.js");
const { dispatchRows } = await import("../mods/specd/core/dispatch.js");

const stateOf = async (dir, id) => (await F.loadSpec(dir, id)).state;
async function native(name) {
  const dir = folder(name, { files: NATIVE });
  return { dir, state: await stateOf(dir, "streaks") };
}
const manifestOf = (dir, id) => JSON.parse(fs.readFileSync(`${dir}/.specd/specs/${id}/manifest.json`, "utf8"));
const planFile = "plans/streaks-plan.md";
const TASKS = "plans/streaks-tasks.md";

test("a spec with a plan is worked out once, then read from manifest.json; an edit is worked out again with the earlier ids", async () => {
  const { dir, state } = await native("cache");
  assert.equal(state.phase, "plan");
  const llm = fakeLlm([item("t1", "Streak list"), item("t3", "Warn on a second done", ["t1"])]);
  let r = await M.loadPlanned(dir, state, { llm });
  assert.deepEqual([r.derived, r.items.length, llm.calls], [true, 2, 1]);
  assert.match(llm.last(), /=== specs\/streaks-spec.md \(spec\) ===/);
  assert.match(llm.last(), /=== plans\/streaks-plan.md \(plan\) ===/);
  assert.match(llm.last(), /=== plans\/streaks-tasks.md \(task list\) ===\n {3}1\| ---/);
  r = await M.loadPlanned(dir, state, { llm });
  assert.deepEqual([r.derived, llm.calls], [false, 1]);

  fs.appendFileSync(`${dir}/${TASKS}`, "- [ ] Task 4: README section\n");
  const again = fakeLlm([item("t1", "Streak list"), item("t3", "Warn on a second done", ["t1"]), item("t4", "README section")]);
  r = await M.loadPlanned(dir, state, { llm: again });
  assert.equal(r.changed, `${TASKS} changed since this list was made: 2 → 3 tasks · new: README section`);
  assert.match(again.last(), /An earlier version of this list exists[^\n]*\n\[\{"id":"t1"/);
  assert.equal((await M.loadBuildItems(dir, state)).length, 3);
});

test("asking again: the note is in the prompt, kept in the manifest and used on the next re-derive", async () => {
  const { dir, state } = await native("note");
  await M.loadPlanned(dir, state, { llm: fakeLlm([item("t1", "A"), item("t2", "B")]) });
  const llm = fakeLlm([item("t1", "A and B")]);
  const r = await M.loadPlanned(dir, state, { llm, note: "one task for the CLI" });
  assert.match(llm.last(), /The person reviewing the list asks[^\n]*\none task for the CLI/);
  assert.match(r.changed, /^Asked again: 2 → 1 tasks/);
  assert.equal(manifestOf(dir, "streaks").note, "one task for the CLI");
  fs.appendFileSync(`${dir}/${planFile}`, "\nMore detail.\n");
  await M.loadPlanned(dir, state, { llm });
  assert.match(llm.last(), /one task for the CLI/);
});

test("every item is dispatched whatever the plan marks; the repos offered are the folder's git repos", async () => {
  const dir = folder("repos", { files: { "specs/search-spec.md": "# Spec: Saved searches\n", "plans/search-plan.md": "# Plan\n- [x] 1\n- [ ] 2\n- [ ] 3\n" }, repos: ["api", "web"] });
  const state = await stateOf(dir, "search");
  const src = { source: { file: "plans/search-plan.md", startLine: 1, endLine: 2 } };
  const llm = fakeLlm([item("t1", "Schema", [], { repo: "api", ...src }), item("t2", "Endpoint", ["t1"], { repo: "api", ...src }), item("t3", "Search bar", ["t2"], { repo: "web", ...src })]);
  const r = await M.loadPlanned(dir, state, { llm });
  assert.match(llm.last(), /Git repositories in the folder: "api", "web"/);
  assert.deepEqual(r.items.map((i) => [i.id, i.deps]), [["t1", []], ["t2", ["t1"]], ["t3", ["t2"]]]);
  const rows = dispatchRows({ tasks: { items: r.items }, state, config: null, folder: dir, docs: r.docs });
  assert.deepEqual(rows.map((x) => x.folder), [`${dir}/api`, `${dir}/api`, `${dir}/web`]);
});

test("an item in a repo that isn't there is sent back once, then shown as an error naming it", async () => {
  const dir = folder("repo", { files: { "specs/x-spec.md": "# Spec\n", "plans/x-plan.md": "# Plan\n\n1. Producer shim\n" }, repos: ["api", "web"] });
  const state = await stateOf(dir, "x");
  const llm = fakeLlm([item("t9", "Producer shim", [], { repo: "producer", source: { file: "plans/x-plan.md", startLine: 1, endLine: 2 } })]);
  const r = await M.loadPlanned(dir, state, { llm });
  assert.equal(llm.calls, 2);
  assert.match(llm.last(), /It has 1 error:\n- "t9" \(Producer shim\): repo "producer" is not one of "api", "web"/);
  assert.match(r.errors.join("\n"), /"t9" \(Producer shim\): repo "producer"/);
  assert.equal(fs.existsSync(`${dir}/.specd/specs/x/manifest.json`), false);
});

test("a model failure is shown and nothing is saved", async () => {
  const { dir, state } = await native("fail");
  const r = await M.loadPlanned(dir, state, { llm: fakeLlm(() => ({ ok: false, error: "You've hit your limit" })) });
  assert.deepEqual(r.errors, ["Couldn't work out the tasks: You've hit your limit"]);
  assert.equal(fs.existsSync(`${dir}/.specd/specs/streaks/manifest.json`), false);
});

test("one task needs no model; a folder of two repos that isn't one itself is an error naming the task", async () => {
  const dir = folder("ticket", { files: TICKET });
  const state = await stateOf(dir, TICKET_ID);
  const none = fakeLlm(() => assert.fail("no model for one task"));
  const r = await M.loadPlanned(dir, skipPlan(state, { asPlan: false }), { llm: none });
  assert.deepEqual(r.items.map((i) => [i.title, i.repo, i.source.endLine]), [["Export the monthly report as CSV", ".", 4]]);

  const two = folder("ticket2", { files: TICKET, repos: ["api", "web"] });
  const s2 = await stateOf(two, TICKET_ID);
  const e = await M.loadPlanned(two, skipPlan(s2, { asPlan: false }), { llm: none });
  assert.match(e.errors[0], /Can't tell which repository "PROJ-123: Export the monthly report as CSV" runs in: .*api, web/);
});

test("a skipped plan phase keeps its paths when the record is read again", async () => {
  const dir = folder("skipped", { files: TICKET });
  const state = await stateOf(dir, TICKET_ID);
  await F.saveState(dir, skipPlan(state, { asPlan: false }));
  assert.deepEqual((await stateOf(dir, TICKET_ID)).paths, { spec: `specs/${TICKET_ID}-spec.md` });
  await F.saveState(dir, skipPlan(state, { asPlan: true }));
  assert.equal((await stateOf(dir, TICKET_ID)).paths.plan, `specs/${TICKET_ID}-spec.md`);
});

test("switching from one task to the spec as its own plan works the list out fresh", async () => {
  const dir = folder("switch", { files: TICKET });
  const state = await stateOf(dir, TICKET_ID);
  const specFile = `specs/${TICKET_ID}-spec.md`;
  await M.loadPlanned(dir, skipPlan(state, { asPlan: false }), {});
  const llm = fakeLlm([item("a", "CSV writer", [], { source: { file: specFile, startLine: 1, endLine: 3 } })]);
  const r = await M.loadPlanned(dir, skipPlan(state, { asPlan: true }), { llm });
  assert.deepEqual([r.derived, r.changed, llm.calls], [true, undefined, 1]);
  assert.match(llm.last(), new RegExp(`=== ${specFile} \\(spec\\+plan\\) ===`));
  assert.equal(manifestOf(dir, TICKET_ID).via, "spec");
});

test("the build view lists the manifest's items, and none when there is no manifest", async () => {
  const { dir, state } = await native("build");
  assert.deepEqual(await M.loadBuildItems(dir, state), []);
  await M.loadPlanned(dir, state, { llm: fakeLlm([item("t1", "A")]) });
  assert.equal((await M.loadBuildItems(dir, state)).length, 1);
});

test("a spec's plan prompt names the layout's paths; names may start with a digit", async () => {
  const dir = folder("digits", { files: { "specs/003-photo-albums-spec.md": "# Photo albums\n" } });
  const state = await stateOf(dir, "003-photo-albums");
  const { message } = planApproval({ state, config: null });
  assert.doesNotMatch(message, /undefined/);
  assert.match(message, /Save the plan to plans\/003-photo-albums-plan\.md and the task list to plans\/003-photo-albums-tasks\.md\.$/);
});
