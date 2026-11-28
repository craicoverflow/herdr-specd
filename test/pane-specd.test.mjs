// pane-specd: the clone's one change (start view) and that the clone is wired up.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { initialView } from "../mods/pane-specd/core/initial.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

test("agent pane with no saved choice starts in Terminal", () => {
  assert.equal(initialView({ isAgent: true, savedChoice: null }), "terminal");
  assert.equal(initialView({ isAgent: true }), "terminal");
  assert.equal(initialView({ isAgent: true, savedChoice: "bogus" }), "terminal");
});

test("a saved choice wins", () => {
  assert.equal(initialView({ isAgent: true, savedChoice: "chat" }), "chat");
  assert.equal(initialView({ isAgent: true, savedChoice: "terminal" }), "terminal");
});

test("a pane without the switch is unaffected", () => {
  assert.equal(initialView({ isAgent: false, savedChoice: "chat" }), null);
  assert.equal(initialView({ isAgent: false }), null);
  assert.equal(initialView(), null);
});

test("mod.json records cloned_from; no pane-chat paths left; the layout uses the clone", () => {
  const m = JSON.parse(readFileSync(join(root, "mods/pane-specd/mod.json"), "utf8"));
  assert.equal(m.cloned_from.name, "pane-chat");
  assert.match(m.cloned_from.version, /^\d+\.\d+\.\d+$/);
  for (const f of ["main.js", "core/autopilot.js"]) {
    assert.ok(!/mods\/pane-chat\/|"mod": "pane-chat"/.test(readFileSync(join(root, "mods/pane-specd", f), "utf8")), f);
  }
  const l = JSON.parse(readFileSync(join(root, "layouts/specd.json"), "utf8"));
  const find = (n) => n.id === "main" ? n : (n.children || []).map(find).find(Boolean);
  assert.equal(find(l).content.pane.header.content.mod, "pane-specd");
});
