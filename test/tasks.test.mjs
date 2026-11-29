import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  orderItems, extractSection, buildPrompt, addArgv, startArgv,
  readPermissionMode, readPermissionModeFile, planRetry,
} from "../mods/specd/core/tasks.js";

const fx = (f) => readFileSync(new URL(`./fixtures/plans/${f}`, import.meta.url), "utf8");
const planText = fx("PROJ-1-login-plan.md");
test("orderItems: dependencies first, file order otherwise", () => {
  const items = [
    { id: "b", deps: ["a"] }, { id: "a", deps: [] }, { id: "c", deps: [] }, { id: "d", deps: ["b", "c"] },
  ];
  assert.deepEqual(orderItems(items).map((i) => i.id), ["a", "b", "c", "d"]);
  assert.throws(() => orderItems([{ id: "a", deps: ["a"] }]), /cycle/);
});

test("extractSection: heading to the next heading of the same or higher level", () => {
  const s = extractSection(planText, "Task 1: OAuth callback endpoint");
  assert.match(s, /^## Task 1: OAuth callback endpoint\n/);
  assert.match(s, /### Acceptance/);
  assert.match(s, /Returns a token/);
  assert.doesNotMatch(s, /Task 2/);
  assert.equal(extractSection(planText, "Nope"), null);
  assert.match(extractSection(planText, "Task 2: Login button"), /Button in the web app\.\s*$/);
});

test("buildPrompt: a task prompt holds the build prompt and the section text", () => {
  const item = { id: "t1", kind: "task", title: "OAuth callback endpoint", section: "Task 1: OAuth callback endpoint" };
  const p = buildPrompt(item, { specPath: "specs/PROJ-1-login-spec.md", planPath: "plans/PROJ-1-login-plan.md", planText });
  assert.match(p, /^Follow the specd-build skill/);
  assert.match(p, /Build only this task: the plan's section "Task 1: OAuth callback endpoint"/);
  assert.match(p, /Returns a token/);
});
test("buildPrompt: checkpoint prompt lists its checks", () => {
  const item = { id: "c1", kind: "checkpoint", title: "Checkpoint: Foundation", checks: ["All tests pass", "Login works end to end"], deps: ["t1"] };
  const p = buildPrompt(item, { specPath: "s", planPath: "p", planText });
  assert.match(p, /- All tests pass\n- Login works end to end/);
  assert.match(p, /change nothing/);
});

const base = { id: "PROJ-1", folder: "/w/api", agent: "claude", model: "sonnet", effort: "medium" };
const item = (over = {}) => ({ id: "t1", kind: "task", title: "OAuth callback endpoint", ...over });

test("addArgv: a task", () => {
  assert.deepEqual(addArgv(item(), { ...base, promptFile: ".specd/specs/PROJ-1/prompts/t1.md", after: [] }), [
    "herdr-task", "add", "PROJ-1 · OAuth callback endpoint", "--json",
    "--folder", "/w/api", "--worktree",
    "--agent", "claude", "--model", "sonnet", "--effort", "medium",
    "--prompt-file", ".specd/specs/PROJ-1/prompts/t1.md",
  ]);
});
test("addArgv: a checkpoint with --after refs from two folders", () => {
  assert.deepEqual(addArgv(item({ id: "c1", kind: "checkpoint", title: "Checkpoint: Foundation" }), {
    ...base, promptFile: "p/c1.md", after: ["API-14", "WEB-3"],
  }), [
    "herdr-task", "add", "PROJ-1 · Checkpoint: Foundation", "--json",
    "--folder", "/w/api", "--worktree",
    "--agent", "claude", "--model", "sonnet", "--effort", "medium",
    "--prompt-file", "p/c1.md",
    "--after", "API-14,WEB-3",
  ]);
});
test("addArgv: review toggle adds finish notes; effort optional", () => {
  const argv = addArgv(item(), { ...base, effort: undefined, promptFile: "p.md", after: [], finishNotes: "Run review." });
  assert.deepEqual(argv.slice(-2), ["--finish-notes", "Run review."]);
  assert.ok(!argv.includes("--effort"));
});
test("startArgv: plain, parent in auto mode, parent in another mode", () => {
  const worker = ["claude", "--model", "sonnet", "--effort", "medium"];
  assert.deepEqual(startArgv("API-14", { folder: "/w/api" }), ["herdr-task", "start", "API-14", "--folder", "/w/api"]);
  assert.deepEqual(startArgv("API-14", { folder: "/w/api", parentMode: "auto", workerArgv: worker }), [
    "herdr-task", "start", "API-14", "--folder", "/w/api",
    "--argv", JSON.stringify([...worker, "--permission-mode", "auto"]),
  ]);
  for (const m of ["bypassPermissions", "acceptEdits", "default", undefined]) {
    assert.deepEqual(startArgv("API-14", { folder: "/w/api", parentMode: m, workerArgv: worker }),
      ["herdr-task", "start", "API-14", "--folder", "/w/api"], String(m));
  }
});

const jsonl = (...lines) => lines.map((l) => (typeof l === "string" ? l : JSON.stringify(l))).join("\n") + "\n";
test("readPermissionMode: latest permissionMode on a user entry", () => {
  const text = jsonl(
    { type: "user", permissionMode: "default" },
    { type: "assistant", message: {} },
    { type: "user", permissionMode: "auto" },
    "not json {",
    { type: "assistant", permissionMode: "bypassPermissions" },
  );
  assert.equal(readPermissionMode(text), "auto");
  assert.equal(readPermissionMode(jsonl({ type: "user" })), undefined);
  assert.equal(readPermissionMode(""), undefined);
});
test("readPermissionMode: Claude Code 2.1.x permission-mode entries count, latest wins", () => {
  // Seen live (e2e 2026-11-26): the mode lives in {"type":"permission-mode"} entries, and a mode
  // switch (shift+tab) writes one without any user entry.
  const text = jsonl(
    { type: "user", permissionMode: "auto" },
    { type: "permission-mode", permissionMode: "auto" },
    { type: "assistant", message: {} },
    { type: "permission-mode", permissionMode: "default" },
  );
  assert.equal(readPermissionMode(text), "default");
  assert.equal(readPermissionMode(jsonl({ type: "permission-mode", permissionMode: "auto" })), "auto");
  assert.equal(readPermissionMode(jsonl({ type: "summary", permissionMode: "auto" })), undefined);
});
test("readPermissionModeFile: reads a fixture, nothing for a missing file", async () => {
  const dir = mkdtempSync(join(tmpdir(), "specd-"));
  const f = join(dir, "s.jsonl");
  writeFileSync(f, jsonl({ type: "user", permissionMode: "default" }, { type: "user", permissionMode: "auto" }));
  assert.equal(await readPermissionModeFile(f, readFile), "auto");
  assert.equal(await readPermissionModeFile(join(dir, "none.jsonl"), readFile), undefined);
});

test("planRetry: only uncreated items and created-but-unstarted ones", () => {
  const items = [{ id: "t1", deps: [] }, { id: "t2", deps: ["t1"] }, { id: "t3", deps: ["t2"] }, { id: "c1", deps: ["t3"] }];
  const r = planRetry(items, { t1: "A-1", t2: "A-2" }, ["t1"]);
  assert.deepEqual(r.toAdd.map((i) => i.id), ["t3", "c1"]);
  assert.deepEqual(r.toStart.map((i) => i.id), ["t2", "t3", "c1"]);
  const fresh = planRetry(items, {}, []);
  assert.equal(fresh.toAdd.length, 4);
  const done = planRetry(items, { t1: "A-1", t2: "A-2", t3: "A-3", c1: "A-4" }, ["t1", "t2", "t3", "c1"]);
  assert.deepEqual(done, { toAdd: [], toStart: [] });
});
