// Claiming a live agent terminal as a phase's owner. Pure: no herdr, gpui or fs imports.
import { setOwner } from "./state.js";

const agentOf = (p) => p.agent ?? p.agent_status ?? p.agentStatus ?? null;

const trimSlash = (f) => (f ?? "").replace(/\/+$/, "");
export const OTHER_SPACES = "Other spaces";

/**
 * The terminals the person can pick as an owner, the spec's space first. `panes` and `spaces` are
 * Herdr's: a pane belongs to the space whose `tabs` hold its `tab`. The spec's space is the one whose
 * `folder` is the spec's `folder`; when none is, the space of the `focused` pane ({ space }).
 * When any pane says what agent it runs, only those are offered; otherwise every terminal is
 * (Herdr gave no hint). `skip` is a terminal to leave out (the owner that just died, or one already
 * claimed). `owner` is the recorded live owner's terminal: it sorts first in its group and is
 * preselected; with no owner, a lone agent in the spec's space is preselected.
 *
 * Each row: { terminal, tab, space, label: "<space> · <tab> · <agent>", where: "<space> · <tab>", group, other, selected }.
 * `group` is the heading (the spec's space name, or "Other spaces"; "" when no space is known).
 */
export function agentChoices({ panes, spaces, folder, focused, skip, owner }) {
  const withTerminal = (panes ?? []).filter((p) => p.terminal && p.terminal !== skip);
  const known = withTerminal.some((p) => agentOf(p));
  const bySpace = new Map();
  const tabName = new Map();
  for (const s of spaces ?? []) for (const t of s.tabs ?? []) { bySpace.set(t.id, s); tabName.set(t.id, t.name); }
  const want = trimSlash(folder);
  let homes = want ? (spaces ?? []).filter((s) => trimSlash(s.folder) === want) : [];
  if (!homes.length && focused?.space) homes = (spaces ?? []).filter((s) => s.id === focused.space);
  const home = new Set(homes.map((s) => s.id));
  const homeName = homes[0]?.name ?? "";
  const rows = withTerminal
    .filter((p) => !known || agentOf(p))
    .map((p) => {
      const kind = typeof agentOf(p) === "string" ? agentOf(p) : "";
      const space = bySpace.get(p.tab);
      const tab = tabName.get(p.tab) ?? p.tab ?? "";
      const other = home.size > 0 && !home.has(space?.id);
      return {
        terminal: p.terminal, tab: p.tab, space: space?.id ?? null,
        label: [space?.name, tab, kind].filter(Boolean).join(" · ") || String(p.terminal),
        where: [space?.name, tab].filter(Boolean).join(" · ") || String(p.terminal),
        group: home.size ? (other ? OTHER_SPACES : homeName) : "", other, selected: false,
      };
    });
  const rank = (r) => (r.other ? 2 : 0) + (r.terminal === owner ? 0 : 1);
  const sorted = rows.map((r, i) => [r, i]).sort((x, y) => rank(x[0]) - rank(y[0]) || x[1] - y[1]).map(([r]) => r);
  const mine = sorted.filter((r) => !r.other);
  const pick = sorted.find((r) => r.terminal === owner) ?? (!owner && mine.length === 1 && home.size ? mine[0] : null);
  if (pick) pick.selected = true;
  return sorted;
}

/** The row the picker starts on, or null. */
export const preselected = (choices) => choices.find((c) => c.selected) ?? null;

/** The state with `choice` ({terminal, tab}) recorded as the owner of `phase`. No session: we didn't start it. */
export function claimOwner(state, phase, choice, at = Date.now()) {
  if (!choice?.terminal) throw new Error("Pick an agent terminal to claim.");
  const owner = { terminal: choice.terminal, at };
  if (choice.tab !== undefined) owner.tab = choice.tab;
  return setOwner(state, phase, owner);
}

/** Does Submit need to ask who owns the phase? Only when nobody live does and there is someone to pick. */
export const needsOwnerPick = ({ alive, choices }) => !alive && choices.length > 0;
