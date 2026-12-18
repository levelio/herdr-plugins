#!/usr/bin/env bash
set -euo pipefail

# Install or symlink one or all packages from this repo into ~/.config/herdr-app.
# Usage:
#   ./scripts/install.sh [package...]          # copy files (recommended for reliable hot-reload)
#   ./scripts/install.sh --link [package...]   # symlink files for direct editing

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
HERDR_HOME="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
MODE="copy"

if [[ "${1:-}" == "--link" ]]; then
  MODE="link"
  shift
fi

packages=("$@")
if [[ ${#packages[@]} -eq 0 ]]; then
  for dir in "$REPO_ROOT"/*/; do
    name="$(basename "$dir")"
    [[ "$name" == "scripts" || "$name" == ".git" ]] && continue
    if [[ -d "$dir/mods" || -d "$dir/layouts" ]]; then
      packages+=("$name")
    fi
  done
fi

mkdir -p "$HERDR_HOME/layouts" "$HERDR_HOME/mods"

install_entry() {
  local src="$1"
  local dst="$2"
  if [[ "$MODE" == "link" ]]; then
    rm -rf "$dst"
    ln -s "$src" "$dst"
    echo "linked: $dst -> $src"
  else
    if [[ -d "$src" ]]; then
      rm -rf "$dst"
      cp -R "$src" "$dst"
    else
      cp "$src" "$dst"
    fi
    echo "copied: $dst"
  fi
}

for pkg in "${packages[@]}"; do
  pkg_dir="$REPO_ROOT/$pkg"
  if [[ ! -d "$pkg_dir" ]]; then
    echo "error: package '$pkg' not found at $pkg_dir" >&2
    exit 1
  fi

  if [[ -d "$pkg_dir/layouts" ]]; then
    for f in "$pkg_dir/layouts"/*; do
      [[ -e "$f" ]] || continue
      install_entry "$f" "$HERDR_HOME/layouts/$(basename "$f")"
    done
  fi

  if [[ -d "$pkg_dir/mods" ]]; then
    for m in "$pkg_dir/mods"/*/; do
      [[ -d "$m" ]] || continue
      mod_name="$(basename "$m")"
      install_entry "${m%/}" "$HERDR_HOME/mods/$mod_name"
    done
  fi
done

echo "done (mode: $MODE, target: $HERDR_HOME)"
