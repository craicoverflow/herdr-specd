import test from "node:test";
import assert from "node:assert/strict";
import { parseTaskLine, parseTasksFile } from "../mods/specd/core/tasksfile.js";

test("a line before dispatch", () => {
  assert.deepEqual(parseTaskLine("- [ ] [[x-plan#Task 2]] · repo ../app · model sonnet · effort medium"),
    { n: 2, ref: "x-plan#Task 2", id: null, after: [], repo: "../app", model: "sonnet", effort: "medium" });
});

test("a line after dispatch, segments in any order", () => {
  assert.deepEqual(parseTaskLine("- [ ] [[x-plan#Task 2]] · effort low · after HS2-21, HS2-20 · HS2-22 · model haiku"),
    { n: 2, ref: "x-plan#Task 2", id: "HS2-22", after: ["HS2-21", "HS2-20"], repo: null, model: "haiku", effort: "low" });
});

test("an old line parses; the trailing text is an unknown segment", () => {
  const l = parseTaskLine("- [ ] [[specd-skills-plan#Task 2]] · HS2-21 · specd-plan skill");
  assert.equal(l.id, "HS2-21");
  assert.equal(l.n, 2);
  assert.equal(l.repo, null);
});

test("lines that are not tasks are ignored", () => {
  const text = "# Tasks\n\n- [ ] [[a#Task 1]] · HS-1\nnotes\n- plain bullet\n- [ ] [[a#Task 2]]\n";
  assert.deepEqual(parseTasksFile(text).map((l) => [l.n, l.id]), [[1, "HS-1"], [2, null]]);
  assert.deepEqual(parseTasksFile(null), []);
});
