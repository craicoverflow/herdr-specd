// Dependency order, prompts and herdr-task argv. Pure: no herdr, gpui or fs
// imports (the transcript file reader takes readFile as a parameter).
import { fillPrompt } from "./flow.js";
import { checkpointInstructions } from "./instructions.js";
import { sourceBlock } from "./manifest.js";


/** Heading texts of a markdown plan (ATX headings, outside nothing fancy). */
function headings(planText) {
  const out = [];
  planText.split("\n").forEach((line, i) => {
    const m = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
    if (m) out.push({ level: m[1].length, text: m[2], line: i });
  });
  return out;
}

/** A heading's section: the heading line down to the next heading of the same or higher level. */
export function extractSection(planText, heading) {
  const lines = planText.split("\n");
  const hs = headings(planText);
  const at = hs.findIndex((h) => h.text === heading.trim());
  if (at < 0) return null;
  const next = hs.slice(at + 1).find((h) => h.level <= hs[at].level);
  return lines.slice(hs[at].line, next ? next.line : lines.length).join("\n").trimEnd();
}

export function findCycle(items) {
  const byId = new Map(items.map((i) => [i.id, i]));
  const state = new Map(); // id -> 1 visiting, 2 done
  const stack = [];
  const visit = (id) => {
    state.set(id, 1); stack.push(id);
    for (const d of byId.get(id).deps) {
      if (!byId.has(d)) continue;
      if (state.get(d) === 1) return [...stack.slice(stack.indexOf(d)), d];
      if (!state.has(d)) { const c = visit(d); if (c) return c; }
    }
    stack.pop(); state.set(id, 2);
    return null;
  };
  for (const i of items) if (!state.has(i.id)) { const c = visit(i.id); if (c) return c; }
  return null;
}

/** Dependencies first; otherwise the file's order. Throws on a cycle. */
export function orderItems(items) {
  const byId = new Map(items.map((i) => [i.id, i]));
  const out = [];
  const done = new Set();
  const visiting = new Set();
  const visit = (i) => {
    if (done.has(i.id)) return;
    if (visiting.has(i.id)) throw new Error(`dependency cycle through ${i.id}`);
    visiting.add(i.id);
    for (const d of i.deps ?? []) if (byId.has(d)) visit(byId.get(d));
    visiting.delete(i.id);
    done.add(i.id);
    out.push(i);
  };
  items.forEach(visit);
  return out;
}

/** The prompt file text for one item. */
export function buildPrompt(item, { specPath, planPath, planText, docs }) {
  const block = item.source && docs?.[item.source.file] != null ? sourceBlock(docs[item.source.file], item.source) : null;
  const notes = item.notes ? `\n\nNotes: ${item.notes}` : "";
  if (item.kind === "checkpoint") {
    const head = checkpointInstructions({ specPath, planPath, title: item.title, checks: item.checks });
    return block ? `${head}\n\n---\n\n${block}\n${notes}` : head;
  }
  if (item.source) {
    const head = fillPrompt("build", { specPath, planPath, section: item.title, source: item.source });
    return `${head}\n\n---\n\n${block ?? ""}\n${notes}`;
  }
  const head = fillPrompt("build", { specPath, planPath, section: item.section });
  const body = extractSection(planText, item.section);
  return body === null ? head : `${head}\n\n---\n\n${body}\n`;
}

/** `herdr-task add` argv. `after` holds refs that `add` returned, never ids from the list. */
export function addArgv(item, { id, folder, agent, model, effort, promptFile, after = [], finishNotes }) {
  const argv = ["herdr-task", "add", `${id} · ${item.title}`, "--json", "--folder", folder, "--worktree",
    "--agent", agent, "--model", model];
  if (effort) argv.push("--effort", effort);
  argv.push("--prompt-file", promptFile);
  if (after.length) argv.push("--after", after.join(","));
  if (finishNotes) argv.push("--finish-notes", finishNotes);
  return argv;
}

/** `herdr-task start` argv. Only a parent in auto mode passes its mode on, and only `auto`. */
export function startArgv(ref, { folder, parentMode, workerArgv }) {
  const argv = ["herdr-task", "start", ref, "--folder", folder];
  if (parentMode === "auto" && Array.isArray(workerArgv)) {
    argv.push("--argv", JSON.stringify([...workerArgv, "--permission-mode", "auto"]));
  }
  return argv;
}

/**
 * The session's current mode: the latest `permissionMode` in a Claude transcript (.jsonl text), from
 * a user entry or a "permission-mode" entry (Claude Code 2.1.x writes the latter, also on a mode
 * switch with no user message).
 */
export function readPermissionMode(text) {
  let mode;
  for (const line of String(text).split("\n")) {
    if (!line.trim()) continue;
    let e;
    try { e = JSON.parse(line); } catch { continue; }
    if ((e?.type === "user" || e?.type === "permission-mode") && typeof e.permissionMode === "string") mode = e.permissionMode;
  }
  return mode;
}

/** As readPermissionMode, from a file; undefined when it can't be read. */
export async function readPermissionModeFile(path, readFile) {
  try { return readPermissionMode(await readFile(path, "utf8")); } catch { return undefined; }
}

/**
 * What a re-run must do after a partial dispatch. `created` maps item id -> ref, `started` lists
 * item ids already started. toAdd: items with no ref. toStart: those plus created-but-unstarted.
 */
export function planRetry(items, created, started = []) {
  const ordered = orderItems(items);
  const startedSet = new Set(started);
  const toAdd = ordered.filter((i) => !created[i.id]);
  const toStart = ordered.filter((i) => !created[i.id] || !startedSet.has(i.id));
  return { toAdd, toStart };
}
