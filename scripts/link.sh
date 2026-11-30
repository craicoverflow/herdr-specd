#!/usr/bin/env bash
# Install this repo's layouts and mods into Herdr's folders, or remove what it installed.
#   link.sh            copy every layouts/* and mods/* into $HERDR_APP_HOME (default ~/.config/herdr-app)
#                      It also symlinks every skills/*/ into ~/.claude/skills and ~/.codex/skills
#                      (SKILLS_HOME_CLAUDE / SKILLS_HOME_CODEX override those two), so edits here apply
#                      at once. A real (non-symlink) folder with the same name is never overwritten:
#                      it is reported and the script exits 1 after finishing the rest.
#   link.sh --remove   delete only what this repo installs: layouts/specd.json, layouts/specd.svg, layouts/specd-herdr.json,
#                      mods/specd, mods/pane-specd, mods/tabs-specd and mods/workspace-chrome-specd (if present), and skill symlinks that point into
#                      this repo's skills/. Nothing else is touched.
# A symlink is what we'd like (saves would hot-reload), but Herdr's watcher doesn't see changes made
# through a symlinked mod folder (checked 2026-11-25: an open tab never updated after a save), so this
# copies and says so. Re-run `npm run link` after editing to update the installed copy.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
home="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
skill_targets=("${SKILLS_HOME_CLAUDE:-$HOME/.claude/skills}" "${SKILLS_HOME_CODEX:-$HOME/.codex/skills}")

if [ "${1:-}" = "--remove" ]; then
  for p in layouts/specd.json layouts/specd.svg layouts/specd-herdr.json mods/specd mods/pane-specd mods/tabs-specd mods/workspace-chrome-specd; do
    if [ -e "$home/$p" ] || [ -L "$home/$p" ]; then rm -rf "${home:?}/$p"; echo "removed $home/$p"; fi
  done
  for t in "${skill_targets[@]}"; do
    for d in "$root"/skills/*/; do
      [ -d "$d" ] || continue
      dest="$t/$(basename "$d")"
      if [ -L "$dest" ] && [ "$(readlink "$dest")" = "${d%/}" ]; then rm "$dest"; echo "removed $dest"; fi
    done
  done
  exit 0
fi

mkdir -p "$home/layouts" "$home/mods"
for f in "$root"/layouts/*; do
  [ -e "$f" ] || continue
  cp "$f" "$home/layouts/$(basename "$f")"
  echo "copied $f -> $home/layouts/$(basename "$f")"
done
for d in "$root"/mods/*; do
  [ -d "$d" ] || continue
  dest="$home/mods/$(basename "$d")"
  if [ -L "$dest" ]; then rm "$dest"; else rm -rf "$dest"; fi
  cp -R "$d" "$dest"
  echo "copied $d -> $dest"
done
echo "note: not symlinked, because Herdr doesn't hot-reload a symlinked mod; re-run 'npm run link' after edits"

status=0
for t in "${skill_targets[@]}"; do
  mkdir -p "$t"
  for d in "$root"/skills/*/; do
    [ -d "$d" ] || continue
    src="${d%/}"
    dest="$t/$(basename "$src")"
    if [ -e "$dest" ] && [ ! -L "$dest" ]; then
      echo "skipped $dest: a real folder or file is there, not overwriting it" >&2
      status=1
      continue
    fi
    ln -sfn "$src" "$dest"
    echo "linked $dest -> $src"
  done
done
exit $status
