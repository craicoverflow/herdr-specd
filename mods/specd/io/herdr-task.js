// herdr-task and the files dispatch needs. Effects live here; the logic is in core/dispatch.js.
// Call from handlers and tasks, never from render().
import * as fs from "fs/promises";
import { exec, home, readTextFile, writeTextFile } from "herdr";
import { readPermissionModeFile } from "../core/tasks.js";
import { parseWorkerModel } from "../core/worker.js";
import { parseTasksFile } from "../core/tasksfile.js";
import { layoutPaths } from "../core/layout.js";
import { claudeSessionFile, parseAddResult } from "../core/dispatch.js";

const TIMEOUT = 60000;
let found = null;

// The herdr-task to run: the first on PATH (through a shell, so the user's PATH applies), else ~/.local/bin.
async function taskBin() {
  if (found) return found;
  try {
    const r = await exec("/bin/sh", ["-c", "command -v herdr-task"], { timeout: 10000 });
    const p = r.code === 0 ? r.stdout.trim().split("\n")[0] : "";
    if (p) return (found = p);
  } catch { /* fall through */ }
  return (found = `${home()}/.local/bin/herdr-task`);
}

/** Run a `herdr-task ...` argv (the first entry is the name) with no shell. Returns stdout; throws a message fit to show. */
export async function runTask(argv) {
  const r = await exec(await taskBin(), argv.slice(1), { timeout: TIMEOUT });
  if (r.code !== 0) throw new Error(`${argv.slice(0, 3).join(" ")} failed: ${(r.stderr || r.stdout).trim() || `exit ${r.code}`}`);
  return r.stdout;
}

/** Shepherdr's worker model, or null when herdr-task is missing, fails or prints something else. */
export async function workerModel() {
  try { return parseWorkerModel(await runTask(["herdr-task", "config", "--json"])); } catch { return null; }
}

export const addTask = async (argv) => parseAddResult(await runTask(argv));
export const startTask = async (argv) => { await runTask(argv); };

async function read(path) {
  try { return (await readTextFile(path)) ?? null; } catch { return null; }
}

/** Write a prompt file (replacing what an earlier try left). */
export async function writePromptFile(path, text) {
  // No fs.mkdir: outside ~/.config/herdr-app, fs/promises writes never settle (e2e 2026-11-26),
  // which hung Confirm. writeTextFile creates the missing folders itself.
  await writeTextFile(path, text, await read(path));
}

/** The plan agent's permission mode now, from its session transcript; undefined when unknown (a plan not started here). */
export async function parentMode(folder, state) {
  const session = state.owners?.plan?.session;
  if (!session) return undefined;
  return readPermissionModeFile(claudeSessionFile(home(), folder, session), (p, enc) => fs.readFile(p, enc));
}

/** Listed tasks of one repo folder (`herdr-task list --json`); null when it can't be listed. */
export async function listTasks(dir) {
  try { return JSON.parse(await runTask(["herdr-task", "list", "--json", "--folder", dir]))?.tasks ?? null; } catch { return null; }
}


/** The parsed lines of the spec's tasks file (plans/<name>-tasks.md in the spec folder); [] when there is none. */
export async function loadTaskLines(folder, name) {
  return parseTasksFile(await read(`${folder}/${layoutPaths(name).tasks}`));
}
