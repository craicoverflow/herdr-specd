// S1: a new spec. Pure: the state to save, the agent's model and the first message.
import { createSpec, documentReady, approve } from "./state.js";
import { layoutPaths } from "./layout.js";
import { resolveModels, fillPrompt } from "./flow.js";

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
 * S6: approve the spec. The state to save (Plan, drafting), the plan agent's model and the first
 * message. Throws a message fit to show while comments are pending or the spec isn't in review.
 */
export function planApproval({ state, config }) {
  const next = approve(state);
  if (next.phase !== "plan") throw new Error("Only a spec in review is approved here.");
  const chosen = resolveModels(config, next);
  const { spec, plan, tasks } = next.paths;
  const message = fillPrompt("plan", { id: state.id, brief: state.brief, specPath: spec, planPath: plan, tasksPath: tasks });
  return { state: next, model: chosen.plan, message };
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
