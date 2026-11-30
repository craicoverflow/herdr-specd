// herdr-task: list a repo's tasks. Effects live here.
// Call from handlers and tasks, never from render().
import { exec, home, readTextFile } from "herdr";
import { parseTasksFile } from "../core/tasksfile.js";
import { layoutPaths } from "../core/layout.js";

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

/** Is `herdr-task` (Shepherdr) installed: on PATH through the user's shell, or in ~/.local/bin. */
export async function taskAvailable() {
  try {
    const r = await exec("/bin/sh", ["-c", 'command -v herdr-task >/dev/null 2>&1 || [ -x "$HOME/.local/bin/herdr-task" ]'], { timeout: 10000 });
    return r.code === 0;
  } catch { return false; }
}

/** Run a `herdr-task ...` argv (the first entry is the name) with no shell. Returns stdout; throws a message fit to show. */
export async function runTask(argv) {
  const r = await exec(await taskBin(), argv.slice(1), { timeout: TIMEOUT });
  if (r.code !== 0) throw new Error(`${argv.slice(0, 3).join(" ")} failed: ${(r.stderr || r.stdout).trim() || `exit ${r.code}`}`);
  return r.stdout;
}

async function read(path) {
  try { return (await readTextFile(path)) ?? null; } catch { return null; }
}

/** Listed tasks of one repo folder (`herdr-task list --json`); null when it can't be listed. */
export async function listTasks(dir) {
  try { return JSON.parse(await runTask(["herdr-task", "list", "--json", "--folder", dir]))?.tasks ?? null; } catch { return null; }
}


/** The parsed lines of the spec's tasks file (plans/<name>-tasks.md in the spec folder); [] when there is none. */
export async function loadTaskLines(folder, name) {
  return parseTasksFile(await read(`${folder}/${layoutPaths(name).tasks}`));
}
