// Test-only: the state a spec with no plan phase has (the manifest tests need these shapes until the manifest goes).
export function skipPlan(s, { asPlan }) {
  const next = { ...s, skipped: asPlan ? "spec" : "single", phase: "build", status: "approved", round: 1 };
  next.paths = asPlan ? { ...s.paths, plan: s.paths.spec } : { spec: s.paths.spec };
  return next;
}
