// Phase agents: start one in a tab, find its terminal, check an owner still exists, send to it.
// Effects live here; the logic is in core/. Call from handlers and tasks, never from render().
import { randomUUID } from "crypto";
import { run, panes, spaces, focused, terminals, hc, readTextFile, writeTextFile } from "herdr";
import { withFolderInstructions, resolveInstructions, folderInstructions } from "../core/agents.js";
import { pending, INSTRUCTED } from "../core/coordinator.js";
import { userInstructions } from "./settings.js";
import { resolveModels, agentArgv } from "../core/flow.js";
import { findNewTerminal } from "../core/submit.js";
import { agentChoices } from "../core/owner.js";
import { assistantFor } from "../core/newspec.js";

const tabs = () => spaces().flatMap((s) => s.tabs);

async function readJson(path) {
  try {
    const text = await readTextFile(path);
    return text == null ? null : JSON.parse(text);
  } catch {
    return null;
  }
}

/** The model and effort for each phase of a spec (spec state > folder config > defaults). */
export async function modelsFor(folder, state) {
  return resolveModels(await readJson(`${folder}/.specd/config.json`), state);
}

/** The folder's .specd/config.json, or null. */
export const folderConfig = (folder) => readJson(`${folder}/.specd/config.json`);

/** The folder's .specd/config.json as text, or null when there is none. */
export async function folderConfigText(folder) {
  return (await readTextFile(`${folder}/.specd/config.json`)) ?? null;
}

/**
 * Set (a string) or remove (undefined) one role's instructions in the folder's config.json, keeping
 * every other key. `expected` is the text the page last read (null: no file); when the file has
 * changed since, nothing is written. Resolves to the text now on disk.
 */
export async function saveFolderInstructions(folder, role, value, expected) {
  const path = `${folder}/.specd/config.json`;
  const current = await folderConfigText(folder);
  if (expected !== undefined && expected !== current) throw new Error(".specd/config.json changed on disk since this page read it. Close and reopen Settings to see the new text.");
  const next = withFolderInstructions(current, role, value);
  await writeTextFile(path, next, current);
  return next;
}

/** Is this terminal still there: live in `terminals()` (an Assistant may have no pane) or shown in a pane? */
export const terminalAlive = (address) => Boolean(address)
  && (terminals().some((k) => k.address === address && k.state === "live") || panes().some((p) => p.terminal === address));

/** Does this owner's terminal still exist? */
export const ownerAlive = (owner) => terminalAlive(owner?.terminal);

/** The spec's space's Assistant (see core/newspec.js assistantFor), from Herdr's live terminals. */
export const findAssistant = (folder) => assistantFor({ terminals: terminals(), spaces: spaces(), folder, focused: focused() });

/** Show an Assistant: its space, its tab, then its terminal. */
export function openAssistant({ terminal, space, tab }) {
  if (space) run("space.select", { id: space });
  if (tab) run("tab.select", { id: tab });
  run("pane.focus", { terminal });
}

/**
 * Live agent terminals the person can claim as an owner, the spec's space (the one whose folder is
 * `folder`, else the focused pane's) first. `skip`: a terminal to leave out; `owner`: the live
 * recorded owner's terminal, preselected.
 */
export const liveAgents = ({ skip, owner, folder } = {}) =>
  agentChoices({ panes: panes(), spaces: spaces(), folder, focused: focused(), skip, owner });

/**
 * Open a tab named `name` running the phase's agent with `message` as its first message. Resolves
 * to { terminal, tab, session, at } (what the owner record needs) once the terminal shows up.
 */
export async function startAgent(cx, { folder, model, name, message }) {
  const session = randomUUID();
  const before = new Set(panes().map((p) => p.terminal).filter(Boolean));
  run("tab.new", { name, folder, argv: agentArgv({ ...model, session }), task: message, focus: false });
  for (let i = 0; i < 50; i++) {
    await cx.sleep(200);
    const found = findNewTerminal({ tabs: tabs(), panes: panes(), name, before });
    if (found) return { ...found, session, at: Date.now() };
  }
  throw new Error(`Opened the ${name} tab, but couldn't find its terminal.`);
}

/** Send one message to a terminal: pasted whole, then enter. */
export async function sendMessage(terminal, text) {
  const r = await hc(["send", terminal, text]);
  if (r.code !== 0) throw new Error(`Couldn't send to ${terminal}: ${(r.stderr || r.stdout).trim() || `hc exited ${r.code}`}`);
}

// Terminals told this session. The label is the lasting record; this covers the moment between
// the send and the label, and a label that failed, so one coordinator is never told twice.
const told = new Set();
export const forgetInstructed = () => told.clear();

/**
 * Give every live coordinator that hasn't had them the coordinator instructions that apply to its
 * folder (the folder's override, else the user's default), then label it `specd.instructed` so it is
 * told once: an edit doesn't resend, a restarted coordinator (a new terminal) is told again. No
 * instructions: no hc call. A failed send is tried again on the next call. Resolves to how many were sent.
 */
export async function instructCoordinators(send = sendMessage) {
  const all = terminals().filter((k) => !told.has(k.address));
  const waiting = pending(all, () => "-");
  if (!waiting.length) return 0;
  const configs = new Map();
  for (const { folder } of waiting) if (folder && !configs.has(folder)) configs.set(folder, await folderConfig(folder));
  const user = userInstructions("coordinator");
  const todo = pending(all, (folder) => resolveInstructions({ user, folder: folderInstructions(configs.get(folder), "coordinator") }).text);
  let n = 0;
  for (const { address, text } of todo) {
    if (told.has(address)) continue;
    try {
      await send(address, text);
    } catch {
      continue;
    }
    told.add(address);
    n += 1;
    await hc(["label", address, `${INSTRUCTED}=1`]);
  }
  return n;
}
