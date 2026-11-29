// Reading specs from a folder: specs/<name>-spec.md, with plans/<name>-plan.md and plans/<name>-tasks.md
// found by name. The workflow record (phase, rounds, comments) is .specd/specs/<name>/state.json.
// Effects live here; the logic is in core/.
import * as fs from "fs/promises";
import { readTextFile, writeTextFile } from "herdr";
import { parseState, prepareWrite, currentDocPath, shownDocPath, recordFor } from "../core/state.js";
import { summarize, sortSummaries } from "../core/summary.js";
import { specNames, layoutPaths } from "../core/layout.js";
import { roundDir, baseName, reviewRecord } from "../core/submit.js";

const join = (folder, rel) => (rel.startsWith("/") ? rel : `${folder.replace(/\/$/, "")}/${rel}`);

export const specsDir = (folder) => `${folder}/.specd/specs`;

async function read(path) {
  try {
    return (await readTextFile(path)) ?? null;
  } catch {
    return null;
  }
}

async function list(dir) {
  try {
    return (await fs.exists(dir)) ? await fs.readdir(dir) : [];
  } catch {
    return [];
  }
}

/** The names of the specs in the folder: every specs/*-spec.md, and every record a spec was started with. */
async function allNames(folder) {
  const files = specNames(await list(`${folder}/specs`));
  return [...new Set([...files, ...(await list(specsDir(folder)))])].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

/** The spec's state: its record, else one made from its files (null when there is neither). Throws on a broken record. */
async function stateOf(folder, name) {
  const text = await read(`${specsDir(folder)}/${name}/state.json`);
  if (text != null) return parseState(text);
  const paths = layoutPaths(name);
  if ((await read(join(folder, paths.spec))) == null) return null;
  return recordFor({ id: name, paths, hasPlan: (await read(join(folder, paths.plan))) != null });
}

/** Every specs/*-spec.md in the folder, and a new spec still being written: { summaries, errors }. A broken state.json is an error row, not a crash. */
export async function loadSpecs(folder) {
  const rows = [];
  const errors = [];
  const files = new Set(specNames(await list(`${folder}/specs`)));
  for (const name of await allNames(folder)) {
    try {
      const state = await stateOf(folder, name);
      if (!state) continue;
      // A record with no spec file is listed only while its spec is still being written (New spec).
      if (!files.has(name) && !(state.phase === "spec" && state.status === "drafting")) continue;
      const docPath = currentDocPath(state) ?? state.paths?.spec;
      const docText = docPath ? await read(join(folder, docPath)) : null;
      const specText = state.paths?.spec === docPath ? docText : await read(join(folder, state.paths.spec));
      const tasksText = await read(`${folder}/${state.paths?.tasks ?? layoutPaths(name).tasks}`); // the Tasks column: lines of the tasks file
      rows.push({ ...summarize(state, { docText: specText, tasksText }), dir: name, specPath: state.paths?.spec ?? null });
    } catch (e) {
      errors.push({ id: name, message: String(e?.message ?? e) });
    }
  }
  return { summaries: sortSummaries(rows), errors };
}

/** The shown spec: its state and the text of the phase document (null when the file is missing). */
export async function loadSpec(folder, id) {
  const state = await stateOf(folder, id);
  if (!state) throw new Error(`No spec ${id} in this folder.`);
  const path = shownDocPath(folder, state);
  return { state, path, doc: path ? await read(path) : null };
}

/** Save a spec's state.json. Refuses (throws) when the file changed on disk since it was read here. */
export async function saveState(folder, state) {
  const path = `${specsDir(folder)}/${state.id}/state.json`;
  const existing = await read(path);
  await writeTextFile(path, prepareWrite(state, existing), existing);
}

/** IDs already taken in the folder: every spec file and every record, readable or not. */
export const usedIds = allNames;

/** S1: write a new spec's state.json (refused when the ID is taken); returns nothing. */
export async function createState(folder, state) {
  if ((await usedIds(folder)).includes(state.id)) {
    throw Object.assign(new Error(`A spec with ID ${state.id} already exists in this folder.`), { code: "used", id: state.id });
  }
  await writeTextFile(`${specsDir(folder)}/${state.id}/state.json`, prepareWrite(state, null), null);
}

async function writeFresh(path, text) {
  await writeTextFile(path, text, await read(path)); // a retry after a half-finished Submit replaces what it left
}

/**
 * S4: keep a round: the reviewed document and review.json under .specd/specs/<ID>/rounds/<n>/.
 * `state` is the state before Submit (its phase, round and file); returns the round's folder.
 */
export async function saveRound(folder, state, { doc, comments, file }) {
  const dir = `${specsDir(folder)}/${state.id}/rounds/${roundDir(state.phase, state.round)}`;
  // No fs.mkdir: outside ~/.config/herdr-app, fs/promises writes never settle (e2e 2026-11-26).
  // writeTextFile creates the missing folders itself.
  await writeFresh(`${dir}/${baseName(file)}`, doc);
  const record = reviewRecord({ id: state.id, phase: state.phase, round: state.round, file, comments, at: Date.now() });
  await writeFresh(`${dir}/review.json`, JSON.stringify(record, null, 2) + "\n");
  return dir;
}

/** The document text kept at the last Submit (round n-1), or null when there was none. */
export async function submittedDoc(folder, state) {
  if (state.round <= 1) return null;
  const file = currentDocPath(state);
  if (!file) return null;
  return read(`${specsDir(folder)}/${state.id}/rounds/${roundDir(state.phase, state.round - 1)}/${baseName(file)}`);
}

/** Last round's kept document and comments ({ doc, comments }), or null when there was none. */
export async function lastRound(folder, state) {
  const doc = await submittedDoc(folder, state);
  if (doc == null) return null;
  let comments = [];
  try {
    comments = JSON.parse((await read(`${specsDir(folder)}/${state.id}/rounds/${roundDir(state.phase, state.round - 1)}/review.json`)) ?? "{}").comments ?? [];
  } catch {
    // an unreadable review.json: still show the section marks
  }
  return { doc, comments };
}
