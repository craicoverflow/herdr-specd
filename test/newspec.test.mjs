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

import { planApproval, approveBlock } from "../mods/specd/core/newspec.js";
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

test("approve: Plan drafting, plan model, prompt is the specd-plan skill plus the plan and task-list paths", () => {
  const { state, model, message } = planApproval({ state: inReview() });
  assert.equal(state.phase, "plan");
  assert.equal(state.status, "drafting");
  assert.deepEqual(model, { model: "opus", effort: "high" });
  assert.match(message, /^\/specd-plan/);
  assert.match(message, /Save the plan to plans\/DEMO-1-plan\.md and the task list to plans\/DEMO-1-tasks\.md/);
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
