import test from "node:test";
import assert from "node:assert/strict";
import { agentChoices, claimOwner, needsOwnerPick, preselected } from "../mods/specd/core/owner.js";
import { createSpec } from "../mods/specd/core/state.js";
import { FLOW, resolveModels } from "../mods/specd/core/flow.js";

const mkSpec = (o = {}) => createSpec({ id: "A-1", brief: "b", paths: { spec: "a.md" }, ...o });
const spaces = [
  { id: "s1", name: "herdr", folder: "/code/herdr", tabs: [{ id: "tb1", name: "plan" }, { id: "tb2", name: "shell" }, { id: "tb3", name: "build" }] },
  { id: "s2", name: "docs", folder: "/code/docs", tabs: [{ id: "tb4", name: "write" }] },
];
const panes = [
  { terminal: "t4", tab: "tb4", agent: "codex" },
  { terminal: "t1", tab: "tb1", agent: "claude" },
  { terminal: "t2", tab: "tb2" },
  { terminal: "t3", tab: "tb3", agent: "claude" },
  { tab: "tb3" },
];
const at = (o = {}) => agentChoices({ panes, spaces, folder: "/code/herdr", ...o });

test("agentChoices: only panes that name an agent, when Herdr says so", () => {
  assert.deepEqual(at().map((c) => c.terminal), ["t1", "t3", "t4"]);
});

test("agentChoices: with no agent hints every terminal is offered; skip leaves one out", () => {
  const bare = [{ terminal: "t1", tab: "tb1" }, { terminal: "t4", tab: "tb4" }];
  assert.deepEqual(at({ panes: bare }).map((c) => c.terminal), ["t1", "t4"]);
  assert.deepEqual(at({ panes: bare, skip: "t1" }).map((c) => c.terminal), ["t4"]);
  assert.deepEqual(at({ panes: [] }), []);
});

test("agentChoices: the spec's space comes first, then other spaces, each row <space> · <tab> · <agent>", () => {
  const rows = at();
  assert.deepEqual(rows.map((c) => c.label), ["herdr · plan · claude", "herdr · build · claude", "docs · write · codex"]);
  assert.deepEqual(rows.map((c) => c.group), ["herdr", "herdr", "Other spaces"]);
  assert.deepEqual(rows.map((c) => c.other), [false, false, true]);
  assert.deepEqual(at({ folder: "/code/docs/" }).map((c) => c.terminal), ["t4", "t1", "t3"]);
  assert.equal(rows[0].tab, "tb1");
  assert.deepEqual(rows.map((c) => c.where), ["herdr · plan", "herdr · build", "docs · write"]);
});

test("agentChoices: a row with no agent kind reads <space> · <tab>", () => {
  const bare = [{ terminal: "t2", tab: "tb2" }];
  assert.equal(at({ panes: bare })[0].label, "herdr · shell");
});

test("agentChoices: no row from another space is first or preselected", () => {
  const rows = at();
  assert.equal(rows[0].other, false);
  const lone = at({ panes: [panes[0]] }); // only another space's agent: listed, never preselected
  assert.deepEqual(lone.map((c) => [c.other, c.selected]), [[true, false]]);
});

test("agentChoices: a live recorded owner is preselected and first in its group", () => {
  const rows = at({ owner: "t3" });
  assert.deepEqual(rows.map((c) => c.terminal), ["t3", "t1", "t4"]);
  assert.deepEqual(rows.map((c) => c.selected), [true, false, false]);
});

test("agentChoices: a recorded owner that is not listed preselects nothing", () => {
  assert.equal(at({ owner: "gone" }).some((c) => c.selected), false);
});

test("agentChoices: with no owner, a lone agent in the spec's space is preselected", () => {
  const rows = at({ panes: [panes[0], panes[1]] });
  assert.deepEqual(rows.map((c) => [c.terminal, c.selected]), [["t1", true], ["t4", false]]);
  assert.equal(at().some((c) => c.selected), false);
});

test("agentChoices: with no space holding the folder, the focused pane's space is the spec's space", () => {
  const rows = at({ folder: "/nowhere", focused: { space: "s2" } });
  assert.deepEqual(rows.map((c) => c.terminal), ["t4", "t1", "t3"]);
  assert.deepEqual(rows.map((c) => c.other), [false, true, true]);
  assert.equal(rows[0].selected, true);
});

test("agentChoices: a space with no folder is not matched by an empty folder", () => {
  const noFolder = [{ ...spaces[0], folder: "" }, spaces[1]];
  const rows = agentChoices({ panes, spaces: noFolder, folder: "", focused: { space: "s1" } });
  assert.deepEqual(rows.map((c) => c.other), [false, false, true]);
});

test("agentChoices: with no space known at all nothing is marked other", () => {
  const rows = agentChoices({ panes, spaces, folder: "/nowhere" });
  assert.deepEqual(rows.map((c) => c.other), [false, false, false]);
  assert.equal(rows[0].group, "");
});

test("preselected picks the preselected row, else null", () => {
  assert.equal(preselected(at({ owner: "t3" }))?.terminal, "t3");
  assert.equal(preselected(at()), null);
});

test("claimOwner records the terminal for the phase and leaves the input alone", () => {
  const s = mkSpec();
  const n = claimOwner(s, "spec", { terminal: "t1", tab: "tb1" }, 5);
  assert.deepEqual(n.owners.spec, { terminal: "t1", tab: "tb1", at: 5 });
  assert.deepEqual(s.owners, {});
  assert.throws(() => claimOwner(s, "spec", {}), /terminal/);
  assert.throws(() => claimOwner(s, "build", { terminal: "t1" }), /owner/);
});

test("needsOwnerPick: only with no live owner and someone to pick", () => {
  assert.equal(needsOwnerPick({ alive: false, choices: [{}] }), true);
  assert.equal(needsOwnerPick({ alive: true, choices: [{}] }), false);
  assert.equal(needsOwnerPick({ alive: false, choices: [] }), false);
});

test("a new spec writes no models, so folder config and the defaults take effect", () => {
  const s = mkSpec();
  assert.deepEqual(s.models, {});
  assert.equal(resolveModels({ models: { plan: "haiku" } }, s).plan.model, "haiku");
  assert.equal(resolveModels(undefined, s).spec.model, FLOW.phases.spec.model);
  const chosen = mkSpec({ id: "A-2", models: { spec: "sonnet" } });
  assert.deepEqual(chosen.models, { spec: "sonnet" });
});

test("an existing state.json with models still outranks folder config", () => {
  const old = { models: { spec: "opus", plan: "opus", build: "sonnet" } };
  assert.equal(resolveModels({ models: { plan: "haiku" } }, old).plan.model, "opus");
});
