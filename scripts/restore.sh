#!/usr/bin/env bash
set -euo pipefail

# One-command restore for Herdr App on any machine:
#   1. Installs all custom layouts and mods (studio, auto-title, prefix)
#   2. Merges package keybindings (e.g. Ctrl+B -> mod.open:prefix) into keys.json
#   3. Deep-merges personal preferences from config/settings.json into settings.json
#   4. Switches to the default layout (studio) if Herdr App is currently running
#
# Usage:
#   ./scripts/restore.sh [options]
# Options:
#   --link             symlink packages instead of copying
#   --no-settings      skip merging config/settings.json
#   --no-keys          skip merging package keybindings
#   --layout <name>    layout to switch to if Herdr is running (default: studio; 'none' to skip)

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
HERDR_HOME="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
INSTALL_ARGS=()
APPLY_SETTINGS=1
APPLY_KEYS=1
TARGET_LAYOUT="studio"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --link)
      INSTALL_ARGS+=("--link")
      shift
      ;;
    --no-settings)
      APPLY_SETTINGS=0
      shift
      ;;
    --no-keys)
      APPLY_KEYS=0
      INSTALL_ARGS+=("--no-keys")
      shift
      ;;
    --layout)
      TARGET_LAYOUT="${2:?missing value for --layout}"
      shift 2
      ;;
    -h|--help)
      sed -n '4,16p' "$0" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *)
      echo "error: unknown option '$1'" >&2
      exit 1
      ;;
  esac
done

echo "==> Installing Herdr layouts and mods into $HERDR_HOME"
"$REPO_ROOT/scripts/install.sh" "${INSTALL_ARGS[@]}"

if [[ "$APPLY_SETTINGS" -eq 1 && -f "$REPO_ROOT/config/settings.json" ]]; then
  echo "==> Merging personal settings into $HERDR_HOME/settings.json"
  mkdir -p "$HERDR_HOME"
  if command -v python3 >/dev/null 2>&1; then
    python3 - "$REPO_ROOT/config/settings.json" "$HERDR_HOME/settings.json" <<'PY'
import json, os, sys

src_path, dst_path = sys.argv[1], sys.argv[2]

def deep_merge(base, patch):
    out = dict(base)
    for k, v in patch.items():
        if isinstance(v, dict) and isinstance(out.get(k), dict):
            out[k] = deep_merge(out[k], v)
        else:
            out[k] = v
    return out

with open(src_path, "r", encoding="utf-8") as f:
    patch = json.load(f)

if os.path.isfile(dst_path):
    with open(dst_path, "r", encoding="utf-8") as f:
        existing = json.load(f)
else:
    existing = {}

merged = deep_merge(existing, patch)
with open(dst_path, "w", encoding="utf-8") as f:
    json.dump(merged, f, indent=2, ensure_ascii=False)
    f.write("\n")

print(f"updated: {dst_path}")
PY
  else
    if [[ ! -f "$HERDR_HOME/settings.json" ]]; then
      cp "$REPO_ROOT/config/settings.json" "$HERDR_HOME/settings.json"
      echo "copied: $HERDR_HOME/settings.json"
    else
      echo "warning: python3 not found; skipping merge into existing $HERDR_HOME/settings.json" >&2
    fi
  fi
fi

if [[ "$TARGET_LAYOUT" != "none" ]] && command -v herdr-app >/dev/null 2>&1; then
  if HERDR_APP_HOME="$HERDR_HOME" herdr-app status >/dev/null 2>&1; then
    echo "==> Switching running Herdr window to layout '$TARGET_LAYOUT'"
    HERDR_APP_HOME="$HERDR_HOME" herdr-app do layout.switch --name "$TARGET_LAYOUT" || true
  else
    echo "note: Herdr App is not running; open it and switch to '$TARGET_LAYOUT' (Cmd/Ctrl+Shift+L or: herdr-app do layout.switch --name $TARGET_LAYOUT)"
  fi
fi

echo ""
echo "Restore complete."
if [[ "$APPLY_KEYS" -eq 1 && ! -f "$HERDR_HOME/keys.json" ]]; then
  echo "- Next: launch Herdr App once to generate default keys.json, then re-run ./scripts/restore.sh to bind Ctrl+B for prefix."
fi
echo "- Font reminder: config/settings.json uses 'Iosevka Nerd Font Propo' (install it or adjust font in Settings)."
