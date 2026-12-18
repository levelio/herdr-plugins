#!/usr/bin/env bash
set -euo pipefail

# Install or symlink one or all packages from this repo into ~/.config/herdr-app.
# Usage:
#   ./scripts/install.sh [options] [package...]
# Options:
#   --link      symlink files for direct editing (default: copy for reliable hot-reload)
#   --no-keys   skip merging package keys.json snippets into keys.json

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
HERDR_HOME="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
MODE="copy"
APPLY_KEYS=1

packages=()
while [[ $# -gt 0 ]]; do
  case "$1" in
    --link)
      MODE="link"
      shift
      ;;
    --no-keys)
      APPLY_KEYS=0
      shift
      ;;
    -h|--help)
      sed -n '4,10p' "$0" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *)
      packages+=("$1")
      shift
      ;;
  esac
done

if [[ ${#packages[@]} -eq 0 ]]; then
  for dir in "$REPO_ROOT"/*/; do
    name="$(basename "$dir")"
    [[ "$name" == "scripts" || "$name" == "config" || "$name" == ".git" ]] && continue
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
      rm -f "$dst"/*.d.ts "$dst/jsconfig.json" "$dst/.DS_Store"
    else
      cp "$src" "$dst"
    fi
    echo "copied: $dst"
  fi
}

merge_keys() {
  local patch_file="$1"
  local target_file="$HERDR_HOME/keys.json"

  if [[ ! -f "$target_file" ]]; then
    echo "note: $target_file not found yet; launch Herdr once to create default shortcuts, then re-run to apply ${patch_file#$REPO_ROOT/}"
    return 0
  fi

  if ! command -v python3 >/dev/null 2>&1; then
    echo "warning: python3 not found; please merge ${patch_file#$REPO_ROOT/} into $target_file manually" >&2
    return 0
  fi

  python3 - "$patch_file" "$target_file" <<'PY'
import json, sys

patch_path, target_path = sys.argv[1], sys.argv[2]
with open(patch_path, "r", encoding="utf-8") as f:
    patch = json.load(f)
with open(target_path, "r", encoding="utf-8") as f:
    target = json.load(f)

changed = False
for section, bindings in patch.items():
    if not isinstance(bindings, dict):
        continue
    cur = target.setdefault(section, {})
    if not isinstance(cur, dict):
        continue
    for key, action in bindings.items():
        if cur.get(key) != action:
            cur[key] = action
            changed = True

if changed:
    with open(target_path, "w", encoding="utf-8") as f:
        json.dump(target, f, indent=2, ensure_ascii=False)
        f.write("\n")
    print(f"merged keys: {target_path} (+ {patch_path})")
else:
    print(f"keys up to date: {target_path}")
PY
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

  if [[ "$APPLY_KEYS" -eq 1 && -f "$pkg_dir/keys.json" ]]; then
    merge_keys "$pkg_dir/keys.json"
  fi
done

echo "done (mode: $MODE, target: $HERDR_HOME)"
