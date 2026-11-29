// Text of the {specd.*} blocks. Pure: paths in, strings out.

export function specInstructions({ specPath }) {
  return [
    "specd is this project's spec system (an external spec tool). Do not write SPEC.md at the repo root.",
    `Write the spec to exactly this path: ${specPath}`,
    "If a spec already exists elsewhere, write a delta spec at that path instead; do not edit the other file.",
  ].join("\n");
}

export function planInstructions({ specPath, planPath, tasksPath }) {
  return [
    `Plan the spec at ${specPath}.`,
    // the save line stays last; the plan agent creates the tasks only once Approve plan tells it to
    "Write the plan and the tasks file, and nothing else. Then stop. Don't create any Herdr tasks until you're told the plan is approved.",
    `Save the plan to ${planPath} and the task list to ${tasksPath}.`,
  ].join("\n");
}
