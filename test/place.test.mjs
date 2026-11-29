// core/place.js: where specd opens (panel or tab) and the request a tab copy hands to the panel copy.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { placeFor, hasSpecdPanel, isLauncher, openCommands, requestFor, takeRequest, commandOf, isTabCopy, tabHost, folderFor, REQUEST_TTL_MS } from "../mods/specd/core/place.js";

const specdLayout = JSON.parse(fs.readFileSync(new URL("../layouts/specd.json", import.meta.url), "utf8"));
const withoutBlock = { id: "root", children: [{ id: "panel-body", type: "stack", children: [{ id: "files" }, { id: "tasks" }] }] };

test("placeFor: a layout with the specd block in its panel-body stack is a panel, anything else a tab", () => {
  assert.equal(placeFor(specdLayout), "panel");
  assert.equal(hasSpecdPanel(specdLayout), true);
  const renamed = { ...specdLayout, cloned_from: { name: "specd" } };
  assert.equal(placeFor(renamed), "panel", "the block decides, not the layout's name");
  const elsewhere = { id: "root", children: [{ id: "x", children: [{ id: "specd" }] }, { id: "panel-body", children: [{ id: "files" }] }] };
  for (const tree of [withoutBlock, elsewhere, { id: "root" }, "specd", null, undefined]) assert.equal(placeFor(tree), "tab", JSON.stringify(tree));
});

test("openCommands: the panel (select then show, no tab) with the block, else a tab", () => {
  assert.deepEqual(openCommands(specdLayout), [
    ["layout.select", { stack: "panel-body", child: "specd" }],
    ["layout.show", { id: "panel" }],
  ]);
  assert.deepEqual(openCommands(withoutBlock), [["tab.new", { mod: "specd", name: "specd", focus: true, props: { tab: true } }]]);
  assert.deepEqual(openCommands(null)[0][0], "tab.new");
  assert.ok(!openCommands(specdLayout).some(([name]) => name === "tab.new"));
});

test("isLauncher: only the overlay mod.open starts, never a tab copy, the panel copy or a diagram window", () => {
  assert.equal(isLauncher({ overlay: "ov-1" }), true);
  for (const p of [{}, undefined, null, { tab: true }, { new: true }, { overlay: "o", diagram: {} }, { overlay: "o", tab: true }]) assert.equal(isLauncher(p), false, JSON.stringify(p));
});

test("mod.json: specd: Open runs mod.open for specd, New spec still opens a tab", () => {
  const palette = JSON.parse(fs.readFileSync(new URL("../mods/specd/mod.json", import.meta.url), "utf8")).palette;
  const get = (title) => palette.find((p) => p.title === title);
  assert.deepEqual([get("specd: Open").command, get("specd: Open").args], ["mod.open", { name: "specd" }]);
  assert.deepEqual(get("specd: New spec").args, { mod: "specd", name: "specd new", focus: true, props: { new: true } });
  assert.equal(get("specd: New spec").command, "tab.new");
});

test("commandOf names the palette command from the props it opens with", () => {
  assert.equal(commandOf({}), "open");
  assert.equal(commandOf(undefined), "open");
  assert.equal(commandOf({ new: true }), "new");
});

test("isTabCopy: the palette's tab copies, never the panel copy", () => {
  for (const p of [{ tab: true }, { new: true }]) assert.equal(isTabCopy(p), true);
  for (const p of [{}, undefined, null, { folder: "/x" }, { diagram: {} }]) assert.equal(isTabCopy(p), false);
});

test("requestFor keeps the command, its props and the time", () => {
  assert.deepEqual(requestFor("new", { new: true }, 5), { cmd: "new", props: { new: true }, at: 5 });
  assert.deepEqual(requestFor("open", undefined, 7), { cmd: "open", props: {}, at: 7 });
});

test("takeRequest: a fresh request is taken once", () => {
  const r = requestFor("new", { new: true }, 1000);
  assert.deepEqual(takeRequest(r, 0, 2000), r);
  assert.equal(takeRequest(r, 1000, 2000), null, "already taken");
  assert.equal(takeRequest(r, 1500, 2000), null, "an older one than the last taken");
});

test("takeRequest ignores requests older than 10 s and malformed ones", () => {
  const r = requestFor("open", {}, 1000);
  assert.equal(REQUEST_TTL_MS, 10000);
  assert.deepEqual(takeRequest(r, 0, 11000), r, "exactly 10 s is still fresh");
  assert.equal(takeRequest(r, 0, 11001), null);
  for (const bad of [null, undefined, {}, { cmd: "open" }, { cmd: "x", at: 1 }, "open"]) assert.equal(takeRequest(bad, 0, 1), null);
});

test("tabHost: the tab this copy is shown in, only when the tab holds a specd pane", () => {
  const panes = [{ tab: "t1", mod: "specd" }, { tab: "t2", mod: undefined }, { tab: "t3", mod: "chat" }];
  assert.equal(tabHost(panes, "t1"), "t1");
  assert.equal(tabHost(panes, "t2"), null, "the panel copy: the focused tab is a task tab");
  assert.equal(tabHost(panes, "t3"), null);
  assert.equal(tabHost(panes, undefined), null);
});

test("folderFor: the folder prop, else the focused terminal's cwd, else its space's folder, else null", () => {
  const spaces = [{ id: "s1", folder: "/space1" }, { id: "s2" }];
  assert.equal(folderFor({ prop: "/p", focused: { cwd: "/c", space: "s1" }, spaces }), "/p");
  assert.equal(folderFor({ focused: { cwd: "/c", space: "s1" }, spaces }), "/c");
  assert.equal(folderFor({ focused: { space: "s1" }, spaces }), "/space1");
  assert.equal(folderFor({ focused: { space: "s2" }, spaces }), null);
  assert.equal(folderFor({ focused: null, spaces }), null);
  assert.equal(folderFor({}), null);
});
