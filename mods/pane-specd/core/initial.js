// specd's one change to the pane-chat header: which of Chat / Terminal an agent pane is in.
// Pure (no Herdr imports) so test/pane-specd.test.mjs can run it.
//
// isAgent      the pane runs (or, in Chat, shows) Claude Code or Codex, so it has the switch
// savedChoice  "chat" | "terminal" | null: what the person last picked. Herdr keeps it as which
//              pane holds the agent's slot (a chat pane, or the terminal's own pane) plus the
//              agent's core label herdr.chat=<chat pane>
// Returns "chat" | "terminal", or null for a pane without the switch (the header has no opinion).
// An agent pane with no saved choice starts in Terminal; nothing here ever picks Chat on its own.
export function initialView({ isAgent, savedChoice } = {}) {
  if (!isAgent) return null;
  return savedChoice === "chat" ? "chat" : "terminal";
}
