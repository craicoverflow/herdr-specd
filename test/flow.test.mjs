// The workflow constant: model precedence, agent argv and the filled prompts.
import test from "node:test";
import assert from "node:assert/strict";
import { resolveModels, agentArgv, fillPrompt } from "../mods/specd/core/flow.js";

const vars = { brief: "Add login", specPath: "specs/P-1-login-spec.md", planPath: "plans/P-1-login-plan.md", tasksPath: "plans/P-1-login-tasks.md", section: "Task 1: X" };

test("precedence: spec state > folder config > defaults", () => {
  assert.deepEqual(resolveModels().plan, { model: "opus", effort: "high" });
  assert.deepEqual(resolveModels({ models: { plan: "haiku" } }).plan, { model: "haiku", effort: "high" });
  assert.deepEqual(resolveModels({ models: { plan: "haiku" } }, { models: { plan: { model: "sonnet", effort: "low" } } }).plan, { model: "sonnet", effort: "low" });
});

test("agent argv fills model, effort and session, and drops a flag without its value", () => {
  assert.deepEqual(agentArgv({ model: "opus", effort: "high" }), ["claude", "--model", "opus", "--effort", "high"]);
  assert.deepEqual(agentArgv({ model: "opus" }), ["claude", "--model", "opus"]);
  assert.deepEqual(agentArgv({ model: "opus", effort: "high", session: "abc" }), ["claude", "--model", "opus", "--effort", "high", "--session-id", "abc"]);
});

test("prompts name the specd skills and carry the layout's paths", () => {
  const spec = fillPrompt("spec", vars);
  assert.ok(spec.startsWith("/specd-spec Add login"));
  assert.ok(spec.includes("specs/P-1-login-spec.md"));
  const plan = fillPrompt("plan", vars);
  assert.ok(plan.includes("plans/P-1-login-plan.md") && plan.includes("plans/P-1-login-tasks.md"));
  assert.ok(!/\{(brief|specd\.\w+)\}/.test(plan));
});
