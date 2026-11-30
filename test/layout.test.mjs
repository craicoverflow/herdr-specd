// The committed `specd` layout: structure, mod references, and that link/--remove only touch what
// this repo installs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, readdirSync, mkdtempSync, mkdirSync, writeFileSync, cpSync, rmSync } from "node:fs";
import { join, dirname, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { tmpdir, homedir } from "node:os";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const layout = JSON.parse(readFileSync(join(root, "layouts/specd.json"), "utf8"));
const realHome = process.env.HERDR_APP_HOME || join(homedir(), ".config/herdr-app");

const walk = (n, out = []) => { out.push(n); for (const c of n.children || []) walk(c, out); for (const f of n.floating || []) out.push(f); return out; };
const nodes = walk(layout);
const byId = (id) => nodes.find((n) => n.id === id);

test("ids are unique", () => {
  const ids = nodes.map((n) => n.id);
  assert.equal(new Set(ids).size, ids.length);
});

test("no Artifacts stack or art-* mod", () => {
  for (const n of nodes) {
    assert.ok(!/artifacts/.test(n.id), n.id);
    const m = n.content?.mod;
    assert.ok(!m || (m !== "artifacts" && !m.startsWith("art-")), `${n.id} -> ${m}`);
  }
});

test("the tab bar is tabs-specd, not tabs-tasks, and the layout keeps cloned_from shepherdr", () => {
  assert.deepEqual(byId("tabs").content, { mod: "tabs-specd" });
  assert.ok(!JSON.stringify(layout).includes("tabs-tasks"));
  assert.equal(layout.cloned_from?.name, "shepherdr");
});

test("tasks stack and a specd block after it in panel-body; active stays tasks", () => {
  const body = byId("panel-body");
  const kids = body.children.map((c) => c.id);
  assert.ok(kids.includes("tasks"));
  assert.equal(byId("tasks").type, "stack");
  assert.equal(kids.indexOf("specd"), kids.indexOf("tasks") + 1);
  assert.deepEqual(byId("specd").content, { mod: "specd" });
  assert.equal(body.active, "tasks");
});

test("cloned_from names shepherdr; preview points at the svg that exists", () => {
  assert.equal(layout.cloned_from.name, "shepherdr");
  assert.match(layout.cloned_from.version, /^\d+\.\d+\.\d+$/);
  assert.equal(layout.preview, "layouts/specd.svg");
  assert.ok(existsSync(join(root, "layouts/specd.svg")));
  assert.match(readFileSync(join(root, "layouts/specd.svg"), "utf8"), /<svg/);
});

test("the layout holds no run-time terminal blocks", () => {
  assert.ok(!nodes.some((n) => n.content?.terminal), "a hard-coded terminal id");
});

test("agenttrail (a personal block) is not in the committed layout", () => {
  assert.ok(!nodes.some((n) => n.content?.mod === "agenttrail"));
});

test("every content.mod exists in mods/ here or in the Herdr home", () => {
  const home = join(realHome, "mods");
  for (const n of nodes) {
    const m = n.content?.mod;
    if (!m) continue;
    if (existsSync(join(root, "mods", m))) continue;
    if (!existsSync(home)) continue; // can't check Herdr-home names without a home
    assert.ok(existsSync(join(home, m)), `${n.id} uses missing mod ${m}`);
  }
});

test("sizes, sidebar and tabs match shepherdr.json when it exists", { skip: !existsSync(join(realHome, "layouts/shepherdr.json")) }, () => {
  const shep = JSON.parse(readFileSync(join(realHome, "layouts/shepherdr.json"), "utf8"));
  const sn = walk(shep);
  // The live shepherdr.json carries run-time state: terminal ids, hidden flags, per-task terminal views.
  const norm = (n) => {
    const { hidden, ...rest } = n; // eslint-disable-line no-unused-vars
    // The other intended difference: the tab bar is tabs-specd here, tabs-tasks in shepherdr.
    if (rest.content?.mod === "tabs-tasks") rest.content = { ...rest.content, mod: "tabs-specd" };
    // And the sidebar footer is the workspace-chrome-specd clone.
    if (rest.content?.mod === "workspace-chrome-shepherdr") rest.content = { ...rest.content, mod: "workspace-chrome-specd" };
    if (rest.content?.terminal) rest.content = { terminal: "*" };
    // Blocks Herdr adds at run time: a task's browser view, and any block that holds a terminal.
    if (rest.children) rest.children = rest.children.filter((c) => !/-browser-view$/.test(c.id) && !c.content?.terminal).map(norm);
    return rest;
  };
  // The one intended difference: main's header is pane-specd (Terminal first), shepherdr's pane-chat.
  assert.equal(byId("main").content.pane.header.content.mod, "pane-specd");
  const shepMain = structuredClone(sn.find((n) => n.id === "main"));
  shepMain.content.pane.header.content.mod = "pane-specd";
  for (const id of ["sidebar", "tabs", "files", "changes", "tasks", "main", "status"]) {
    assert.deepEqual(norm(byId(id)), norm(id === "main" ? shepMain : sn.find((n) => n.id === id)), id);
  }
  const { size, min, max } = sn.find((n) => n.id === "panel");
  assert.deepEqual({ size: byId("panel").size, min: byId("panel").min, max: byId("panel").max }, { size, min, max });
  assert.deepEqual(byId("panel").size, { px: 510 });
  assert.equal(byId("panel").min, 280);
  assert.equal(byId("panel").max, 900);
});

// ---- link.sh against a temp Herdr home
const files = (dir, base = dir, out = {}) => {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) files(p, base, out); else out[relative(base, p)] = readFileSync(p).toString("base64");
  }
  return out;
};
const link = (home, ...args) => spawnSync("bash", [join(root, "scripts/link.sh"), ...args], { env: { ...process.env, HERDR_APP_HOME: home }, encoding: "utf8" });

test("link installs layouts and mods; --remove leaves pre-existing files byte-identical", () => {
  const home = mkdtempSync(join(tmpdir(), "specd-home-"));
  try {
    mkdirSync(join(home, "layouts"), { recursive: true });
    mkdirSync(join(home, "mods/tasks"), { recursive: true });
    mkdirSync(join(home, "mods/pane-chat"), { recursive: true });
    mkdirSync(join(home, "mods/tabs-tasks"), { recursive: true });
    writeFileSync(join(home, "mods/tabs-tasks/mod.json"), "{}");
    writeFileSync(join(home, "layouts/shepherdr.json"), '{"id":"root"}\n');
    writeFileSync(join(home, "layouts/win98.svg"), "<svg/>");
    writeFileSync(join(home, "mods/tasks/mod.json"), "{}");
    writeFileSync(join(home, "mods/pane-chat/mod.json"), "{}");
    const before = files(home);

    let r = link(home);
    assert.equal(r.status, 0, r.stderr);
    assert.ok(existsSync(join(home, "layouts/specd.json")));
    assert.ok(existsSync(join(home, "layouts/specd.svg")));
    assert.ok(existsSync(join(home, "mods/specd/mod.json")));
    assert.ok(existsSync(join(home, "mods/tabs-specd/main.js")));
    assert.ok(existsSync(join(home, "mods/tabs-specd/core/menus.js")));
    assert.ok(existsSync(join(home, "mods/workspace-chrome-specd/main.js")));
    r = link(home); // idempotent
    assert.equal(r.status, 0, r.stderr);

    r = link(home, "--remove");
    assert.equal(r.status, 0, r.stderr);
    assert.ok(!existsSync(join(home, "layouts/specd.json")));
    assert.ok(!existsSync(join(home, "layouts/specd.svg")));
    assert.ok(!existsSync(join(home, "mods/specd")));
    assert.ok(!existsSync(join(home, "mods/tabs-specd")));
    assert.ok(!existsSync(join(home, "mods/workspace-chrome-specd")));
    assert.deepEqual(files(home), before); // tabs-tasks, tasks, pane-chat and the rest untouched
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test("--remove on an empty home is a no-op that succeeds", () => {
  const home = mkdtempSync(join(tmpdir(), "specd-home-"));
  try { assert.equal(link(home, "--remove").status, 0); } finally { rmSync(home, { recursive: true, force: true }); }
});

// ---- the tabs-specd mod (a clone of tabs-tasks)
const tabsDir = join(root, "mods/tabs-specd");
const tabsMain = readFileSync(join(tabsDir, "main.js"), "utf8");

test("tabs-specd names its upstream in a header and in mod.json", () => {
  assert.match(tabsMain.split("\n").slice(0, 3).join("\n"), /tabs-tasks 0\.1\.11.*Shepherdr 0\.1\.18/);
  const mod = JSON.parse(readFileSync(join(tabsDir, "mod.json"), "utf8"));
  assert.deepEqual(mod.cloned_from, { name: "tabs-tasks", version: "0.1.11" });
  assert.equal(mod.place, "none");
});

test("tabs-specd panel buttons: Files, Changes, Tasks, Specs; no Artifacts", () => {
  const buttons = [...tabsMain.matchAll(/panelButton\("(\w+)", "(\w+)"/g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(buttons, [["files", "Files"], ["changes", "Changes"], ["tasks", "Tasks"], ["specd", "Specs"]]);
  assert.ok(!/artifacts/i.test(tabsMain.replace(/^\/\/.*$/gm, "")), "no artifacts reference outside comments");
  assert.ok(!existsSync(join(tabsDir, "addons.js")));
  assert.match(tabsMain, /enabled = \[[^\n]*"tasks", "specd"\]/);
  assert.ok(existsSync(join(tabsDir, "specs.svg")));
});

test("tabs-specd handles its own command names, and keeps the background work", () => {
  const inbox = readFileSync(join(tabsDir, "inbox.js"), "utf8");
  assert.ok(!inbox.includes("tabs-tasks."));
  assert.ok(inbox.includes("tabs-specd.inbox") && inbox.includes("tabs-specd.alert-"));
  for (const c of ["newspace", "newspace-local", "newspace-on", "coordinator", "inbox", "alert-"]) assert.ok(tabsMain.includes(`"${c}"`), c);
  for (const f of ["watchService(cx)", "startBridge(cx)", "startTick(cx)", "startInbox(cx)", "sweep()"]) assert.ok(tabsMain.includes(f), f);
  assert.ok(!tabsMain.includes('"mods/tabs-tasks') && !tabsMain.includes("mods/tabs-tasks/"));
});

// ---- the workspace-chrome-specd mod (a clone of workspace-chrome-shepherdr)
const chromeDir = join(root, "mods/workspace-chrome-specd");
const chromeMain = readFileSync(join(chromeDir, "main.js"), "utf8");
const chromeUi = readFileSync(join(chromeDir, "ui.js"), "utf8");

test("the sidebar footer uses workspace-chrome-specd and no layout label says Shepherdr", () => {
  assert.deepEqual(byId("sidebar-footer").content, { mod: "workspace-chrome-specd", props: { footer: true } });
  const { cloned_from, ...rest } = layout; // eslint-disable-line no-unused-vars
  assert.ok(!/Shepherdr/.test(JSON.stringify(rest)), "a Shepherdr label");
  assert.ok(!JSON.stringify(layout).includes("workspace-chrome-shepherdr"));
});

test("workspace-chrome-specd names its upstream and keeps Settings, adds specd, drops Shepherdr and Add machine", () => {
  assert.match(chromeMain.split("\n").slice(0, 3).join("\n"), /workspace-chrome-shepherdr 0\.1\.12.*Shepherdr 0\.1\.18/);
  const mod = JSON.parse(readFileSync(join(chromeDir, "mod.json"), "utf8"));
  assert.deepEqual(mod.cloned_from, { name: "workspace-chrome-shepherdr", version: "0.1.12" });
  const rows = [...chromeMain.matchAll(/row\("(\w+)", "([\w-]+)", "([^"]+)"/g)].map((m) => [m[1], m[2], m[3]]);
  assert.deepEqual(rows, [["settings", "settings", "Settings"], ["specd", "file-text", "specd"]]);
  assert.ok(!existsSync(join(chromeDir, "crook.svg")));
  for (const src of [chromeMain, chromeUi]) assert.ok(!/crook|machine-add|shepherdr-settings|mods\/workspace-chrome-shepherdr/.test(src.replace(/^\/\/.*$/gm, "")));
  for (const m of chromeMain.matchAll(/workspace-chrome-specd\/([\w-]+\.svg)/g)) assert.ok(existsSync(join(chromeDir, m[1])), m[1]);
});

test("the specd row opens the specd overlay with the active space's folder", async () => {
  const src = chromeUi.slice(chromeUi.indexOf("export const specdOverlay"), chromeUi.indexOf("export function openSpecd"));
  const { specdOverlay, activeFolder } = await import("data:text/javascript," + encodeURIComponent(src));
  const spaces = [{ id: "a", folder: "/x/a" }, { id: "b", active: true, folder: "/x/b" }];
  assert.equal(activeFolder(spaces), "/x/b");
  assert.equal(activeFolder([]), null);
  const o = specdOverlay(activeFolder(spaces));
  assert.equal(o.mod, "specd");
  assert.equal(o.props.folder, "/x/b");
  assert.equal(o.props.settings, true);
});

test("specd-herdr: stock Herdr mods plus specd, no Shepherdr mod, and specd sits in panel-body", () => {
  const std = JSON.parse(readFileSync(join(root, "layouts/specd-herdr.json"), "utf8"));
  const all = [];
  const walk = (n) => { all.push(n); (n.children ?? []).forEach(walk); };
  walk(std);
  const mods = new Set(all.map((n) => n.content?.mod).filter(Boolean));
  const stock = new Set(["workspace-chrome", "spaces", "agents", "tabs", "pane", "files", "changes", "workspace-status", "specd"]);
  assert.deepEqual([...mods].filter((m) => !stock.has(m)), [], "only stock mods and specd");
  assert.ok(mods.has("specd"));
  assert.equal(new Set(all.map((n) => n.id)).size, all.length, "ids are unique");
  assert.equal(all.find((n) => n.id === "panel-body").children.at(-1).id, "specd");
});
