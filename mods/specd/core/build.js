// S9: the build status. Pure: no herdr, gpui or fs imports. io/herdr-task.js lists the tasks.

/** `repo` (relative to the spec folder, "." for the folder itself) as a normalised absolute path. */
export function resolveRepo(folder, repo) {
  const out = folder.split("/").filter(Boolean);
  for (const part of repo.split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") out.pop();
    else out.push(part);
  }
  return "/" + out.join("/");
}

const repoOf = (line) => line.repo ?? ".";

export const POLL_MS = 10000; // acceptance: states change within 15 s

/** Poll only while the window is presented, the spec is in build and the last poll has finished. */
export const shouldPoll = ({ visible, phase, busy }) => visible === true && phase === "build" && !busy;

/** The distinct repo folders of the tasks-file lines (a line with no repo is the spec folder). */
export const repoFolders = (lines, folder) => [...new Set(lines.map((l) => resolveRepo(folder, repoOf(l))))];

const STATES = { queued: "queued", running: "working", ready: "ready", done: "done" };
/** Shepherdr's state word for a listed task, as the pane shows it. */
export const taskState = (t) => STATES[t.state] ?? String(t.state ?? "unknown");

/** The PR link of a listed task, when Shepherdr gives one. */
export function prLink(t) {
  const v = t.pr_url ?? t.pr?.url ?? t.pr;
  return typeof v === "string" && v ? v : null;
}

/**
 * lines: the parsed tasks file (core/tasksfile.js). lists: repo folder -> listed tasks (null when
 * listing failed). A line with no ID is "not created". Status is Herdr's, never the file's.
 * Returns { groups: [{ repo, done, total, items }], done, total }.
 */
export function buildGroups({ lines, lists = {}, folder }) {
  const groups = new Map();
  for (const line of lines) {
    const repo = repoOf(line);
    const ref = line.id ?? null;
    const listed = ref ? lists[resolveRepo(folder, repo)]?.find((t) => t.ref === ref) : null;
    const row = {
      id: ref ?? (line.n != null ? `Task ${line.n}` : line.ref), title: line.ref.split("#").pop(), ref,
      state: !ref ? "not created" : listed ? taskState(listed) : "unknown",
      pr: listed ? prLink(listed) : null,
    };
    if (!groups.has(repo)) groups.set(repo, { repo, done: 0, total: 0, items: [] });
    const g = groups.get(repo);
    g.items.push(row);
    g.total++;
    if (row.state === "done") g.done++;
  }
  const all = [...groups.values()];
  return { groups: all, done: all.reduce((n, g) => n + g.done, 0), total: all.reduce((n, g) => n + g.total, 0) };
}
