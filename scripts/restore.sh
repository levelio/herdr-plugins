#!/usr/bin/env bash
set -euo pipefail

# One-command restore for Herdr App on any machine:
#   1. Checks prerequisites (Herdr init, git >= 2.31, Iosevka Nerd Font Propo, python3)
#   2. Installs all custom layouts and mods (studio, auto-title, prefix)
#   3. Merges package keybindings (e.g. Ctrl+B -> mod.open:prefix) into keys.json
#   4. Deep-merges personal preferences from config/settings.json into settings.json
#      (automatically omits font/ui_font if Iosevka Nerd Font Propo is not installed yet)
#   5. Switches to the default layout (studio) if Herdr App is currently running
#
# Usage:
#   ./scripts/restore.sh [options]
# Options:
#   --link             symlink packages instead of copying
#   --install-font     install Iosevka Nerd Font via Homebrew on macOS if missing
#   --force-font       apply font/ui_font in settings.json even if not detected locally
#   --no-settings      skip merging config/settings.json
#   --no-keys          skip merging package keybindings
#   --layout <name>    layout to switch to if Herdr is running (default: studio; 'none' to skip)

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
HERDR_HOME="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
INSTALL_ARGS=()
APPLY_SETTINGS=1
APPLY_KEYS=1
INSTALL_FONT=0
FORCE_FONT=0
TARGET_LAYOUT="studio"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --link)
      INSTALL_ARGS+=("--link")
      shift
      ;;
    --install-font)
      INSTALL_FONT=1
      shift
      ;;
    --force-font)
      FORCE_FONT=1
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
      sed -n '4,20p' "$0" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *)
      echo "error: unknown option '$1'" >&2
      exit 1
      ;;
  esac
done

has_iosevka_propo() {
  if [[ -n "${HERDR_TEST_NO_FONT:-}" ]]; then
    return 1
  fi
  case "$(uname -s)" in
    Darwin)
      compgen -G "$HOME/Library/Fonts/Iosevka*Propo*" >/dev/null 2>&1 \
        || compgen -G "/Library/Fonts/Iosevka*Propo*" >/dev/null 2>&1 \
        || compgen -G "$HOME/Library/Fonts/*/Iosevka*Propo*" >/dev/null 2>&1 \
        || compgen -G "/Library/Fonts/*/Iosevka*Propo*" >/dev/null 2>&1
      return $?
      ;;
    Linux)
      if command -v fc-list >/dev/null 2>&1; then
        fc-list : family 2>/dev/null | grep -qi "Iosevka Nerd Font Propo"
        return $?
      fi
      compgen -G "$HOME/.local/share/fonts/*Iosevka*Propo*" >/dev/null 2>&1 \
        || compgen -G "/usr/share/fonts/*/*Iosevka*Propo*" >/dev/null 2>&1
      return $?
      ;;
    *)
      return 1
      ;;
  esac
}

check_git_version() {
  if ! command -v git >/dev/null 2>&1; then
    echo "warning: git not found; studio/auto-title worktree grouping requires git >= 2.31" >&2
    return
  fi
  local ver major minor
  ver="$(git --version | awk '{print $3}')"
  major="${ver%%.*}"
  minor="${ver#*.}"
  minor="${minor%%.*}"
  if [[ "$major" =~ ^[0-9]+$ && "$minor" =~ ^[0-9]+$ ]]; then
    if (( major < 2 || (major == 2 && minor < 31) )); then
      echo "warning: git $ver detected; studio/auto-title worktree grouping requires git >= 2.31" >&2
    fi
  fi
}

FONT_MISSING=0
if [[ "$APPLY_SETTINGS" -eq 1 ]]; then
  if ! has_iosevka_propo; then
    if [[ "$INSTALL_FONT" -eq 1 && "$(uname -s)" == "Darwin" ]] && command -v brew >/dev/null 2>&1; then
      echo "==> Installing font-iosevka-nerd-font via Homebrew"
      brew install --cask font-iosevka-nerd-font
      if ! has_iosevka_propo; then
        FONT_MISSING=1
      fi
    else
      FONT_MISSING=1
    fi
  fi
fi

check_git_version

if [[ ! -f "$HERDR_HOME/installed.json" ]]; then
  echo "note: $HERDR_HOME/installed.json not found; launch Herdr App at least once so shipped mods (workspace-chrome, sheet-pane, picker, etc.) and default keys.json are initialized."
fi

echo "==> Installing Herdr layouts and mods into $HERDR_HOME"
"$REPO_ROOT/scripts/install.sh" "${INSTALL_ARGS[@]}"

if [[ "$APPLY_SETTINGS" -eq 1 && -f "$REPO_ROOT/config/settings.json" ]]; then
  echo "==> Merging personal settings into $HERDR_HOME/settings.json"
  mkdir -p "$HERDR_HOME"
  SKIP_FONT_KEYS=0
  if [[ "$FONT_MISSING" -eq 1 && "$FORCE_FONT" -eq 0 ]]; then
    SKIP_FONT_KEYS=1
    echo "warning: 'Iosevka Nerd Font Propo' not detected; omitting 'font' and 'ui_font' from settings.json to avoid broken rendering."
  fi
  if command -v python3 >/dev/null 2>&1; then
    python3 - "$REPO_ROOT/config/settings.json" "$HERDR_HOME/settings.json" "$SKIP_FONT_KEYS" <<'PY'
import json, os, sys

src_path, dst_path, skip_font = sys.argv[1], sys.argv[2], sys.argv[3] == "1"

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

if skip_font:
    patch.pop("font", None)
    patch.pop("ui_font", None)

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
      if [[ "$SKIP_FONT_KEYS" -eq 1 ]]; then
        grep -vE '"(font|ui_font)"[[:space:]]*:' "$REPO_ROOT/config/settings.json" > "$HERDR_HOME/settings.json"
      else
        cp "$REPO_ROOT/config/settings.json" "$HERDR_HOME/settings.json"
      fi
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
elif ! command -v herdr-app >/dev/null 2>&1; then
  echo "note: 'herdr-app' CLI not in PATH (on macOS, launching Herdr App creates ~/.local/bin/herdr-app; make sure ~/.local/bin is in PATH)."
fi

if ! command -v hc >/dev/null 2>&1; then
  echo "note: 'hc' (herdr-core) not in PATH; agent pinning and remote machine switching require herdr-core."
fi

echo ""
echo "Restore complete."
if [[ "$APPLY_KEYS" -eq 1 && ! -f "$HERDR_HOME/keys.json" ]]; then
  echo "- Next: launch Herdr App once to generate default keys.json, then re-run ./scripts/restore.sh to bind Ctrl+B for prefix."
fi
if [[ "$FONT_MISSING" -eq 1 ]]; then
  echo "- Font missing: install 'Iosevka Nerd Font Propo' and re-run ./scripts/restore.sh:"
  echo "    macOS:   brew install --cask font-iosevka-nerd-font   (or run ./scripts/restore.sh --install-font)"
  echo "    Arch:    sudo pacman -S ttf-iosevka-nerd"
  echo "    Linux:   download Iosevka.tar.xz from https://github.com/ryanoasis/nerd-fonts/releases -> ~/.local/share/fonts/ && fc-cache -fv"
  echo "    Windows: scoop bucket add nerd-fonts && scoop install Iosevka-NF"
fi
