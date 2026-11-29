import test from "node:test";
import assert from "node:assert/strict";
import { docTitle, summarize, sortSummaries } from "../mods/specd/core/summary.js";

test("docTitle: first heading text, heading marks and closing hashes stripped", () => {
  assert.equal(docTitle("\n# Hello world ##\n\n## Other"), "Hello world");
});
test("docTitle: ignores headings inside code fences", () => {
  assert.equal(docTitle("```\n# not me\n```\n## Real"), "Real");
});
test("docTitle: null without heading", () => {
  assert.equal(docTitle("just text"), null);
  assert.equal(docTitle(null), null);
});

const state = (o) => ({ id: "A-1", phase: "plan", status: "review", pending: [], paths: {}, ...o });

test("summarize: id, title from document, phase, pending and task counts", () => {
  const s = summarize(state({ pending: [{}, {}] }), { docText: "# T\n", tasksText: JSON.stringify({ items: [{}, {}, {}] }) });
  assert.deepEqual(s, { id: "A-1", jira: "A-1", title: "T", phase: "plan", status: "review", pending: 2, tasks: 3 });
});
test("summarize: falls back to the ID when there is no document or heading; no tasks file is null", () => {
  assert.equal(summarize(state(), { docText: null, tasksText: null }).title, "A-1");
  assert.equal(summarize(state(), { docText: "x", tasksText: null }).tasks, null);
});
test("summarize: broken tasks.json counts as no tasks", () => {
  assert.equal(summarize(state(), { docText: "# T", tasksText: "{nope" }).tasks, null);
});
test("sortSummaries: by ID, natural order", () => {
  const out = sortSummaries([{ id: "P-10" }, { id: "P-2" }, { id: "A-1" }]).map((s) => s.id);
  assert.deepEqual(out, ["A-1", "P-2", "P-10"]);
});

test("summarize: a done mark in the list's file changes nothing: Herdr owns status", () => {
  const text = JSON.stringify({ manifest: 1, items: [{ id: "t1", done: true }, { id: "t2" }, { id: "t3", done: false }] });
  assert.equal(summarize({ id: "A", phase: "build", status: "approved", pending: [] }, { docText: null, tasksText: text }).tasks, 3);
});

test("docTitle: the frontmatter title wins; a # comment inside frontmatter is not a heading", () => {
  const doc = "---\ntype: spec\n# a comment\ntitle: specd skills\n---\n\n# Spec: other\n";
  assert.equal(docTitle(doc), "specd skills");
  assert.equal(docTitle("---\ntype: spec\n# a comment\n---\n\n# Spec: real\n"), "Spec: real");
});

test("summarize: the Jira ID comes from the name's prefix", () => {
  assert.equal(summarize(state({ id: "HS2-18-clean-home-guides" }), { docText: null, tasksText: null }).jira, "HS2-18");
  assert.equal(summarize(state({ id: "specd-skills" }), { docText: null, tasksText: null }).jira, null);
});
