import test from "node:test";
import assert from "node:assert/strict";
import { buildGroups, taskState, prLink, shouldPoll, repoFolders, resolveRepo, POLL_MS } from "../mods/specd/core/build.js";

const L = (n, id, repo) => ({ n, ref: `p#Task ${n}`, id, after: [], repo, model: null, effort: null });
const lines = [L(1, "HS-1", "api"), L(2, "HS-2", "web"), L(3, null, "api")];
const lists = {
  "/w/api": [{ ref: "HS-1", state: "done", pr_url: "https://github.com/o/r/pull/3" }],
  "/w/web": [{ ref: "HS-2", state: "running" }],
};

test("groups tasks by repo with done/total", () => {
  const g = buildGroups({ lines, lists, folder: "/w" });
  assert.deepEqual(g.groups.map((x) => [x.repo, x.done, x.total]), [["api", 1, 2], ["web", 0, 1]]);
  assert.equal(g.done, 1);
  assert.equal(g.total, 3);
});

test("each row carries Herdr's state; a line with no ID is not created", () => {
  const [api, web] = buildGroups({ lines, lists, folder: "/w" }).groups;
  assert.deepEqual(api.items.map((i) => [i.id, i.ref, i.state, i.pr]), [
    ["HS-1", "HS-1", "done", "https://github.com/o/r/pull/3"],
    ["Task 3", null, "not created", null],
  ]);
  assert.equal(web.items[0].state, "working");
});

test("a line with no repo is the spec folder", () => {
  const g = buildGroups({ lines: [L(1, "HS-9", null)], lists: { "/w": [{ ref: "HS-9", state: "ready" }] }, folder: "/w" });
  assert.deepEqual([g.groups[0].repo, g.groups[0].items[0].state], [".", "ready"]);
  assert.deepEqual(repoFolders([L(1, null, null), L(2, null, "../x")], "/w/spec"), ["/w/spec", "/w/x"]);
});

test("an ID missing from the list shows as unknown, and a repo that failed to list too", () => {
  const g = buildGroups({ lines, lists: { "/w/api": [], "/w/web": null }, folder: "/w" });
  assert.equal(g.groups[0].items[0].state, "unknown");
  assert.equal(g.groups[1].items[0].state, "unknown");
});

test("resolveRepo joins and normalises against the spec folder", () => {
  assert.equal(resolveRepo("/work/proj/", "."), "/work/proj");
  assert.equal(resolveRepo("/work/proj", "../other/web"), "/work/other/web");
});

test("taskState maps Shepherdr states", () => {
  assert.equal(taskState({ state: "queued" }), "queued");
  assert.equal(taskState({ state: "running" }), "working");
  assert.equal(taskState({ state: "ready" }), "ready");
  assert.equal(taskState({ state: "done" }), "done");
  assert.equal(taskState({ state: "weird" }), "weird");
});

test("prLink reads a url from the usual fields, else null", () => {
  assert.equal(prLink({ pr_url: "u" }), "u");
  assert.equal(prLink({ pr: { url: "v" } }), "v");
  assert.equal(prLink({ pr: "w" }), "w");
  assert.equal(prLink({}), null);
});

test("shouldPoll only when the window is visible, in build, with nothing in flight", () => {
  assert.equal(shouldPoll({ visible: true, phase: "build", busy: false }), true);
  assert.equal(shouldPoll({ visible: false, phase: "build", busy: false }), false);
  assert.equal(shouldPoll({ visible: null, phase: "build", busy: false }), false);
  assert.equal(shouldPoll({ visible: true, phase: "plan", busy: false }), false);
  assert.equal(shouldPoll({ visible: true, phase: "build", busy: true }), false);
  assert.equal(POLL_MS, 10000);
});
