// The shipped example (examples/checkout) is in the layout the mod reads, so the README's demo works.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { specNames, layoutPaths, jiraOf, parseFrontmatter } from "../mods/specd/core/layout.js";

const dir = new URL("../examples/checkout/", import.meta.url);
const read = (p) => readFileSync(new URL(p, dir), "utf8");

test("examples/checkout: one spec, with its plan and tasks found by name", () => {
  const [name, ...rest] = specNames(readdirSync(new URL("specs/", dir)));
  assert.equal(rest.length, 0);
  assert.equal(jiraOf(name), "SHOP-42");
  const p = layoutPaths(name);
  for (const f of [p.spec, p.plan, p.tasks]) assert.ok(existsSync(new URL(f, dir)), f);
  assert.equal(parseFrontmatter(read(p.spec)).data.jira, "SHOP-42");
  assert.equal(parseFrontmatter(read(p.tasks)).data.type, "tasks");
});
