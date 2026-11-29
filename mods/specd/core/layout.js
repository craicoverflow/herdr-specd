// The one fixed file layout. Pure: names in, paths out; no herdr, gpui or fs imports.
//   specs/<name>-spec.md, plans/<name>-plan.md, plans/<name>-tasks.md
// <name> is <JIRA-ID>-<brief-description>, or just <brief-description> when there is no Jira ID.

const SPEC_FILE = /^(.+)-spec\.md$/;
// A leading Jira key (letters and digits, then -number) that is followed by a dash or ends the name.
const JIRA = /^([A-Z][A-Z0-9]*-\d+)(?=-|$)/;

/** The spec name of a folder-relative path or file name: "specs/HS2-18-guides-spec.md" -> "HS2-18-guides"; null for any other file. */
export function specName(file) {
  const base = String(file).split("/").pop();
  return SPEC_FILE.exec(base)?.[1] ?? null;
}

/** The Jira ID a name starts with, or null. */
export const jiraOf = (name) => JIRA.exec(String(name))?.[1] ?? null;

/** Where a spec's three files are, relative to the folder. */
export const layoutPaths = (name) => ({
  spec: `specs/${name}-spec.md`,
  plan: `plans/${name}-plan.md`,
  tasks: `plans/${name}-tasks.md`,
});

/** The names among a directory listing of specs/: every `*-spec.md`, and no other file. */
export const specNames = (files) => files.map(specName).filter(Boolean).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

/**
 * The Obsidian frontmatter at the top of a document: { data, body, offset }. `data` has the plain
 * `key: value` lines (quotes dropped; list items and nested keys are ignored); `body` is the text
 * after the closing `---`; `offset` is its start in the original text. No frontmatter: data {}, body = text.
 */
export function parseFrontmatter(text) {
  const src = typeof text === "string" ? text : "";
  const m = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(src);
  if (!m) return { data: {}, body: src, offset: 0 };
  const data = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = /^([A-Za-z][\w-]*):[ \t]*(.*?)[ \t]*$/.exec(line);
    if (!kv) continue;
    let v = kv[2];
    const q = /^(["'])(.*)\1$/.exec(v);
    if (q) v = q[2];
    data[kv[1]] = v;
  }
  return { data, body: src.slice(m[0].length), offset: m[0].length };
}
