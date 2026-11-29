// The workflow specd runs: the agent to start, each phase's model, effort and prompt. Pure.
// The prompts name the specd-* skills; the {specd.*} blocks add the paths and rules.
import { specInstructions, planInstructions } from "./instructions.js";

export const PHASES = ["spec", "plan"];

export const FLOW = {
  agent: { argv: ["claude", "--model", "{model}", "--effort", "{effort}", "--session-id", "{session}"] },
  phases: {
    spec: { model: "opus", effort: "high", prompt: "/specd-spec {brief}\n\n{specd.spec}" },
    plan: { model: "opus", effort: "high", prompt: "/specd-plan\n\n{specd.plan}" },
  },
};

// Precedence: spec state > folder config > `defaults`
// > FLOW. `models` entries are a model name or { model, effort }. `folder` is .specd/config.json.
export function resolveModels(folder, spec, defaults) {
  const out = {};
  for (const p of PHASES) {
    const base = FLOW.phases[p];
    let model = base.model, effort = base.effort;
    for (const layer of [defaults?.[p], folder?.models?.[p], spec?.models?.[p]]) {
      if (layer === undefined) continue;
      if (typeof layer === "string") model = layer;
      else { if (layer.model) model = layer.model; if (layer.effort) effort = layer.effort; }
    }
    out[p] = { model, effort };
  }
  return out;
}

export function agentArgv({ model, effort, session }) {
  const argv = [];
  for (const a of FLOW.agent.argv) {
    if (a === "{effort}") { if (effort) argv.push(effort); else argv.pop(); continue; } // drop "--effort" too
    if (a === "{session}") { if (session) argv.push(session); else argv.pop(); continue; }
    argv.push(a.replaceAll("{model}", model));
  }
  return argv;
}

// vars: { brief, specPath, planPath, tasksPath, section }. {brief} and {specd.*} are
// substituted in one pass so inserted text is never re-expanded.
export function fillPrompt(phase, vars) {
  const blocks = {
    "{brief}": () => vars.brief ?? "",
    "{specd.spec}": () => specInstructions(vars),
    "{specd.plan}": () => planInstructions(vars),
  };
  return FLOW.phases[phase].prompt.replace(/\{brief\}|\{specd\.(?:spec|plan)\}/g, (m) => blocks[m]());
}
