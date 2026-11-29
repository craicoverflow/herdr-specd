import test from "node:test";
import assert from "node:assert/strict";
import { planNewSpec, autoReview } from "../mods/specd/core/newspec.js";

test("a new spec records the layout's paths, drafting, and the models chosen", () => {
  const { state } = planNewSpec({ id: "DEMO-1", brief: "Add login", existingIds: [] });
  assert.deepEqual(state.paths, { spec: "specs/DEMO-1-spec.md", plan: "plans/DEMO-1-plan.md", tasks: "plans/DEMO-1-tasks.md" });
  assert.equal(state.phase, "spec");
  assert.equal(state.status, "drafting");
  assert.deepEqual(state.models, {}); // nothing chosen: the defaults and .specd/config.json apply
});

test("the first message names the exact path and not SPEC.md as the target", () => {
  const { message } = planNewSpec({ id: "DEMO-1", brief: "Add login", existingIds: [] });
  assert.match(message, /^\/specd-spec Add login/);
  assert.match(message, /exactly this path: specs\/DEMO-1-spec\.md/);
});

test("the agent runs the default model and effort, with a changed model applied", () => {
  const a = planNewSpec({ id: "D-1", brief: "x", existingIds: [] });
  assert.deepEqual(a.model, { model: "opus", effort: "high" });
  const b = planNewSpec({ id: "D-1", brief: "x", existingIds: [], models: { spec: { model: "sonnet", effort: "low" } } });
  assert.deepEqual(b.model, { model: "sonnet", effort: "low" });
  assert.equal(b.state.models.spec.model, "sonnet");
});

test("a used ID is refused and says which one", () => {
  assert.throws(() => planNewSpec({ id: "DEMO-1", brief: "x", existingIds: ["DEMO-1"] }), (e) => e.code === "used" && /DEMO-1 already exists/.test(e.message));
});

test("a bad ID or empty brief is refused", () => {
  assert.throws(() => planNewSpec({ id: "-x", brief: "x", existingIds: [] }), /Invalid ID/);
  assert.throws(() => planNewSpec({ id: "A-1", brief: " ", existingIds: [] }), /brief/);
});

test("autoReview: drafting with the document present moves to review, once", () => {
  const { state } = planNewSpec({ id: "A-1", brief: "x", existingIds: [] });
  assert.equal(autoReview(state, null), null);
  assert.equal(autoReview(state, "   "), null);
  assert.equal(autoReview(state, "# Spec").status, "review");
  assert.equal(autoReview({ ...state, status: "review" }, "# Spec"), null);
});

test("autoReview: after a submitted round, waits until the document differs from what was submitted", () => {
  const { state } = planNewSpec({ id: "A-1", brief: "x", existingIds: [] });
  assert.equal(autoReview(state, "# Spec", "# Spec"), null);
  assert.equal(autoReview(state, "# Spec v2", "# Spec").status, "review");
});

import { planApproval, approveBlock, handoffMessage, assistantFor, waitingFor } from "../mods/specd/core/newspec.js";
import { documentReady } from "../mods/specd/core/state.js";

const inReview = () => documentReady(planNewSpec({ id: "DEMO-1", brief: "Add login", existingIds: [] }).state);

test("approve: disabled with one pending comment, enabled with none", () => {
  const s = inReview();
  assert.equal(approveBlock(s), null);
  const withOne = { ...s, pending: [{ lines: [1, 1], quote: "q", body: "b", start: 0, end: 1 }] };
  assert.match(approveBlock(withOne), /1 pending comment first/);
  assert.throws(() => planApproval({ state: withOne }), /pending comment/);
});

test("approve: not in review gives a reason; a plan in review can be approved (the plan agent creates its tasks)", () => {
  const drafting = planNewSpec({ id: "D-1", brief: "x", existingIds: [] }).state;
  assert.match(approveBlock(drafting), /drafting/);
  assert.equal(approveBlock({ ...inReview(), phase: "plan" }), null);
  assert.match(approveBlock({ ...inReview(), phase: "build" }), /already approved/);
});

test("approve spec: Plan drafting, and the handoff asking the Assistant to run specd-plan for the spec; no agent model", () => {
  const out = planApproval({ state: inReview() });
  assert.equal(out.state.phase, "plan");
  assert.equal(out.state.status, "drafting");
  assert.equal(out.model, undefined, "specd starts no plan agent");
  assert.equal(out.message, handoffMessage(out.state.paths));
  assert.match(out.message, /^The spec specs\/DEMO-1-spec\.md is approved\. Run the specd-plan skill for it/);
  assert.match(out.message, /coordinate the rest/);
  assert.match(out.message, /Save the plan to plans\/DEMO-1-plan\.md and the task list to plans\/DEMO-1-tasks\.md/);
});

// ---- Approve plan: the plan agent creates the tasks, not the mod --------------------------------

import { planDispatchApproval, PLAN_APPROVED_MESSAGE } from "../mods/specd/core/newspec.js";
import { planInstructions } from "../mods/specd/core/instructions.js";

const planInReview = () => documentReady(planApproval({ state: inReview() }).state);

test("approve plan: build, the plan model, and the message telling the plan agent to create the tasks", () => {
  const { state, model, message } = planDispatchApproval({ state: planInReview() });
  assert.deepEqual([state.phase, state.status], ["build", "approved"]);
  assert.deepEqual(model, { model: "opus", effort: "high" });
  assert.equal(message, "The plan is approved. Create and start the Herdr tasks now, following the specd-plan skill's step for creating Herdr tasks. Re-read model, effort and repo for every task from the tasks file.");
  assert.equal(message, PLAN_APPROVED_MESSAGE);
});

test("approve plan: refused for a spec, and while comments are pending", () => {
  assert.throws(() => planDispatchApproval({ state: inReview() }), /Only a plan in review/);
  const withOne = { ...planInReview(), pending: [{ lines: [1, 1], quote: "q", body: "b", start: 0, end: 1 }] };
  assert.throws(() => planDispatchApproval({ state: withOne }), /pending comment/);
});

test("the plan agent writes the plan and tasks files, then stops without creating tasks", () => {
  const b = planInstructions({ specPath: "specs/D-1-spec.md", planPath: "plans/D-1-plan.md", tasksPath: "plans/D-1-tasks.md" });
  assert.match(b, /^Plan the spec at specs\/D-1-spec\.md\./);
  assert.match(b, /Then stop\. Don't create any Herdr tasks until you're told the plan is approved\./);
  assert.match(b, /Save the plan to plans\/D-1-plan\.md and the task list to plans\/D-1-tasks\.md\.$/);
});

// ---- Approve spec hands off to the space's Assistant ---------------------------------------------

const SPACES = [
  { id: "sp-a", name: "alpha", folder: "/work/a", tabs: [{ id: "tb-a", name: "Assistant" }] },
  { id: "sp-b", name: "beta", folder: "/work/b", tabs: [{ id: "tb-b", name: "Assistant" }] },
];
const coord = (address, space, extra = {}) => ({ address, state: "live", cwd: "/elsewhere",
  labels: { "herdr.role": "coordinator", "herdr.space": space, "herdr.tab": `tb-${space.slice(3)}` }, ...extra });

test("assistantFor: the one live Assistant of the spec's space (by its herdr.space label)", () => {
  const r = assistantFor({ terminals: [coord("t1", "sp-b"), coord("t2", "sp-a"), { address: "w", state: "live", labels: { "herdr.role": "worker", "herdr.space": "sp-a" } }], spaces: SPACES, folder: "/work/a/" });
  assert.equal(r.kind, "one");
  assert.equal(r.space, "alpha");
  assert.deepEqual([r.target.terminal, r.target.tab, r.target.space, r.target.spaceName, r.target.other], ["t2", "tb-a", "sp-a", "alpha", false]);
  assert.deepEqual(r.choices.map((c) => [c.terminal, c.group, c.other]), [["t2", "alpha", false], ["t1", "Other spaces", true]]);
});

test("assistantFor: none in the space offers the others (each asks first), none anywhere offers nothing", () => {
  const r = assistantFor({ terminals: [coord("t1", "sp-b"), coord("dead", "sp-a", { state: "exited" })], spaces: SPACES, folder: "/work/a" });
  assert.equal(r.kind, "none");
  assert.equal(r.target, null);
  assert.deepEqual(r.choices.map((c) => [c.terminal, c.other, c.where]), [["t1", true, "beta Assistant"]]);
  const empty = assistantFor({ terminals: [], spaces: SPACES, folder: "/work/a" });
  assert.deepEqual([empty.kind, empty.target, empty.choices], ["none", null, []]);
});

test("assistantFor: several in the space is a pick, none preselected", () => {
  const r = assistantFor({ terminals: [coord("t1", "sp-a"), coord("t2", "sp-a")], spaces: SPACES, folder: "/work/a" });
  assert.equal(r.kind, "several");
  assert.equal(r.target, null);
  assert.deepEqual(r.choices.map((c) => [c.terminal, c.other, c.selected]), [["t1", false, false], ["t2", false, false]]);
});

test("assistantFor: no space for the folder falls back to the focused space, then to the Assistant's folder", () => {
  const byFocus = assistantFor({ terminals: [coord("t1", "sp-b")], spaces: SPACES, folder: "/nowhere", focused: { space: "sp-b" } });
  assert.equal(byFocus.target?.terminal, "t1");
  const byCwd = assistantFor({ terminals: [{ address: "t9", state: "live", cwd: "/x", labels: { "herdr.role": "coordinator" } }], spaces: [], folder: "/x" });
  assert.equal(byCwd.target?.terminal, "t9");
});

const handed = (owner) => ({ ...planApproval({ state: inReview() }).state, owners: owner ? { plan: owner } : {} });

test("waitingFor: who it was handed to, still there, with Send again and Open the Assistant", () => {
  const w = waitingFor({ state: handed({ terminal: "t2", assistant: "alpha", at: 1 }), alive: true });
  assert.equal(w.title, "Handed to alpha Assistant to run specd-plan");
  assert.equal(w.status, "Still there");
  assert.deepEqual([w.gone, w.canOpen, w.canSend, w.manual], [false, true, true, null]);
});

test("waitingFor: a gone Assistant says so and shows the manual route", () => {
  const w = waitingFor({ state: handed({ terminal: "t2", assistant: "alpha", at: 1 }), alive: false });
  assert.equal(w.title, "Handed to alpha Assistant to run specd-plan");
  assert.match(w.status, /^Gone/);
  assert.equal(w.gone, true);
  assert.equal(w.canOpen, false);
  assert.match(w.manual, /run the specd-plan skill for specs\/DEMO-1-spec\.md/);
  assert.match(w.manual, /plans\/DEMO-1-plan\.md/);
});

test("waitingFor: no Assistant took it shows the manual route; an agent that isn't an Assistant is named by its terminal", () => {
  const none = waitingFor({ state: handed(null), alive: false });
  assert.match(none.title, /No Assistant/);
  assert.equal(none.canOpen, false);
  assert.match(none.manual, /specd-plan/);
  assert.equal(waitingFor({ state: handed({ terminal: "t7", at: 1 }), alive: true }).title, "Handed to terminal t7 to run specd-plan");
});

test("waitingFor: only while the plan is being drafted", () => {
  assert.equal(waitingFor({ state: inReview(), alive: true }), null);
  assert.equal(waitingFor({ state: { ...handed(null), status: "review" }, alive: true }), null);
});
