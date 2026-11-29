import test from "node:test";
import assert from "node:assert/strict";
import { FLOW, resolveModels } from "../mods/specd/core/flow.js";
import { parseWorkerModel, modelDefaults } from "../mods/specd/core/worker.js";

const cfg = JSON.stringify({ settings: { worker: { agent: "claude", model: "haiku" } } });

test("parseWorkerModel reads settings.worker.model and tolerates anything else", () => {
  assert.equal(parseWorkerModel(cfg), "haiku");
  for (const bad of ["", "not json", "null", "{}", '{"settings":{}}', '{"settings":{"worker":{"model":""}}}', '{"settings":{"worker":{"model":3}}}', undefined]) {
    assert.equal(parseWorkerModel(bad), null, String(bad));
  }
});

test("build model: spec state > folder config > Shepherdr worker model > defaults", () => {
  const d = modelDefaults("haiku");
  assert.equal(resolveModels(null, { models: {} }, d).build.model, "haiku");
  assert.equal(resolveModels({ models: { build: "opus" } }, { models: {} }, d).build.model, "opus");
  assert.equal(resolveModels({ models: { build: "opus" } }, { models: { build: "sonnet" } }, d).build.model, "sonnet");
  assert.equal(resolveModels(null, { models: {} }, modelDefaults(null)).build.model, FLOW.phases.build.model);
  assert.equal(resolveModels(null, { models: {} }, d).spec.model, FLOW.phases.spec.model);
});
