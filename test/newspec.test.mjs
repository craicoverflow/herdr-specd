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

test("approve: not in review gives a reason; a plan in review can be approved (S7 dispatches it)", () => {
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
