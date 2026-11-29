// Where specd opens, and the hand-off from a tab copy to the panel copy (pure).
// In a layout with a `specd` block in its `panel-body` stack (the `specd` layout) specd lives in the
// right panel; elsewhere a palette command opens a tab.
// A hidden panel child doesn't run, so a tab copy writes a request to the shared store and the
// panel copy takes it when it starts or on its poll.

export const REQUEST_TTL_MS = 10000;

const findNode = (node, id) => {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = findNode(child, id);
    if (found) return found;
  }
  return null;
};

/** True when the layout tree (as `layout()` returns it) has a `specd` block in its `panel-body` stack. */
export const hasSpecdPanel = (tree) => !!findNode(tree, "panel-body")?.children?.some((c) => c?.id === "specd");

/** "panel" in a layout with the specd block, otherwise "tab". */
export const placeFor = (tree) => (hasSpecdPanel(tree) ? "panel" : "tab");

/** True for the copy `mod.open` starts as an overlay (the `specd: Open` entry): it has an `overlay` id and none of the other props. */
export const isLauncher = (props) => !!props?.overlay && !props.diagram && !props.tab && !props.new;

/**
 * The Herdr commands `specd: Open` runs, in order. A palette entry runs one command, so it opens this mod
 * as an overlay (`mod.open`) and that copy runs these: select the specd block and show the panel
 * (no tab) when the layout has it, else open a tab as before.
 */
export const openCommands = (tree) =>
  hasSpecdPanel(tree)
    ? [["layout.select", { stack: "panel-body", child: "specd" }], ["layout.show", { id: "panel" }]]
    : [["tab.new", { mod: "specd", name: "specd", focus: true, props: { tab: true } }]];

/** True for a copy a palette command opened as a tab: the two entries pass `tab` or `new`. The panel copy has no props. */
export const isTabCopy = (props) => !!(props?.tab || props?.new);

/** Which palette command opened this copy, from its props. */
export const commandOf = (props) => (props?.new ? "new" : "open");

export const requestFor = (cmd, props, at) => ({ cmd, props: props ?? {}, at });

/** The request to act on, or null: none, malformed, already taken (at <= lastAt) or older than 10 s. */
export function takeRequest(shared, lastAt, now) {
  const r = shared;
  if (!r || typeof r !== "object" || typeof r.at !== "number" || !["open", "new"].includes(r.cmd)) return null;
  if (r.at <= (lastAt ?? 0) || now - r.at > REQUEST_TTL_MS) return null;
  return r;
}

/** The tab this copy is shown in when it is a tab copy (that tab holds a specd pane), else null (the panel copy). */
export function tabHost(panes, tab, mod = "specd") {
  return tab && panes.some((p) => p.tab === tab && p.mod === mod) ? tab : null;
}

/** The folder the panel shows: the `folder` prop, else the focused terminal's cwd, else its space's folder, else null. */
export const folderFor = ({ prop, focused, spaces } = {}) =>
  prop ?? focused?.cwd ?? (spaces ?? []).find((s) => s.id === focused?.space)?.folder ?? null;
