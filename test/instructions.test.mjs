// The plan prompt names only a location: the plan and tasks files of the fixed layout.
import { test } from "node:test";
import assert from "node:assert/strict";
import { planInstructions } from "../mods/specd/core/instructions.js";
import { planApproval } from "../mods/specd/core/newspec.js";
import { layoutPaths } from "../mods/specd/core/layout.js";
import { createSpec, documentReady } from "../mods/specd/core/state.js";

const paths = layoutPaths("PROJ-1-login");
const block = () => planInstructions({ id: "PROJ-1-login", specPath: paths.spec, planPath: paths.plan, tasksPath: paths.tasks });

test("plan prompt: only the location, no format override", () => {
  const b = block();
  assert.equal(b, "Plan the spec at specs/PROJ-1-login-spec.md.\nWrite the plan and the tasks file, and nothing else. Then stop. Don't create any Herdr tasks until you're told the plan is approved.\nSave the plan to plans/PROJ-1-login-plan.md and the task list to plans/PROJ-1-login-tasks.md.");
  assert.doesNotMatch(b, /Source spec|## Task N|"tasks": 1|Do not create/);
});

test("planApproval: the plan agent's first message is the specd-plan skill plus the layout's locations", () => {
  const state = documentReady(createSpec({ id: "PROJ-1-login", brief: "b", paths, models: {} }));
  const { message } = planApproval({ state, config: null });
  assert.match(message, /^\/specd-plan\n\nPlan the spec at specs\/PROJ-1-login-spec\.md\./);
  assert.match(message, /Save the plan to plans\/PROJ-1-login-plan\.md and the task list to plans\/PROJ-1-login-tasks\.md\.$/);
});
