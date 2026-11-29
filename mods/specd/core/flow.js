// The workflow specd runs: the agent to start, each phase's model, effort and prompt. Pure.
// The prompts name the specd-* skills; the {specd.*} blocks add the paths and rules.
import { specInstructions, planInstructions, taskInstructions } from "./instructions.js";

export const PHASES = ["spec", "plan", "build"];

export const FLOW = {
  agent: { argv: ["claude", "--model", "{model}", "--effort", "{effort}", "--session-id", "{session}"] },
  phases: {
    spec: { model: "opus", effort: "high", prompt: "/specd-spec {brief}\n\n{specd.spec}" },
    plan: { model: "opus", effort: "high", prompt: "/specd-plan\n\n{specd.plan}" },
    build: {
      agent: "claude",
      model: "sonnet",
      effort: "medium",
      prompt: "Follow the specd-build skill.\n\n{specd.task}",
      review: { finishNotes: "Before running herdr-task ready, run the specd-review skill on your changes and fix any blockers." },
    },
  },
};

// Precedence: spec state > folder config > `defaults` (e.g. Shepherdr's worker model, { build: "x" })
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

const startsWithAutoOrAll = (s) => /^(auto|all)(\s|$)/i.test(s.trim());

// vars: { brief, specPath, planPath, tasksPath, section }. {brief} and {specd.*} are
// substituted in one pass so inserted text is never re-expanded.
export function fillPrompt(phase, vars) {
  const blocks = {
    "{brief}": () => vars.brief ?? "",
    "{specd.spec}": () => specInstructions(vars),
    "{specd.plan}": () => planInstructions(vars),
    "{specd.task}": () => taskInstructions(vars),
  };
  const out = FLOW.phases[phase].prompt.replace(/\{brief\}|\{specd\.(?:spec|plan|task)\}/g, (m) => blocks[m]());
  if (phase === "build") {
    // The text after a build slash command must never start with auto or all.
    const arg = out.replace(/^\/\S+\s*/, "");
    if (startsWithAutoOrAll(out) || startsWithAutoOrAll(arg)) throw new Error("build prompt must not start with auto or all");
  }
  return out;
}
