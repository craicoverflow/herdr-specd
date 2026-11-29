// The workflow constant: model precedence, agent argv and the filled prompts.
import test from "node:test";
import assert from "node:assert/strict";
import { FLOW, resolveModels, agentArgv, fillPrompt } from "../mods/specd/core/flow.js";

const vars = { brief: "Add login", specPath: "specs/P-1-login-spec.md", planPath: "plans/P-1-login-plan.md", tasksPath: "plans/P-1-login-tasks.md", section: "Task 1: X" };

test("precedence: spec state > folder config > defaults", () => {
  assert.deepEqual(resolveModels().build, { model: "sonnet", effort: "medium" });
  assert.deepEqual(resolveModels({ models: { build: "haiku" } }).build, { model: "haiku", effort: "medium" });
  assert.deepEqual(resolveModels({ models: { build: "haiku" } }, { models: { build: { model: "opus", effort: "low" } } }).build, { model: "opus", effort: "low" });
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
  const build = fillPrompt("build", vars);
  for (const s of ["specd-build", "Task 1: X", "plans/P-1-login-plan.md", "herdr-task ready", "Don't mark"]) assert.ok(build.includes(s), s);
  assert.ok(!/\{(brief|specd\.\w+)\}/.test(build));
});

test("a filled build prompt never starts its argument text with auto or all", () => {
  assert.ok(!/^(auto|all)\b/i.test(fillPrompt("build", { ...vars, brief: "all of it" })));
  const saved = FLOW.phases.build.prompt;
  try {
    for (const p of ["auto {specd.task}", "All {specd.task}", "/x auto {specd.task}"]) {
      FLOW.phases.build.prompt = p;
      assert.throws(() => fillPrompt("build", vars), /auto or all/);
    }
  } finally {
    FLOW.phases.build.prompt = saved;
  }
});
