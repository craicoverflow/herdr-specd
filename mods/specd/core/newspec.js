// S1: a new spec. Pure: the state to save, the agent's model and the first message.
import { createSpec, documentReady, approve } from "./state.js";
import { layoutPaths } from "./layout.js";
import { resolveModels, fillPrompt } from "./flow.js";
import { planInstructions } from "./instructions.js";
import { terminalFolder } from "./coordinator.js";
import { OTHER_SPACES } from "./owner.js";

/** `models` is the dialog's choice ({spec?}); `config` is .specd/config.json. Throws a message fit to show; `code: "used"` for a taken ID. */
export function planNewSpec({ id, brief, existingIds, models, config }) {
  id = id?.trim();
  if ((existingIds ?? []).includes(id)) {
    throw Object.assign(new Error(`A spec with ID ${id} already exists in this folder.`), { code: "used", id });
  }
  const paths = layoutPaths(id);
  const chosen = resolveModels(config, { models });
  const state = createSpec({ id, brief, paths, models: models?.spec ? { spec: models.spec } : {}, existingIds });
  const message = fillPrompt("spec", { brief: state.brief, specPath: paths.spec, planPath: paths.plan, tasksPath: paths.tasks });
  return { state, model: chosen.spec, message };
}

/**
 * The new state when a drafting spec's document has appeared, else null. `submitted` is the text
 * kept at the last Submit: the agent hasn't revised until the document differs from it.
 */
export function autoReview(state, doc, submitted = null) {
  if (state.status !== "drafting" || doc == null || !doc.trim()) return null;
  if (submitted != null && doc === submitted) return null;
  return documentReady(state);
}

/**
 * S6: approve the spec. The state to save (Plan, drafting) and the message handing it to the space's
 * Assistant; specd starts no plan agent. Throws a message fit to show while comments are pending or
 * the spec isn't in review.
 */
export function planApproval({ state }) {
  const next = approve(state);
  if (next.phase !== "plan") throw new Error("Only a spec in review is approved here.");
  return { state: next, message: handoffMessage(next.paths) };
}

/** What the Assistant is told on Approve spec: run specd-plan for the spec, then coordinate the rest. */
export function handoffMessage({ spec, plan, tasks }) {
  return `The spec ${spec} is approved. Run the specd-plan skill for it, then coordinate the rest of the work.\n${planInstructions({ specPath: spec, planPath: plan, tasksPath: tasks })}`;
}

const trimSlash = (f) => (f ?? "").replace(/\/+$/, "");
const spaceOf = (k) => k.labels?.["herdr.space"] ?? k.labels?.["herdr.coordinator.space"] ?? null;

/**
 * The spec's space's Assistant (a live `herdr.role=coordinator` terminal, as instructCoordinators
 * finds them). The space is the one whose folder is `folder`, else the `focused` one; an Assistant
 * belongs to the space its `herdr.space` label names (no label: the space whose folder it works in).
 * -> { kind: "one" | "several" | "none", space: "<name>", target: row | null, choices: [row] }, the
 * spec's space's Assistants first. A row has the picker's shape ({ terminal, tab, label, where, group,
 * other, selected }) plus { space, spaceName }; one in another space is `other` (asked before sending).
 */
export function assistantFor({ terminals, spaces, folder, focused }) {
  const want = trimSlash(folder);
  let homes = want ? (spaces ?? []).filter((s) => trimSlash(s.folder) === want) : [];
  if (!homes.length && focused?.space) homes = (spaces ?? []).filter((s) => s.id === focused.space);
  const home = new Set(homes.map((s) => s.id));
  const homeName = homes[0]?.name ?? "";
  const byId = new Map((spaces ?? []).map((s) => [s.id, s]));
  const live = (terminals ?? []).filter((k) => k?.state === "live" && k.labels?.["herdr.role"] === "coordinator");
  const mineOf = (k) => (spaceOf(k) ? home.has(spaceOf(k)) : trimSlash(terminalFolder(k)) === want);
  const row = (k) => {
    const mine = mineOf(k);
    const sp = byId.get(spaceOf(k));
    const spaceName = sp?.name ?? (mine ? homeName : "");
    const where = spaceName ? `${spaceName} Assistant` : `Assistant ${k.address}`;
    return { terminal: k.address, tab: k.labels?.["herdr.tab"], space: spaceOf(k), spaceName, label: where, where,
      group: mine ? homeName || "This space" : OTHER_SPACES, other: !mine, selected: false };
  };
  const rows = live.map(row);
  const mine = rows.filter((r) => !r.other);
  const kind = mine.length === 1 ? "one" : mine.length ? "several" : "none";
  return { kind, space: homeName, target: kind === "one" ? mine[0] : null, choices: [...mine, ...rows.filter((r) => r.other)] };
}

/**
 * What the pane shows while the plan isn't there yet (plan, drafting), else null. `alive`: the plan
 * owner's terminal is still there. -> { title, status, gone, canOpen, canSend, manual } where
 * `manual` is the do-it-yourself route, shown when nobody live has it.
 */
export function waitingFor({ state, alive }) {
  if (state?.phase !== "plan" || state.status !== "drafting") return null;
  const { spec, plan } = state.paths ?? {};
  const manual = `Or plan it yourself: ask an agent in this folder to run the specd-plan skill for ${spec}, saving the plan to ${plan}.`;
  const owner = state.owners?.plan;
  if (!owner?.terminal) return { title: "No Assistant took this spec yet", status: "Nobody is planning it", gone: true, canOpen: false, canSend: true, manual };
  const to = typeof owner.assistant === "string" ? `${owner.assistant ? `${owner.assistant} ` : ""}Assistant` : `terminal ${owner.terminal}`;
  return { title: `Handed to ${to} to run specd-plan`, status: alive ? "Still there" : "Gone: its terminal is closed",
    gone: !alive, canOpen: Boolean(alive), canSend: true, manual: alive ? null : manual };
}

/** What the plan agent is told when its plan is approved: it, not the mod, creates the tasks. */
export const PLAN_APPROVED_MESSAGE = "The plan is approved. Create and start the Herdr tasks now, following the specd-plan skill's step for creating Herdr tasks. Re-read model, effort and repo for every task from the tasks file.";

/**
 * Approve plan: the state to save (build), the plan agent's model (for a new one when the owner is
 * gone) and the message. Throws a message fit to show unless a plan is in review with nothing pending.
 */
export function planDispatchApproval({ state, config }) {
  if (state.phase !== "plan") throw new Error("Only a plan in review is approved here.");
  const next = approve(state);
  return { state: next, model: resolveModels(config, next).plan, message: PLAN_APPROVED_MESSAGE };
}

/** Why Approve is off, or null when it's on. */
export function approveBlock(state) {
  if (state.phase !== "spec" && state.phase !== "plan") return `The ${state.phase} phase is already approved.`;
  if (state.status !== "review") return `The ${state.phase === "plan" ? "plan" : "spec"} is ${state.status}: approve it once it's in review.`;
  if (state.pending.length > 0) {
    const n = state.pending.length;
    return `Submit or remove the ${n} pending comment${n === 1 ? "" : "s"} first.`;
  }
  return null;
}
