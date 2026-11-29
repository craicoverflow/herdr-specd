// The tasks file: plans/<name>-tasks.md. Pure: no herdr, gpui or fs imports.
// A line is `- [ ] [[<prefix>-plan#Task 2]] · HS2-22 · after HS2-21 · repo ../app · model sonnet · effort medium`.
// Segments follow the link, separated by " · ", in any order, all optional; unknown ones are ignored.

const LINE = /^- \[[ xX]\] \[\[([^\]]*)\]\](.*)$/;
const ID = /^[A-Z][A-Z0-9]*-\d+$/;
const TASK_N = /Task\s+(\d+)/i;

/** One tasks line as { n, ref, id, after, repo, model, effort }; null when it is not a task line. */
export function parseTaskLine(line) {
  const m = LINE.exec(String(line).replace(/\r$/, ""));
  if (!m) return null;
  const ref = m[1].trim();
  const out = { n: TASK_N.exec(ref) ? Number(TASK_N.exec(ref)[1]) : null, ref, id: null, after: [], repo: null, model: null, effort: null };
  for (const raw of m[2].split(" · ").slice(1)) {
    const seg = raw.trim();
    const word = /^(after|repo|model|effort)\s+(.+)$/.exec(seg);
    if (ID.test(seg)) out.id = out.id ?? seg;
    else if (word?.[1] === "after") out.after = word[2].split(",").map((s) => s.trim()).filter((s) => ID.test(s));
    else if (word) out[word[1]] = word[2].trim();
  }
  return out;
}

/** Every task line of a tasks file, in order. Other lines are skipped. */
export function parseTasksFile(text) {
  return String(text ?? "").split("\n").map(parseTaskLine).filter(Boolean);
}
