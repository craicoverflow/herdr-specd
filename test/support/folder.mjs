// Helpers for the headless tests: a temp home for the stand-ins, spec folders with git repos, the
// fake herdr-task's tasks and a fake model. Import ./register.mjs first.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execSync } from "node:child_process";

const ROOT = new URL("../..", import.meta.url).pathname;

/** A temp home with an empty task DB. Call before importing the mod. */
export function setup() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "specd-test-"));
  process.env.SPECD_TEST_HOME = home;
  process.env.SPECD_TEST_TASKDB = `${home}/tasks.json`;
  return home;
}

/** A spec folder: `files` ({ path: text }) and/or a copy of `from` (repo-relative), with a git repo at each of `repos`. */
export function folder(name, { files = {}, from, repos = ["."] } = {}) {
  const dir = path.join(process.env.SPECD_TEST_HOME, name);
  if (from) fs.cpSync(path.join(ROOT, from), dir, { recursive: true });
  for (const [p, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, p)), { recursive: true });
    fs.writeFileSync(path.join(dir, p), text);
  }
  for (const r of repos) {
    fs.mkdirSync(path.join(dir, r), { recursive: true });
    execSync("git init -q", { cwd: path.join(dir, r) });
  }
  return dir;
}

/** The fake herdr-task's tasks; `clearTasks()` empties them. */
export const tasks = () => { try { return JSON.parse(fs.readFileSync(process.env.SPECD_TEST_TASKDB, "utf8")).tasks; } catch { return []; } };
export const clearTasks = () => fs.rmSync(process.env.SPECD_TEST_TASKDB, { force: true });

/** A model that answers `answer` (a list, or a function of the prompt returning { ok, json | error }); counts calls, keeps prompts. */
export function fakeLlm(answer) {
  const f = async ({ prompt }) => {
    f.calls++;
    f.prompts.push(prompt);
    return typeof answer === "function" ? answer(prompt) : { ok: true, json: { items: answer } };
  };
  f.calls = 0;
  f.prompts = [];
  f.last = () => f.prompts.at(-1) ?? "";
  return f;
}

/** One decomposed item. */
export const item = (id, title, deps = [], extra = {}) =>
  ({ id, title, kind: "task", repo: ".", deps, done: false, source: { file: "plans/streaks-plan.md", startLine: 1, endLine: 3 }, ...extra });

const front = (type, name, extra = "") => `---\ntype: ${type}\njira:\ntitle: ${name}\nstatus: draft\ncreated: 2026-11-29\n${extra}---\n\n`;

/** A small spec with its plan and tasks, in the layout: specs/<name>-spec.md, plans/<name>-plan.md, plans/<name>-tasks.md. */
export const NATIVE = {
  "specs/streaks-spec.md": front("spec", "Streaks", 'plan: "[[streaks-plan]]"\ntasks: "[[streaks-tasks]]"\n') + "# Spec: Streaks\n\nShow each habit's current and longest streak.\n",
  "plans/streaks-plan.md": front("plan", "Streaks, plan", 'spec: "[[streaks-spec]]"\n') + "# Implementation Plan: Streaks\n\n## Task 1: Streak list\n\nPrint every habit's streak.\n\n## Task 2: Done stamps the date\n\n## Task 3: Warn on a second done\n\nDepends on Task 2.\n",
  "plans/streaks-tasks.md": front("tasks", "Streaks, tasks") + "# Tasks\n\n- [ ] Task 1: Streak list\n- [ ] Task 2: Done stamps the date\n- [ ] Task 3: Warn on a second done\n",
};

/** A small ticket: a spec named for its Jira ID, with no plan. Its record's ID is the whole name. */
export const TICKET_ID = "PROJ-123-export-csv";
export const TICKET = { [`specs/${TICKET_ID}-spec.md`]: "# PROJ-123: Export the monthly report as CSV\n\nAdd a CSV download next to the PDF one.\n" };
